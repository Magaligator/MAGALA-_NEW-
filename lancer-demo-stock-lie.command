#!/bin/bash
# MAGALAÏ — bac à sable du STOCK LIÉ (double-clic) : base de TEST séparée, événement d'essai déjà ouvert, port 8802.
# Ne touche jamais à la vraie base (data/magalai.db). Pour repartir de zéro : supprimer data/demo-stock-lie.db (et ses fichiers -wal / -shm).
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js (version 22.13 ou plus récente) est nécessaire : https://nodejs.org"
  read -n 1 -s -r -p "Appuie sur une touche pour fermer…"; exit 1
fi
export DB_FILE="${DB_FILE:-data/demo-stock-lie.db}"
export PORT="${PORT:-8802}"
echo "=== Bac à sable STOCK LIÉ — base de test : $DB_FILE ==="
node tools/event-demo.mjs --lie || { read -n 1 -s -r -p "Appuie sur une touche pour fermer…"; exit 1; }
echo
echo "Boutique : http://localhost:$PORT   ·   Suivi du stock : /maquettes   ·   Soirée : /event   ·   Équipe : /event/staff   (Ctrl+C pour arrêter)"
echo "Les mots de passe ci-dessus ne s'affichent qu'à la création : notez-les (ou supprimez la base de test pour recommencer)."
( sleep 2; open "http://localhost:$PORT/maquettes" ) &
exec node server/server.mjs
