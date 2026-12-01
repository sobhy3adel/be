#!/bin/bash
cd "$(dirname "$0")" || exit 1

echo "=================================================="
echo "  PPT Exam Generator Studio - Auto Launcher"
echo "=================================================="
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js is not installed on this Mac."
  echo "    Please install the LTS version from https://nodejs.org/ and run this again."
  open "https://nodejs.org/"
  read -r -p "Press Enter to close..."
  exit 1
fi

if [ ! -f ".env" ]; then
  echo "[*] First-time setup: Gemini API key is needed for the AI Assistant."
  read -r -p "Paste your GEMINI_API_KEY and press Enter (or press Enter to skip): " USER_GEMINI_KEY
  if [ -n "$USER_GEMINI_KEY" ]; then
    printf 'GEMINI_API_KEY="%s"\n' "$USER_GEMINI_KEY" > .env
    echo "[OK] Saved .env file."
  elif [ -f ".env.example" ]; then
    cp ".env.example" ".env"
    echo "[!] Created .env from .env.example. Put your GEMINI_API_KEY inside .env for AI."
  fi
  echo ""
fi

if [ ! -f "node_modules/vite/package.json" ] || [ ! -f "node_modules/tsx/dist/cli.mjs" ] || [ ! -f "node_modules/express/package.json" ] || [ ! -f "node_modules/@google/genai/package.json" ]; then
  echo "[*] Installing or repairing required packages... Please wait..."
  NODE_ENV= npm install --include=dev --no-audit --no-fund || NODE_ENV= npm install --include=dev --no-audit --no-fund --legacy-peer-deps || {
    echo "[!] Package installation failed. Check your internet connection."
    read -r -p "Press Enter to close..."
    exit 1
  }
  if [ ! -f "node_modules/tsx/dist/cli.mjs" ]; then
    npm install tsx --no-save --no-audit --no-fund --legacy-peer-deps
  fi
  echo ""
fi

echo "[*] Starting local server and opening http://localhost:3000 ..."
echo "    Keep this window open while using the program."
echo ""

(sleep 4 && open "http://localhost:3000") &
if [ -f "node_modules/tsx/dist/cli.mjs" ]; then
  node "node_modules/tsx/dist/cli.mjs" server.ts
elif [ -x "node_modules/.bin/tsx" ]; then
  npm run dev
else
  npx --yes tsx server.ts
fi
