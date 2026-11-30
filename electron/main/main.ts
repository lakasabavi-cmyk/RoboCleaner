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
import { getJunkCategories } from '../../backend/services/platform'
import { RobotEngine } from './robotEngine'
import { loadSettings, saveSettings } from './settings'
import { createTray, type TrayHandle } from './tray'
import path from 'path'
// (The main bundle is CommonJS — see build:electron in package.json —
// so __dirname is available natively.)

let mainWindow: BrowserWindow | null = null
let robotEngine: RobotEngine | null = null
let trayHandle: TrayHandle | null = null
/** True only while the app is really quitting (tray/menu/Ctrl+Q). */
let isQuitting = false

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

  // Close button hides to the tray instead of quitting — the robot
  // keeps roaming and the tray icon brings the window back. A real
  // quit only happens from the tray/menu (isQuitting).
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function showMainWindow() {
  if (mainWindow === null) {
    createWindow()
  } else {
    mainWindow.show()
    mainWindow.focus()
  }
}

function quitApp() {
  isQuitting = true
  app.quit()
}

app.on('ready', () => {
  LogService.log(
    'app',
    `RoboCleaner started (platform ${process.platform}, node ${process.versions.node})`
  )
  const settings = loadSettings()
  createWindow()

  robotEngine = new RobotEngine()
  if (settings.desktopRobot) {
    robotEngine.createOverlay()
  }

  trayHandle = createTray({
    onToggleRobot: () => {
      const next = !loadSettings().desktopRobot
      saveSettings({ desktopRobot: next })
      if (next) {
        robotEngine?.setVisible(true)
      } else {
        robotEngine?.setVisible(false)
      }
      return next
    },
    onShowApp: () => showMainWindow(),
    onQuit: () => quitApp(),
    isRobotVisible: () => loadSettings().desktopRobot,
  })
})

// The tray keeps the app alive: closing the main window hides it
// instead of quitting (see the 'close' handler above), so there is
// deliberately no quit here.
app.on('window-all-closed', () => {
  // Intentionally empty — quit only via tray/menu (quitApp).
})

app.on('before-quit', () => {
  robotEngine?.destroy()
  robotEngine = null
  trayHandle?.tray.destroy()
  trayHandle = null
})

app.on('activate', () => {
  showMainWindow()
})

// ---- App info -------------------------------------------------------
ipcMain.handle('app:info', () => {
  const pkg = { version: app.getVersion() }
  return { version: pkg.version, platform: process.platform }
})

// ---- Desktop robot ---------------------------------------------------
ipcMain.handle('robot:getSettings', () => loadSettings())

ipcMain.handle('robot:setDesktop', (_event, visible: boolean) => {
  const settings = { desktopRobot: Boolean(visible) }
  saveSettings(settings)
  if (settings.desktopRobot) {
    robotEngine?.setVisible(true)
  } else {
    robotEngine?.setVisible(false)
  }
  trayHandle?.refresh()
  return settings
})

// ---- Drives ----------------------------------------------------------
ipcMain.handle('disk:drives', async () => getDrives())

// ---- Health Check ----------------------------------------------------
ipcMain.handle('health:scan', async () => {
  const defs = await getJunkCategories()
  const total = Math.max(defs.length, 1)
  let done = 0
  robotEngine?.setWorkingProgress(0)
  const send = (update: unknown) => {
    mainWindow?.webContents.send('health:progress', update)
    const phase = (update as { phase?: string }).phase
    if (phase === 'done') {
      done += 1
      robotEngine?.setWorkingProgress(done / total)
    }
  }
  try {
    const result = await scanHealth(send)
    robotEngine?.setDone()
    return result
  } catch (err) {
    robotEngine?.setIdle()
    throw err
  }
})

ipcMain.handle('health:clean', async (_event, categoryIds: string[]) => {
  const total = Math.max(categoryIds.length, 1)
  let done = 0
  robotEngine?.setWorkingProgress(0)
  const send = (update: unknown) => {
    mainWindow?.webContents.send('health:cleanProgress', update)
    const phase = (update as { phase?: string }).phase
    if (phase === 'done') {
      done += 1
      robotEngine?.setWorkingProgress(done / total)
    }
  }
  try {
    const result = await cleanHealth(categoryIds as never, send)
    robotEngine?.setDone()
    return result
  } catch (err) {
    robotEngine?.setIdle()
    throw err
  }
})

// ---- Disk Analyzer ---------------------------------------------------
ipcMain.handle('disk:analyze', async (_event, rootPath: string) => {
  // No known total → indeterminate sweep until it finishes.
  robotEngine?.setWorking()
  const send = (update: unknown) =>
    mainWindow?.webContents.send('disk:analyzeProgress', update)
  try {
    const result = await analyzeDisk(rootPath, send)
    robotEngine?.setDone()
    return result
  } catch (err) {
    robotEngine?.setIdle()
    throw err
  }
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
          quitApp()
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
