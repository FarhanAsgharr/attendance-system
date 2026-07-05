'use strict';

// Electron main process. Starts the embedded Express server (the same one used
// on the web) on a private OS-assigned port, then loads it in a native window.
const { app, BrowserWindow, shell, dialog } = require('electron');
const path = require('path');

// Store the SQLite database in the per-user writable app-data folder, NOT inside
// the (read-only) application bundle. Must be set before ../server is required.
process.env.DB_PATH = path.join(app.getPath('userData'), 'attendance.db');

// Single-instance: focus the existing window if the app is launched again.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let server = null;
  let mainWindow = null;

  async function createWindow() {
    let port;
    try {
      const { start } = require('../server');
      server = await start(0); // 0 → OS picks a free port, no conflicts
      port = server.address().port;
    } catch (err) {
      dialog.showErrorBox('Startup error', 'Could not start the attendance service:\n\n' + err.message);
      app.quit();
      return;
    }

    mainWindow = new BrowserWindow({
      width: 1240,
      height: 840,
      minWidth: 940,
      minHeight: 600,
      title: 'Attendance Management System',
      backgroundColor: '#f3f4f6',
      autoHideMenuBar: true, // hide the menu bar on Windows/Linux (Alt reveals it)
      webPreferences: { contextIsolation: true, nodeIntegration: false },
    });

    mainWindow.loadURL(`http://127.0.0.1:${port}`);

    // Open external links (e.g. GitHub) in the real browser, not inside the app.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      shell.openExternal(url);
      return { action: 'deny' };
    });
  }

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (server) server.close();
    if (process.platform !== 'darwin') app.quit();
  });
}
