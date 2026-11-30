import {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  dialog,
  type MenuItemConstructorOptions,
} from 'electron'
import { isDev } from './utils'
import { LogService } from '../../backend/services/log.service'
import { scanHealth, cleanHealth } from '../../backend/services/healthCheck'
import { analyzeDisk } from '../../backend/services/diskAnalyzer'
import { getDrives } from '../../backend/services/drives'
import path from 'path'
// (The main bundle is CommonJS — see build:electron in package.json —
// so __dirname is available natively.)

let mainWindow: BrowserWindow | null = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1020,
    minHeight: 640,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      // The preload is a bundled CommonJS file; Electron's sandboxed
      // renderer loader will not execute it, which silently leaves
      // window.electronAPI undefined in the page. contextIsolation
      // stays on and nodeIntegration stays off, so the renderer
      // still has no direct Node access.
      sandbox: false,
    },
  })

  mainWindow.webContents.on('preload-error', (_event, preloadPath, error) => {
    console.error(`[preload] failed to load ${preloadPath}:`, error)
  })

  const startUrl = isDev
    ? 'http://localhost:5173'
    : `file://${path.join(__dirname, '../app/index.html')}`

  mainWindow.loadURL(startUrl)

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.on('ready', () => {
  LogService.log(
    'app',
    `RoboCleaner started (platform ${process.platform}, node ${process.versions.node})`
  )
  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow()
  }
})

// ---- App info -------------------------------------------------------
ipcMain.handle('app:info', () => {
  const pkg = { version: app.getVersion() }
  return { version: pkg.version, platform: process.platform }
})

// ---- Drives ----------------------------------------------------------
ipcMain.handle('disk:drives', async () => getDrives())

// ---- Health Check ----------------------------------------------------
ipcMain.handle('health:scan', async () => {
  const send = (update: unknown) =>
    mainWindow?.webContents.send('health:progress', update)
  return scanHealth(send)
})

ipcMain.handle('health:clean', async (_event, categoryIds: string[]) => {
  const send = (update: unknown) =>
    mainWindow?.webContents.send('health:cleanProgress', update)
  return cleanHealth(categoryIds as never, send)
})

// ---- Disk Analyzer ---------------------------------------------------
ipcMain.handle('disk:analyze', async (_event, rootPath: string) => {
  const send = (update: unknown) =>
    mainWindow?.webContents.send('disk:analyzeProgress', update)
  return analyzeDisk(rootPath, send)
})

// ---- Folder picker ---------------------------------------------------
ipcMain.handle('dialog:selectFolder', async () => {
  if (!mainWindow) {
    return { canceled: true }
  }
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Chọn thư mục để phân tích',
      properties: ['openDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true }
    }
    return { canceled: false, path: result.filePaths[0] }
  } catch (error) {
    return { canceled: true, error: (error as Error).message }
  }
})

// ---- Log -------------------------------------------------------------
ipcMain.handle('log:getTail', async () => LogService.getTail(100))

// ---- Menu ------------------------------------------------------------
const template: MenuItemConstructorOptions[] = [
  {
    label: 'Tệp',
    submenu: [
      {
        label: 'Thoát',
        accelerator: 'CmdOrCtrl+Q',
        click: () => {
          app.quit()
        },
      },
    ],
  },
  {
    label: 'Xem',
    submenu: [
      { role: 'reload', label: 'Tải lại' },
      { role: 'forceReload', label: 'Tải lại (xóa cache)' },
      { role: 'toggleDevTools', label: 'Công cụ nhà phát triển' },
    ],
  },
]

Menu.setApplicationMenu(Menu.buildFromTemplate(template))
