#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v node >/dev/null || { echo 'Install Node.js from nodejs.org, then open this file again.'; exit 1; }
node install-devin.mjs --remove
echo 'Remove the Devin subscription in Harness203 Settings too.'
