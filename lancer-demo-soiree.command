#!/bin/bash
# MAGALAÏ — double-clic : démonstration locale des 5 interfaces (boutique, administration, équipe, vente privée, MAGALAÏ Live).
# Soirée fictive recréée à chaque lancement, dans un dossier temporaire : la vraie base et le projet ne sont jamais touchés.
# Une page « Démo MAGALAÏ » (tous les liens + identifiants) s'ouvre dans Chrome. Fermer cette fenêtre arrête la démonstration.
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js (version 22.13 ou plus récente) est nécessaire : https://nodejs.org"
  read -n 1 -s -r -p "Appuie sur une touche pour fermer…"; exit 1
fi
node tools/demo-soiree.mjs --ouvrir || { read -n 1 -s -r -p "Appuie sur une touche pour fermer…"; exit 1; }
