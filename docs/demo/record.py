#!/usr/bin/env python3
"""Grava a tela e injeta teclas via portal RemoteDesktop (GNOME/Wayland).

Lê comandos de um FIFO, uma linha por comando:
  key ctrl+shift+t     combinação de teclas
  type texto           digita o texto
  enter
  stop                 termina a gravação
Salva o vídeo em OUT/demo.webm e um frame por segundo em OUT/frames/ para conferência.
"""
import os, sys, time, threading
import gi
gi.require_version("Gst", "1.0")
from gi.repository import Gio, GLib, Gst

OUT = sys.argv[1]
FIFO = os.path.join(OUT, "cmd")
os.makedirs(os.path.join(OUT, "frames"), exist_ok=True)
Gst.init(None)

bus = Gio.bus_get_sync(Gio.BusType.SESSION)
sender = bus.get_unique_name()[1:].replace(".", "_")
PORTAL, PATH = "org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop"
RD, SC = "org.freedesktop.portal.RemoteDesktop", "org.freedesktop.portal.ScreenCast"
ctx = GLib.MainContext.default()
n = 0


def request(iface, method, args_before, options):
    """Chama um método do portal que responde por Request::Response e espera a resposta."""
    global n
    n += 1
    token = f"tillus{os.getpid()}_{n}"
    path = f"/org/freedesktop/portal/desktop/request/{sender}/{token}"
    box = {}
    sub = bus.signal_subscribe(PORTAL, "org.freedesktop.portal.Request", "Response", path, None,
                               Gio.DBusSignalFlags.NO_MATCH_RULE, lambda *a: box.update(r=a[5]), None)
    options = dict(options, handle_token=GLib.Variant("s", token))
    sig = "(" + "".join(v.get_type_string() for v in args_before) + "a{sv})"
    params = GLib.Variant(sig, tuple(v.unpack() for v in args_before) + (options,))
    bus.call_sync(PORTAL, PATH, iface, method, params, None, 0, -1, None)
    while "r" not in box:
        ctx.iteration(True)
    bus.signal_unsubscribe(sub)
    code, results = box["r"].unpack()
    if code != 0:
        sys.exit(f"{method}: recusado (código {code})")
    return results


res = request(RD, "CreateSession", [], {"session_handle_token": GLib.Variant("s", "tillusrec")})
session = res["session_handle"]
S = GLib.Variant("o", session)
TOKEN = os.path.join(OUT, "restore_token")
dev_opts = {"types": GLib.Variant("u", 1), "persist_mode": GLib.Variant("u", 2)}  # teclado; lembra a permissão
if os.path.exists(TOKEN):
    dev_opts["restore_token"] = GLib.Variant("s", open(TOKEN).read().strip())
request(RD, "SelectDevices", [S], dev_opts)
request(SC, "SelectSources", [S], {"types": GLib.Variant("u", 1), "cursor_mode": GLib.Variant("u", 1)})
res = request(RD, "Start", [S, GLib.Variant("s", "")], {})
node = res["streams"][0][0]
if "restore_token" in res:
    open(TOKEN, "w").write(res["restore_token"])
print("streams", res["streams"], flush=True)

ret, fds = bus.call_with_unix_fd_list_sync(PORTAL, PATH, SC, "OpenPipeWireRemote",
                                          GLib.Variant("(oa{sv})", (session, {})), None, 0, -1, None, None)
fd = fds.get(ret.unpack()[0])

pipe = Gst.parse_launch(
    f"pipewiresrc fd={fd} path={node} always-copy=true do-timestamp=true keepalive-time=500 ! video/x-raw,format=BGRx ! queue ! videoconvert ! videorate ! "
    f"video/x-raw,framerate=15/1 ! tee name=t "
    f"t. ! queue ! videoconvert ! vp8enc deadline=1 cpu-used=8 target-bitrate=6000000 ! webmmux ! filesink location={OUT}/demo.webm "
    f"t. ! queue leaky=downstream ! videorate ! video/x-raw,framerate=1/1 ! videoconvert ! "
    f"pngenc ! multifilesink location={OUT}/frames/%05d.png"
)
def watch():
    gbus = pipe.get_bus()
    while True:
        m = gbus.timed_pop_filtered(Gst.CLOCK_TIME_NONE, Gst.MessageType.ERROR | Gst.MessageType.WARNING | Gst.MessageType.STATE_CHANGED)
        if m.type == Gst.MessageType.STATE_CHANGED:
            if m.src == pipe:
                print("estado", m.parse_state_changed()[1].value_nick, flush=True)
        else:
            print("gst", m.type.first_value_nick, m.parse_error() if m.type == Gst.MessageType.ERROR else m.parse_warning(), flush=True)


threading.Thread(target=watch, daemon=True).start()
pipe.set_state(Gst.State.PLAYING)
print("gravando", flush=True)

KEYSYM = {"ctrl": 0xFFE3, "shift": 0xFFE1, "alt": 0xFFE9, "super": 0xFFEB, "enter": 0xFF0D, "esc": 0xFF1B,
          "up": 0xFF52, "down": 0xFF54, "left": 0xFF51, "right": 0xFF53, "pgup": 0xFF55, "pgdn": 0xFF56,
          "tab": 0xFF09, "backspace": 0xFF08}


def keysym(name):
    return KEYSYM.get(name, ord(name) if len(name) == 1 else None)


def press(sym, down):
    bus.call_sync(PORTAL, PATH, RD, "NotifyKeyboardKeysym",
                  GLib.Variant("(oa{sv}iu)", (session, {}, sym, 1 if down else 0)), None, 0, -1, None)


def combo(spec):
    syms = [keysym(k) for k in spec.split("+")]
    for s in syms:
        press(s, True); time.sleep(0.03)
    for s in reversed(syms):
        press(s, False); time.sleep(0.03)


def type_text(text):
    for ch in text:
        press(ord(ch), True); press(ord(ch), False)
        time.sleep(0.035)


if not os.path.exists(FIFO):
    os.mkfifo(FIFO)
while True:
    with open(FIFO) as f:
        for line in f:
            cmd, _, arg = line.rstrip("\n").partition(" ")
            if cmd == "key":
                combo(arg)
            elif cmd == "type":
                type_text(arg)
            elif cmd == "enter":
                combo("enter")
            elif cmd == "stop":
                pipe.send_event(Gst.Event.new_eos())
                pipe.get_bus().timed_pop_filtered(10 * Gst.SECOND, Gst.MessageType.EOS | Gst.MessageType.ERROR)
                pipe.set_state(Gst.State.NULL)
                print("parado", flush=True)
                sys.exit(0)
            print("ok", cmd, arg, flush=True)
