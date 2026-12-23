#!/bin/sh
# Builds ResuMy and puts it in /Applications. Your resumes in ~/ResuMy are not touched.
set -e
cd "$(dirname "$0")/.."
npm run typecheck
npm run build
npx electron-builder --mac dir --arm64 --publish never
if pgrep -xq ResuMy; then
  echo "ResuMy is open. Quit it, then run this again."
  exit 1
fi
APP=$(ls -d dist/mac*/ResuMy.app | head -1)
rm -rf /Applications/ResuMy.app
ditto "$APP" /Applications/ResuMy.app
# Leave one copy, so Spotlight shows a single ResuMy.
rm -rf dist
echo "Installed. Press Cmd+Space and type ResuMy."
