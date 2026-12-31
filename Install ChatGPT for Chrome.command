#!/bin/zsh -f
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v node >/dev/null || ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || major === 22 && minor >= 19 ? 0 : 1)'; then
  echo 'Install Node.js 22.19 or newer from https://nodejs.org/ and open this installer again.'
  exit 1
fi
if ! /usr/bin/xcrun --find swiftc >/dev/null 2>&1; then
  echo 'Install the Apple Command Line Tools with xcode-select --install, then open this installer again.'
  exit 1
fi
echo 'Installing the ChatGPT companion for the Chrome Web Store edition of Harness203…'
node scripts/bridge/install-chatgpt.mjs --store
echo 'Return to Harness203 and choose Continue with ChatGPT. You can close this window.'
