const { contextBridge, ipcRenderer } = require('electron');

// Expose a safe 'electron' API to the renderer (app.js)
contextBridge.exposeInMainWorld('electron', {
    // Call this when the theme changes to update the title bar color
    setTheme: (theme) => ipcRenderer.send('theme-changed', theme)
});
