// Leave profile selection and installation to the developer. Some browsers ignore external chrome:// links.
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';

export function openChrome(folder) {
  const page = 'chrome://extensions/';
  console.log('In Chrome, open ' + page + ' and turn on Developer mode.');
  console.log('Choose Load unpacked and select the folder above. On a Mac, press ⌘⇧G to paste the path.');
  console.log('Already installed from this folder? Click Reload on its card, then refresh your tabs.');
  function launch(command, ...args) {
    const app = spawn(command, args, { detached: true, stdio: 'ignore' });
    app.on('error', () => console.warn('Could not start ' + command + '. Follow the steps above.'));
    app.unref();
  }
  if (process.platform === 'darwin') {
    launch('open', '-a', 'Google Chrome', page);
    launch('open', '-R', folder);
  } else if (process.platform === 'win32') {
    launch('chrome.exe', page);
    launch('explorer.exe', '/select,', folder);
  } else if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) {
    launch('google-chrome', page);
    launch('xdg-open', dirname(folder));
  }
}
