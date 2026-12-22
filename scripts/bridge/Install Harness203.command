#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
node install-chatgpt.mjs
echo 'Return to Harness203 and choose Continue with ChatGPT.'
