#!/bin/sh
# Installs LaTeX (TinyTeX) for ResuMy in ~/Library/TinyTeX. No admin password needed.
# Safe to run again: an existing TinyTeX is kept and only missing packages are added.
set -e
TEX="$HOME/Library/TinyTeX"

if [ ! -d "$TEX" ]; then
  mkdir -p "$HOME/Library"
  tmp=$(mktemp -d)
  curl -fsSL "https://tinytex.yihui.org/install-bin-unix.sh" -o "$tmp/install.sh"
  # The empty first argument matters: the installer treats $1 as a folder.
  sh "$tmp/install.sh" "" --no-path
  rm -rf "$tmp"
fi

BIN=$(ls -d "$TEX"/bin/*/ | head -1)
PATH="$BIN:$PATH"
export PATH

tlmgr install \
  preprint titlesec marvosym enumitem fancyhdr babel-english fontawesome5 \
  roboto fira noto noto-emoji sourcesans cormorantgaramond charter \
  fontaxes xkeyval ly1 mweights cm-super synctex pdftexcmds tools hyperref

"$BIN/pdflatex" --version | head -1
