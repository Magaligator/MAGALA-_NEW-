#!/bin/bash
# MAGALAÏ — double-clic pour lancer la boutique en local (http://localhost:8800) 
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js (version 22.13 ou plus récente) est nécessaire : https://nodejs.org"
  read -n 1 -s -r -p "Appuie sur une touche pour fermer…"; exit 1
fi
PORT="${PORT:-8800}"
echo "MAGALAÏ — démarrage sur http://localhost:$PORT   (Ctrl+C pour arrêter)"
( sleep 2; open "http://localhost:$PORT/" ) &
exec node server/server.mjs
