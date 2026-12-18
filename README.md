<p align="center">
  <img src="design/icon.svg" width="120" alt="Logo do Tillus">
</p>

<h1 align="center">Tillus</h1>

<p align="center"><b>Um terminal Linux leve e bonito, com splits, que mostra o que seus agentes do Claude Code estão fazendo.</b></p>

<p align="center">Inspirado no <a href="https://github.com/gnunn1/tilix">Tilix</a> e no <a href="https://termius.com">Termius</a>.</p>

<p align="center">🇺🇸 Também disponível em <a href="readme/README.en.md">inglês</a>.</p>

![Três agentes do Claude Code no Tillus: um trabalhando, um terminado e um pedindo permissão](docs/demo.gif)

## Por que o Tillus

**Leve.** Como um bom dev pré-IA, eu gostava de personalizar meu Ubuntu, meu terminal, o zsh com syntax highlighting e por aí vai. Já usei alguns terminais personalizados, e o que me incomodava neles é que todos eram bem "pesados". Não falo tanto de memória, mas de experiência de uso: tinham tanta feature que demoravam para abrir, ou para inicializar tudo. Então a proposta do Tillus é ser leve e rápido, sem muita coisinha. Por baixo ele usa [Tauri](https://tauri.app) e [xterm.js](https://xtermjs.org) sobre o WebKitGTK do sistema. O pacote tem cerca de 4 MB e abre em mais ou menos um segundo.

**Bonito.** Na mesma linha, eu queria que fosse gostoso de usar. O visual é inspirado no [Termius](https://termius.com), que é bem bonito. São cinco temas (tillus, tokyo-night, dracula, catppuccin, nord), e o tamanho da fonte e a opacidade mudam na hora.

**Splits.** Sempre gostei do split do [Tilix](https://github.com/gnunn1/tilix). Em outros terminais você precisa rodar um comando, ou clicar com o botão direito e escolher num menu. Aqui é simples: clicou, pronto. Dá para arrastar o divisor de 1px para redimensionar e trocar o foco com `Alt+Setas`. As sessões ficam numa barra lateral, cada uma com uma miniatura do seu layout.

**Status do Claude Code.** Esse não estava no plano original, mas ajuda bastante. Todo terminal rodando o [Claude Code](https://claude.com/claude-code) mostra se o agente está trabalhando, se terminou ou se está esperando você.

## Status do Claude Code

Com três ou quatro agentes abertos ao mesmo tempo, o difícil é saber qual deles está esperando você. O Tillus dá uma cor para cada terminal, e essa cor aparece também na sessão, na barra lateral:

| | Estado | Quando |
| --- | --- | --- |
| 🟡 | **Trabalhando** | O Claude está pensando ou rodando ferramentas. A barra pulsa. |
| 🟢 | **Sua vez** | O Claude terminou e espera sua próxima mensagem. |
| 🔴 | **Precisa de você** | O Claude parou para pedir permissão antes de seguir. |

A cor aparece em três lugares:

- **Na borda do terminal.** Uma barra do lado esquerdo do split.
- **Na sessão da barra lateral.** Uma bolinha mostra o estado mais urgente da sessão (vermelho, depois verde, depois amarelo). Assim você vê um agente travado mesmo estando em outra sessão.
- **Na miniatura da sessão.** Cada célula ganha a cor do seu terminal, então você sabe *qual* split precisa de você.

Para ligar, abra as configurações (a engrenagem) e marque **Status do Claude nos terminais**. Você continua abrindo o `claude` do jeito de sempre. Por trás, o Tillus adiciona alguns hooks ao `~/.claude/settings.json`, e cada hook escreve o estado direto no terminal onde o Claude está rodando (`$TILLUS_TTY`). Fora do Tillus esses hooks não fazem nada. Desligar a opção remove só os hooks do Tillus e deixa os seus como estavam.

A ideia veio do [semaphore](https://github.com/lucianodiisouza/semaphore), do [primodev](https://github.com/lucianodiisouza): um semáforo flutuante na área de trabalho que usa os hooks dos agentes para mostrar quando cada um está parado, pensando ou escrevendo. O Tillus leva essa ideia para dentro do próprio terminal.

## Mais

- Splits e sessões novas abrem no diretório do terminal em foco.
- Dê dois cliques numa sessão para renomear, e arraste a borda da barra lateral para mudar a largura.
- Clique em links para abrir no navegador, e copie com `Ctrl+Shift+C`.
- Ele se registra como `x-terminal-emulator`, aceita `-e comando` e adiciona *Abrir no Tillus* ao menu do botão direito do Nautilus.
- A interface segue o idioma do sistema: português quando o sistema está em `pt`, inglês nos outros casos.

## Instalação

Baixe o `.deb` em [Releases](https://github.com/thetheago/tillus/releases/latest) (ou gere você mesmo, veja abaixo) e instale:

```sh
sudo apt install ./out/Tillus_*.deb
```

Ao abrir, o Tillus verifica se há versão nova e pergunta se você quer atualizar: Enter ou Y atualiza, N dispensa. Não pede senha: a versão nova fica em `~/.local/share/tillus`.

Para deixar como terminal padrão:

```sh
sudo update-alternatives --config x-terminal-emulator
```

No GNOME, o `Ctrl+Alt+T` não usa essa alternativa. Ele abre o que estiver configurado no gsettings, então aponte para o Tillus lá também:

```sh
gsettings set org.gnome.desktop.default-applications.terminal exec 'tillus'
```

## Atalhos

| Ação                        | Atalho           |
| --------------------------- | ---------------- |
| Nova sessão                 | `Ctrl+Shift+T`   |
| Split à direita             | `Ctrl+Alt+R`     |
| Split para baixo            | `Ctrl+Alt+D`     |
| Fechar o terminal em foco   | `Ctrl+Shift+W`   |
| Copiar a seleção            | `Ctrl+Shift+C`   |
| Mover o foco                | `Alt+Setas`      |
| Próxima / sessão anterior   | `Ctrl+PgDn/PgUp` |

Em algumas configurações do GNOME, `Ctrl+Alt+D` mostra a área de trabalho. Se for o seu caso, troque o `splitDown` na configuração.

## Configuração

As configurações ficam em `~/.config/tillus/config.json`. Todos os campos são opcionais:

```json
{
  "theme": "tillus",
  "fontFamily": "JetBrains Mono",
  "fontSize": 13,
  "opacity": 0.92,
  "padding": 6,
  "showHosts": false,
  "shell": null,
  "keybindings": { "splitDown": "Ctrl+Shift+D" }
}
```

Se `shell` não for definido, o Tillus usa o `$SHELL`. `keybindings` troca qualquer atalho acima pelo nome da ação: `newTab`, `splitRight`, `splitDown`, `closePane`, `focusLeft`, `focusRight`, `focusUp`, `focusDown`, `nextTab`, `prevTab` ou `copy`.

## Build

Tudo é compilado dentro do Docker, então você só precisa do Docker e do `make`:

```sh
make deb
```

Isso gera `out/Tillus_<versão>_amd64.deb` e roda os testes do Rust no caminho.

Para mexer só no frontend (TypeScript + Vite), rode `npm install` e depois `npm run build`.

## Publicar uma versão

Na `main` atualizada, o `npm version` troca a versão, faz o commit e cria a tag. O push da tag faz o CI compilar, assinar e publicar o `.deb`, com os commits `feat:` e `fix:` como changelog:

```sh
npm version minor   # ou patch
git push --follow-tags
```

A chave de assinatura fica no secret `TAURI_SIGNING_PRIVATE_KEY` do repositório.

## Estrutura do projeto

```
src/              frontend: sessões, splits, configurações, temas, i18n
src-tauri/src/    backend em Rust: sessões PTY, arquivo de config, hooks do Claude
src-tauri/deb/    scripts de instalação/remoção do .deb, extensão do Nautilus
docs/demo/        GIF do README: script que põe o Claude em cada estado, e o gravador
design/           ícone e direção de arte
readme/           README em inglês
LICENSE           licença MIT
Dockerfile        imagem de build (Ubuntu 24.04 + Rust + Node) que gera o .deb
```

## Licença

[MIT](LICENSE). O código é aberto: use, modifique e redistribua à vontade, inclusive em projetos comerciais.

Contribuições com código gerado por IA são bem-vindas, e você pode usar este código com ferramentas de IA, inclusive para gerar código novo. Boa parte do Tillus foi escrita assim, com o [Claude Code](https://claude.com/claude-code).
