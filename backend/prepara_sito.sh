#!/usr/bin/env bash
# Prepara in _site la copia da pubblicare: bash backend/prepara_sito.sh VERSIONE
# Stile e codice prendono "?v=VERSIONE", così il browser non mescola file di versioni diverse.
set -euo pipefail
v="$1"
cp -r frontend _site
rm -r _site/tests
sed -i "s/const VERSIONE = \"sviluppo\"/const VERSIONE = \"$v\"/" _site/sw.js
sed -i -E "s#(href|src)=\"(\./(css|js)/[^\"?]+)\"#\1=\"\2?v=$v\"#g" _site/index.html
sed -i -E "s#(from |import\(|new URL\()\"(\.\.?/[^\"?]+\.(js|css))\"#\1\"\2?v=$v\"#g; s#sw\.js\?v=$v#sw.js#" _site/js/*.js
if grep -nE '(href|src)="\./(css|js)/[^"?]+"' _site/index.html || grep -nE '(from |import\()"\.[^"?]+"' _site/js/*.js; then
  echo "File senza versione" >&2
  exit 1
fi
