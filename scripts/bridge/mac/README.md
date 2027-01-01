# Harness203 for Mac

This package is for local testing with the Chrome Web Store edition of Harness203.
It requires macOS 12 or later and administrator approval. Users need neither Node.js
nor Xcode.

1. Open `dist/mac/Harness203-Mac-<version>-unsigned.pkg`. Choose **Customize** if you only want one helper.
2. In Harness203, choose **ChatGPT subscription** or **Apple Intelligence**.
3. Allow Chrome to connect. For ChatGPT, sign in with OpenAI.

## Build and verify

On a Mac with the macOS 26 SDK, Command Line Tools and Node.js, run these from the repository root.

```sh
npm run package:mac
npm run test:mac
```

The installer in `dist/mac/` is unsigned. Both executables have ad hoc
signatures for local execution. Before public distribution, sign both executables with
Developer ID Application, sign the package with Developer ID Installer, notarize
and staple it. Test the downloaded package on clean Apple silicon and Intel Macs.

The tests expand the package into a temporary directory and exercise the native
protocol with synthetic sign-in callbacks. They never install it or use Keychain.
A full acceptance test still needs a Store-ID extension and real sign-in, restart,
reconnect and sign-out checks.

## What gets installed

- `/Library/Application Support/Harness203/ChatGPT/companion`
- `/Library/Google/Chrome/NativeMessagingHosts/com.claramap.harness203.store.json`

These files are shared by all Chrome users on this Mac. Each macOS user stores
credentials in their own Keychain. Chrome launches the helper on demand. There is
no login item, background service or preinstall or postinstall hook.

The package leaves existing per-user registrations alone. A previous source
install can take precedence. Use a clean macOS user for acceptance testing.
To remove the system installation, first disconnect ChatGPT in Harness203 for
each affected user, then have an administrator remove the two files above.

## Apple Intelligence

The installer offers this component on Apple silicon with macOS 26 or later. Turn on Apple Intelligence in System Settings. The helper passes prompts to the on-device model and has no Keychain or sign-in operations. Chrome starts it only for the Store extension ID.

To remove only the Apple helper, remove these two files with administrator access.

- `/Library/Application Support/Harness203/Apple/companion`
- `/Library/Google/Chrome/NativeMessagingHosts/com.claramap.harness203.apple.json`
