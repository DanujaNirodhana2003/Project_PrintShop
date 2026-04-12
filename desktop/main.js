const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

// Theme colors for the title bar overlay
const THEMES = {
    dark: { color: '#1e293b', symbolColor: '#94a3b8' },
    light: { color: '#ffffff', symbolColor: '#475569' }
};

let win;

function createWindow() {
    win = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        title: 'Print Direct Dashboard',
        icon: path.join(__dirname, '../icon.ico'), // Picks it up from the main folder!
        autoHideMenuBar: true,
        // Use hidden title bar so we can colour it to match our dashboard
        titleBarStyle: 'hidden',
        titleBarOverlay: {
            color: THEMES.dark.color,
            symbolColor: THEMES.dark.symbolColor,
            height: 38
        },
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            // Enable preload so renderer can send IPC messages
            preload: path.join(__dirname, 'preload.js')
        },
        backgroundColor: '#0f172a'
    });

    win.loadFile('index.html');

    // Optionally Open DevTools for debugging
    // win.webContents.openDevTools();
}

// Listen for theme change from renderer → update title bar overlay color
ipcMain.on('theme-changed', (event, theme) => {
    if (win && THEMES[theme]) {
        win.setTitleBarOverlay(THEMES[theme]);
    }
});

app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
