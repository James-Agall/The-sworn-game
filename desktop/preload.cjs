// The page's one door to the app (sandboxed): the interface scale (Q5.7), which is the window's own page zoom.
const { contextBridge, webFrame } = require("electron");
contextBridge.exposeInMainWorld("swornDesktop", {
  setScale: (f) => webFrame.setZoomFactor(Math.min(2, Math.max(0.5, Number(f) || 1))),
});
