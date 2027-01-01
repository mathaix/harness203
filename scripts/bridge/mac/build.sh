#!/bin/bash
# A local test package. No install hooks, developer account or network calls.
set -euo pipefail
umask 022
cd "$(dirname "$0")/../../.."
version=$(/usr/bin/plutil -extract version raw -o - package.json)
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
work=$(mktemp -d "${TMPDIR:-/tmp}/harness203-mac.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
cache="${CLANG_MODULE_CACHE_PATH:-$work/cache}"
mkdir -p "$work/resources" dist/mac

# Separate receipts preserve existing installations. Each host can read
# only its own protocol, even when both are installed on the same Mac.
component() {
  local name="$1" host="$2" description="$3" id="$4"
  local payload="$work/$name" app="/Library/Application Support/Harness203/$name"
  local registry="/Library/Google/Chrome/NativeMessagingHosts"
  mkdir -p "$payload$app" "$payload$registry"
  local binary="$payload$app/companion"
  mv "$work/$name.bin" "$binary"
  codesign --force --sign - --identifier "$host" --options runtime --timestamp=none "$binary"
  codesign --verify --strict --all-architectures "$binary"
  cat > "$payload$registry/$host.json" <<JSON
{
  "name": "$host",
  "description": "$description",
  "path": "$app/companion",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://hpheplhncejknajfdemooicnoafnligl/"]
}
JSON
  pkgbuild --root "$payload" --identifier "$id" --version "$version" --install-location / \
    --ownership recommended "$work/$name.pkg"
}

cp scripts/bridge/keychain.swift "$work/main.swift"
for arch in arm64 x86_64; do
  xcrun swiftc -swift-version 5 -O -target "$arch-apple-macos12.0" -DSTORE_COMPANION \
    -module-cache-path "$cache" "$work/main.swift" scripts/bridge/mac/Chrome.swift \
    scripts/bridge/mac/Callback.swift -o "$work/$arch"
done
xcrun lipo -create "$work/arm64" "$work/x86_64" -output "$work/ChatGPT.bin"
chat=com.claramap.harness203.companion
component ChatGPT com.claramap.harness203.store 'Harness203 ChatGPT sign-in' "$chat"

xcrun swiftc -parse-as-library -O -target arm64-apple-macos26.0 \
  -module-cache-path "$cache" scripts/bridge/mac/Chrome.swift scripts/bridge/mac/Apple.swift \
  -o "$work/Apple.bin"
apple=com.claramap.harness203.apple
component Apple "$apple" 'Harness203 on-device Apple Intelligence' "$apple"

cat > "$work/resources/welcome.txt" <<'WELCOME'
Connect Harness203 to your Mac

The ChatGPT helper completes sign-in and keeps credentials in Keychain. On Apple silicon with macOS 26 or later, the Apple Intelligence helper runs prompts on this Mac.

Choose Customize to select individual helpers. Chrome starts each helper only when needed. The helpers are available to everyone on this Mac.
WELCOME
cat > "$work/resources/conclusion.txt" <<'DONE'
Finish in Chrome

Open Harness203, go to Settings and select Add a provider. Choose the provider you installed and allow Chrome to connect when prompted.
DONE
cat > "$work/Distribution.xml" <<XML
<installer-gui-script minSpecVersion="2">
  <title>Harness203 for Mac</title>
  <options customize="allow" require-scripts="true" hostArchitectures="arm64,x86_64"/>
  <domains enable_localSystem="true" enable_currentUserHome="false" enable_anywhere="false"/>
  <volume-check><allowed-os-versions><os-version min="12.0"/></allowed-os-versions></volume-check>
  <welcome file="welcome.txt" mime-type="text/plain"/>
  <conclusion file="conclusion.txt" mime-type="text/plain"/>
  <script><![CDATA[
    function supportsApple() {
      return system.compareVersions(system.version.ProductVersion, "26.0") >= 0 &&
        Number(system.sysctl("hw.optional.arm64")) === 1;
    }
  ]]></script>
  <choices-outline><line choice="chat"/><line choice="apple"/></choices-outline>
  <choice id="chat" title="ChatGPT subscription" start_selected="true">
    <pkg-ref id="$chat"/>
  </choice>
  <choice id="apple" title="Apple Intelligence" visible="supportsApple()"
          enabled="supportsApple()" start_selected="supportsApple()">
    <pkg-ref id="$apple"/>
  </choice>
  <pkg-ref id="$chat" version="$version" onConclusion="none">ChatGPT.pkg</pkg-ref>
  <pkg-ref id="$apple" version="$version" onConclusion="none">Apple.pkg</pkg-ref>
</installer-gui-script>
XML
productbuild --distribution "$work/Distribution.xml" --package-path "$work" \
  --resources "$work/resources" "$work/installer.pkg"
out="dist/mac/Harness203-Mac-$version-unsigned.pkg"
mv "$work/installer.pkg" "$out"
shasum -a 256 "$out"
