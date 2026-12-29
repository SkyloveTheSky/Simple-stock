const { app, BrowserWindow, ipcMain, dialog, Menu } = require("electron");
const fs = require("fs");
const path = require("path");
const { startServer } = require("../server/app");
const { DEFAULT_PORT } = require("../server/constants");

let mainWindow = null;
let apiServer = null;
let apiApp = null;
let runtime = {
  apiBase: `http://127.0.0.1:${DEFAULT_PORT}`,
  serverError: null,
};

function dataDir() {
  if (!app.isPackaged) {
    return path.join(__dirname, "..", "data");
  }
  return path.join(app.getPath("userData"), "data");
}

function dbPath() {
  return path.join(dataDir(), "stock.db");
}

async function stopApi() {
  if (apiServer) {
    await new Promise((resolve) => apiServer.close(() => resolve()));
    apiServer = null;
  }
  if (apiApp?.locals?.db) {
    try {
      apiApp.locals.db.close();
    } catch {
      /* already closed */
    }
  }
  apiApp = null;
}

async function listenLocal(port) {
  return startServer({
    dbPath: dbPath(),
    dataDir: dataDir(),
    port,
    host: "127.0.0.1",
  });
}

async function startLocalApi() {
  runtime.serverError = null;
  if (apiServer) return;

  try {
    let started;
    try {
      started = await listenLocal(DEFAULT_PORT);
    } catch (error) {
      if (error.code !== "EADDRINUSE") throw error;
      started = await listenLocal(0);
    }
    apiServer = started.server;
    apiApp = started.app;
    const address = apiServer.address();
    runtime.apiBase = `http://127.0.0.1:${address.port}`;
  } catch (error) {
    runtime.serverError = error.message || "Impossible de démarrer l'application.";
  }
}

function sendNavigate(route) {
  if (mainWindow) mainWindow.webContents.send("navigate", route);
}

function buildMenu() {
  const template = [
    {
      label: "Fichier",
      submenu: [
        { label: "Import / Export", click: () => sendNavigate("/donnees") },
        { label: "Paramètres", click: () => sendNavigate("/parametres") },
        { type: "separator" },
        { label: "Quitter", role: "quit" },
      ],
    },
    {
      label: "Stock",
      submenu: [
        { label: "Tableau de bord", click: () => sendNavigate("/") },
        { label: "Stock actuel", click: () => sendNavigate("/stock") },
        { label: "Mouvements", click: () => sendNavigate("/mouvements") },
        { label: "Bons", click: () => sendNavigate("/bons") },
        { label: "Inventaires", click: () => sendNavigate("/inventaires") },
        { label: "Alertes", click: () => sendNavigate("/alertes") },
        { label: "Historique", click: () => sendNavigate("/historique") },
      ],
    },
    {
      label: "Catalogue",
      submenu: [
        { label: "Articles", click: () => sendNavigate("/articles") },
        { label: "Catégories", click: () => sendNavigate("/categories") },
      ],
    },
    {
      label: "Aide",
      submenu: [
        {
          label: "À propos",
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "À propos",
              message: "Simple-stock",
              detail: "Logiciel local de gestion de stock pour Windows.",
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function loadRenderer() {
  if (!app.isPackaged) {
    try {
      await mainWindow.loadURL("http://127.0.0.1:5173");
      return;
    } catch {
      /* Vite absent : on charge la version compilée. */
    }
  }
  await mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    title: "Simple-stock",
    icon: path.join(__dirname, "icon.ico"),
    backgroundColor: "#f0f0f0",
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  loadRenderer();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    buildMenu();
    await startLocalApi();
    createWindow();
  });
}

app.on("window-all-closed", async () => {
  await stopApi();
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("runtime:get", () => runtime);

ipcMain.handle("backup:save", async () => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Enregistrer la sauvegarde",
    defaultPath: `stock-sauvegarde-${new Date().toISOString().slice(0, 10)}.db`,
    filters: [{ name: "Base SQLite", extensions: ["db"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle("backup:restore", async () => {
  const confirm = await dialog.showMessageBox(mainWindow, {
    type: "warning",
    buttons: ["Annuler", "Restaurer"],
    defaultId: 0,
    cancelId: 0,
    title: "Restaurer une sauvegarde",
    message: "La restauration remplace toutes les données actuelles.",
  });
  if (confirm.response !== 1) return { canceled: true };

  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choisir une sauvegarde",
    filters: [{ name: "Base SQLite", extensions: ["db"] }],
    properties: ["openFile"],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return { canceled: false, filePath: result.filePaths[0] };
});

ipcMain.handle("export:save", async (_event, options = {}) => {
  const format = options.format === "csv" ? "csv" : "xlsx";
  const result = await dialog.showSaveDialog(mainWindow, {
    title: "Enregistrer l'export",
    defaultPath: options.defaultPath || `export.${format}`,
    filters:
      format === "csv"
        ? [{ name: "CSV", extensions: ["csv"] }]
        : [{ name: "Excel", extensions: ["xlsx"] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle("import:open", async (_event, options = {}) => {
  const format = options.format === "xlsx" ? "xlsx" : "csv";
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choisir un fichier à importer",
    filters:
      format === "xlsx"
        ? [{ name: "Excel", extensions: ["xlsx"] }]
        : [{ name: "CSV", extensions: ["csv", "txt"] }],
    properties: ["openFile"],
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return { canceled: false, filePath: result.filePaths[0] };
});

ipcMain.handle("fs:write", (_event, filePath, data) => {
  fs.writeFileSync(filePath, Buffer.from(data));
  return true;
});

ipcMain.handle("fs:read", (_event, filePath) => {
  return fs.readFileSync(filePath);
});
