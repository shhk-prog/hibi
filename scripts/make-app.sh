#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=node_modules/electron/dist/Electron.app
[ -x "$SRC/Contents/MacOS/Electron" ] || { echo "Electron が見つかりません。npm install をやり直してください"; exit 1; }
OUT=dist/Hibi.app
rm -rf dist/Hibi.app
mkdir -p dist
cp -R "$SRC" "$OUT"
APP="$OUT/Contents/Resources/app"
mkdir -p "$APP"
cp -R main.js preload.js package.json lib renderer "$APP/"
rm -f "$OUT/Contents/Resources/default_app.asar"
PL="$OUT/Contents/Info.plist"
plutil -replace CFBundleName -string Hibi "$PL"
plutil -replace CFBundleDisplayName -string Hibi "$PL"
plutil -replace CFBundleIdentifier -string local.saki.hibi "$PL"
xattr -cr "$OUT"
codesign --force --deep --sign - "$OUT"
rm -rf /Applications/Hibi.app
cp -R "$OUT" /Applications/Hibi.app
echo "できました: /Applications/Hibi.app"
