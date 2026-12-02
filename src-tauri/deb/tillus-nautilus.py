# "Open in Tillus" no clique direito do Nautilus (mesmo esquema do Tilix/Ghostty).
# O Tillus abre o shell no diretório atual do processo, então basta lançar com cwd.
import os
import subprocess

from gi.repository import GObject, Nautilus


def system_language():
    # mesma ordem de variáveis do app (ui_language em main.rs)
    return next((os.environ[k] for k in ("LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG") if os.environ.get(k)), "")


LABEL = "Abrir no Tillus" if system_language().lower().startswith("pt") else "Open in Tillus"


def open_tillus(_item, path):
    subprocess.Popen(["tillus"], cwd=path, start_new_session=True)


def menu_item(name, folder):
    item = Nautilus.MenuItem(name=name, label=LABEL, icon="tillus")
    item.connect("activate", open_tillus, folder.get_location().get_path())
    return item


class TillusExtension(GObject.GObject, Nautilus.MenuProvider):
    def get_file_items(self, files):
        if len(files) != 1 or not files[0].is_directory() or files[0].get_location().get_path() is None:
            return []
        return [menu_item("Tillus::open_folder", files[0])]

    def get_background_items(self, folder):
        if folder.get_location().get_path() is None:
            return []
        return [menu_item("Tillus::open_background", folder)]
