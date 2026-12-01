#!/bin/bash
cd "$(dirname "$0")" || exit 1

echo "=================================================="
echo "  Admin Control Studio - Standalone Launcher"
echo "=================================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js is not installed on this Mac."
  echo "    Please install the LTS version from https://nodejs.org/"
  open "https://nodejs.org/"
  read -r -p "Press Enter to close..."
  exit 1
fi

if [ ! -f "node_modules/vite/package.json" ] || [ ! -f "node_modules/tsx/dist/cli.mjs" ] || [ ! -f "node_modules/express/package.json" ]; then
  echo "[*] Installing required packages... Please wait..."
  NODE_ENV= npm install --include=dev --no-audit --no-fund || NODE_ENV= npm install --include=dev --no-audit --no-fund --legacy-peer-deps
fi

echo "[*] Starting Admin Control Studio at http://localhost:3000/admin ..."
echo "    Keep this window open while managing subscribers and question banks."
echo ""

(sleep 4 && open "http://localhost:3000/admin") &
if [ -f "node_modules/tsx/dist/cli.mjs" ]; then
  node "node_modules/tsx/dist/cli.mjs" server.ts
elif [ -x "node_modules/.bin/tsx" ]; then
  npm run dev
else
  npx --yes tsx server.ts
fi
