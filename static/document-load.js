// Only Chrome's manifest injection includes this file. Attaching content.js
// to an already open tab must never tell the panel that the page just loaded.
globalThis.__harness203DocumentLoaded?.();
delete globalThis.__harness203DocumentLoaded;
