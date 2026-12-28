// Harness203 Cloud in the panel. Each responsibility has its own file and this one joins them:
//   ui-sync.js     when to sync, and what the panel says about it
//   ui-saved.js    the Saved work section, its dialogs and messages
//   ui-chat.js     saving the open chat
//   ui-files.js    snaps and saved files
//   ui-account.js  signing out, devices
//   ui-auth.js     signing in and staying signed in
import { wireAccount } from './ui-account.js';
import { wireAuth } from './ui-auth.js';
import { wireChat } from './ui-chat.js';
import { wireFiles } from './ui-files.js';
import { wireSaved } from './ui-saved.js';
import { wireSync } from './ui-sync.js';

export function wireCloud({ clear, running }) {
  // What the files share: the session that is signed in (`cloud.session`), the state of the open chat that
  // more than one of them changes, and the functions each offers the others. Each file adds its own.
  const cloud = { clear, running };
  // In this order: each file may use, while it is being set up, only what the files before it offer.
  wireSync(cloud);
  wireSaved(cloud);
  const chat = wireChat(cloud);
  wireFiles(cloud);
  wireAccount(cloud);
  wireAuth(cloud);
  cloud.connectForm();
  cloud.updateSave();
  return {
    connected: cloud.menu.connected,
    // History and traces changed on this device. A Google account uploads those only through the agreed
    // path in ui-sync.js, so for it only a memory change starts a sync from here.
    localChanged: changes => {
      if (cloud.session?.base && !changes.memory) return;
      cloud.syncShared();
    },
    ...chat,
    finish: async interrupted => {
      try { await chat.finish(interrupted); } finally { cloud.filesSettled(); }
    },
  };
}
