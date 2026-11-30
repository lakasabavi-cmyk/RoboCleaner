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
import {
  cleanContextFolder,
  detectForegroundContext,
  scanContextBrowser,
  scanContextFolder,
} from '../../backend/services/contextScan'
import {
  scanExpertFiles,
  cleanExpertFiles,
  scanRegistry,
  cleanRegistry,
  listRegistryBackups,
  restoreRegistryBackup,
} from '../../backend/services/expert'
import { analyzeDisk } from '../../backend/services/diskAnalyzer'
import { getDrives } from '../../backend/services/drives'
import { getJunkCategories } from '../../backend/services/platform'
import { RobotEngine } from './robotEngine'
import { loadSettings, updateSettings } from './settings'
import { createTray, type TrayHandle } from './tray'
import { formatBytes, formatCount } from '../../src/lib/format'
import { DUSTBIN_CAPACITY_BYTES } from '../../src/types/ipc'
import type {
  CleanResult,
  ContextBrowserId,
  ContextCategoryId,
  ExpertCleanResult,
  ExpertFileCategoryId,
  ForegroundContext,
  JunkCategoryId,
  Language,
  RegistryFinding,
  RobotActionResult,
  ScanCategoryResult,
  SmartSuggestPayload,
} from '../../src/types/ipc'
import path from 'path'
// (The main bundle is CommonJS — see build:electron in package.json —
// so __dirname is available natively.)

// v0.5.1 — RAM: disable hardware acceleration. This is a small utility
// app with tiny canvases; software rendering is plenty, and it removes
// the Chromium GPU process entirely — on the user's PC that process
// crashed 3 times in a row (exit_code=-1073740791) and kept warning
// "tile memory limits exceeded". Must be called before the app is ready.
app.disableHardwareAcceleration()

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

/** Send an event to the main window; if the page is still loading
 *  (freshly created window), wait for it so the event is not lost. */
function sendToMainWhenReady(channel: string, payload: unknown) {
  if (!mainWindow) return
  if (mainWindow.webContents.isLoading()) {
    mainWindow.webContents.once('did-finish-load', () => {
      mainWindow?.webContents.send(channel, payload)
    })
  } else {
    mainWindow.webContents.send(channel, payload)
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
  buildAppMenu(settings.language ?? 'en')
  createWindow()

  robotEngine = new RobotEngine()
  // Dustbin meter (v0.5): whenever the engine's dustbin level changes
  // (after a clean, or after the robot empties itself), push it to
  // the main window so the sidebar meter stays live.
  robotEngine.onDustbinLevel = (level) => {
    sendToMainWhenReady('dustbin:level', level)
  }
  if (settings.desktopRobot) {
    robotEngine.createOverlay()
  }

  trayHandle = createTray(
    {
      onToggleRobot: () => {
        const next = !loadSettings().desktopRobot
        updateSettings({ desktopRobot: next })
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
    },
    settings.language ?? 'en'
  )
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
  // Merge, never overwrite: a bare save would drop the dustbin level.
  const settings = updateSettings({ desktopRobot: Boolean(visible) })
  if (settings.desktopRobot) {
    robotEngine?.setVisible(true)
  } else {
    robotEngine?.setVisible(false)
  }
  trayHandle?.refresh()
  return settings
})

// ---- Dustbin (v0.5) -------------------------------------------------
ipcMain.handle('dustbin:get', () =>
  robotEngine?.getDustbinLevel() ?? {
    levelBytes: loadSettings().dustbinBytes ?? 0,
    capacityBytes: DUSTBIN_CAPACITY_BYTES,
    emptying: false,
  }
)

ipcMain.handle('dustbin:empty', () =>
  robotEngine?.requestEmpty() ?? {
    ok: false,
    reason:
      (loadSettings().language ?? 'en') === 'vi'
        ? 'Robot chưa sẵn sàng.'
        : 'Robot is not ready yet.',
  }
)

// ---- Drives ----------------------------------------------------------
ipcMain.handle('disk:drives', async () => getDrives())

// ---- Health Check ----------------------------------------------------
// One health job (scan or clean) at a time — the main window and the
// robot buttons share these helpers, so a second start while one is
// running is refused instead of overlapping two deletions.
let healthJobRunning = false

/** The folder of the last context scan (v0.7). The context cleaner
 *  only ever deletes inside this folder — the renderer passes
 *  category ids, never a path, so a crafted IPC call cannot point
 *  the cleaner at an arbitrary directory. Reset on every new
 *  context scan. */
let lastContextRoot: string | null = null

/** Safe set for the robot's Quick Clean / Smart Clean (v0.3): temp and
 *  thumbnail/log junk only. NEVER Recycle Bin, NEVER browser data. */
const SAFE_QUICK_IDS: JunkCategoryId[] = [
  'winTemp',
  'userTemp',
  'thumbnails',
  'logs',
]

function beginHealthJob(): void {
  // The empty sequence counts as a job: never start a scan/clean
  // while the robot is on its way to the bin (or dumping) — the
  // engine would have to abandon the sequence mid-way.
  if (robotEngine?.isEmptying()) {
    throw new Error('Robot đang đi xả rác — đợi nó xả xong rồi thử lại.')
  }
  if (healthJobRunning) {
    throw new Error('Đang có một tác vụ quét/dọn chạy rồi — đợi xong rồi thử lại.')
  }
  healthJobRunning = true
}

async function doHealthScan(): Promise<ScanCategoryResult[]> {
  beginHealthJob()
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
  } finally {
    healthJobRunning = false
  }
}

async function doHealthClean(categoryIds: string[]): Promise<CleanResult[]> {
  beginHealthJob()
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
    // Context-scan categories (ctx*) are cleaned by the context
    // cleaner inside the folder of the last context scan — never
    // mixed with the fixed Health Check set in one run.
    const isContext = categoryIds.length > 0 && categoryIds.every((id) => id.startsWith('ctx'))
    const isMixed = categoryIds.some((id) => id.startsWith('ctx')) && !isContext
    if (isMixed) {
      throw new Error('Không thể dọn chung hạng mục ngữ cảnh với hạng mục thường.')
    }
    if (isContext && !lastContextRoot) {
      throw new Error('Chưa có thư mục ngữ cảnh nào được quét — quét lại rồi hãy dọn.')
    }
    const result = isContext
      ? await cleanContextFolder(
          lastContextRoot as string,
          categoryIds as ContextCategoryId[],
          send
        )
      : await cleanHealth(categoryIds as never, send)
    // The trash the robot just collected goes into its dustbin (v0.5)
    // — add it BEFORE setDone so a full dustbin sends the robot to
    // empty itself instead of showing the done badge.
    const freed = result.reduce((s, r) => s + r.freedBytes, 0)
    if (freed > 0) robotEngine?.addDustbin(freed)
    robotEngine?.setDone()
    return result
  } catch (err) {
    robotEngine?.setIdle()
    throw err
  } finally {
    healthJobRunning = false
  }
}

ipcMain.handle('health:scan', async () => doHealthScan())

ipcMain.handle('health:clean', async (_event, categoryIds: string[]) =>
  doHealthClean(categoryIds)
)

// ---- Context-aware scan (v0.7): "Quét chỗ tôi đang xem" --------------
ipcMain.handle('context:detect', async (): Promise<ForegroundContext> => {
  // The button lives in the main window, so when the user clicks it
  // the app itself is the foreground window — detection would always
  // see RoboCleaner and fall back. Minimize first so Windows hands
  // focus back to the window the user was looking at before opening
  // the app, detect that one, then bring the app back.
  const wasVisible = mainWindow?.isVisible() ?? false
  const wasMinimized = mainWindow?.isMinimized() ?? false
  try {
    if (mainWindow && wasVisible && !wasMinimized) {
      mainWindow.minimize()
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
    return await detectForegroundContext()
  } finally {
    if (mainWindow && wasVisible && !wasMinimized) {
      mainWindow.restore()
      mainWindow.focus()
    }
  }
})

ipcMain.handle(
  'context:scanFolder',
  async (_event, folderPath: string): Promise<ScanCategoryResult[]> => {
    beginHealthJob()
    robotEngine?.setWorking()
    try {
      if (
        typeof folderPath !== 'string' ||
        folderPath.length === 0 ||
        !path.isAbsolute(folderPath)
      ) {
        throw new Error('Đường dẫn thư mục không hợp lệ.')
      }
      lastContextRoot = folderPath
      const result = await scanContextFolder(folderPath)
      robotEngine?.setDone()
      return result
    } catch (err) {
      lastContextRoot = null
      robotEngine?.setIdle()
      throw err
    } finally {
      healthJobRunning = false
    }
  }
)

ipcMain.handle(
  'context:scanBrowser',
  async (
    _event,
    browser: ContextBrowserId
  ): Promise<ScanCategoryResult[]> => {
    beginHealthJob()
    robotEngine?.setWorking()
    try {
      if (browser !== 'chrome' && browser !== 'edge') {
        throw new Error('Trình duyệt này chưa có hạng mục cache trong app.')
      }
      lastContextRoot = null
      const result = await scanContextBrowser(browser)
      robotEngine?.setDone()
      return result
    } catch (err) {
      robotEngine?.setIdle()
      throw err
    } finally {
      healthJobRunning = false
    }
  }
)

// ---- Robot dock buttons (v0.3; on the charging dock since v0.6) ----
ipcMain.handle('robot:setDockInteractive', (_event, interactive: boolean) => {
  robotEngine?.setDockInteractive(Boolean(interactive))
  return true
})

ipcMain.handle('robot:setLanguage', (_event, language: string) => {
  // Persist, rebuild the native menu + tray in the new language, and
  // tell every window (main + overlay/dock/bin) to switch.
  const lang: Language = language === 'vi' ? 'vi' : 'en'
  const settings = updateSettings({ language: lang })
  buildAppMenu(lang)
  trayHandle?.setLanguage(lang)
  trayHandle?.refresh()
  mainWindow?.webContents.send('app:language', { language: lang })
  robotEngine?.broadcast('app:language', { language: lang })
  return settings
})

/** A Smart Clean suggestion waiting for the Health Check page to pick
 *  it up (the page may not be mounted yet when the robot button is
 *  clicked, so it is stored here and consumed once via
 *  'health:getPendingSuggestion'). */
let pendingSmartSuggest: SmartSuggestPayload | null = null

ipcMain.handle('health:getPendingSuggestion', () => {
  const payload = pendingSmartSuggest
  pendingSmartSuggest = null
  return payload
})

ipcMain.handle(
  'robot:action',
  async (_event, action: string): Promise<RobotActionResult> => {
    switch (action) {
      case 'settings':
        // The Settings page holds the language + robot toggle.
        showMainWindow()
        sendToMainWhenReady('app:goto', { page: 'settings' })
        return { ok: true }

      case 'manual-clean':
        showMainWindow()
        sendToMainWhenReady('app:goto', { page: 'health' })
        return { ok: true }

      case 'quick-clean': {
        if (healthJobRunning) return { ok: false, reason: 'busy' }
        try {
          const results = await doHealthScan()
          const ids = SAFE_QUICK_IDS.filter(
            (id) =>
              (results.find((r) => r.id === id)?.sizeBytes ?? 0) > 0
          )
          let freed = 0
          if (ids.length > 0) {
            const cleaned = await doHealthClean(ids)
            freed = cleaned.reduce((s, r) => s + r.freedBytes, 0)
          }
          const line =
            freed > 0
              ? `[dọn nhanh] robot đã dọn ${formatBytes(freed)} (${ids.join(', ')})`
              : '[dọn nhanh] robot đã quét xong — không tìm thấy rác trong các hạng mục an toàn'
          LogService.log('clean', line)
          mainWindow?.webContents.send('log:append', { line })
          return { ok: true, freedBytes: freed }
        } catch (err) {
          return { ok: false, reason: (err as Error).message }
        }
      }

      case 'smart-clean': {
        if (healthJobRunning) return { ok: false, reason: 'busy' }
        try {
          const results = await doHealthScan()
          const selectedIds = SAFE_QUICK_IDS.filter(
            (id) =>
              (results.find((r) => r.id === id)?.sizeBytes ?? 0) > 0
          )
          const payload: SmartSuggestPayload = { results, selectedIds }
          // Nothing is deleted yet — the Health Check page pre-ticks
          // these categories and the user confirms once before any
          // deletion happens.
          pendingSmartSuggest = payload
          showMainWindow()
          sendToMainWhenReady('app:goto', { page: 'health' })
          sendToMainWhenReady('health:smartSuggest', payload)
          LogService.log(
            'clean',
            `[gợi ý] robot đề xuất dọn ${formatCount(selectedIds.length)} hạng mục an toàn (${selectedIds.join(', ') || 'không có rác'})`
          )
          return { ok: true }
        } catch (err) {
          return { ok: false, reason: (err as Error).message }
        }
      }

      default:
        return { ok: false, reason: 'unknown action' }
    }
  }
)

// ---- Expert mode (v0.4) ---------------------------------------------
// One expert job at a time — registry work especially must never
// overlap another scan/clean.
let expertJobRunning = false

function beginExpertJob(): void {
  if (robotEngine?.isEmptying()) {
    throw new Error('Robot đang đi xả rác — đợi nó xả xong rồi thử lại.')
  }
  if (expertJobRunning) {
    throw new Error('Đang có một tác vụ Chuyên gia chạy rồi — đợi xong rồi thử lại.')
  }
  expertJobRunning = true
}

ipcMain.handle('expert:scanFiles', async () => {
  beginExpertJob()
  robotEngine?.setWorking()
  try {
    const result = await scanExpertFiles()
    robotEngine?.setDone()
    return result
  } catch (err) {
    robotEngine?.setIdle()
    throw err
  } finally {
    expertJobRunning = false
  }
})

ipcMain.handle(
  'expert:cleanFiles',
  async (_event, categoryIds: ExpertFileCategoryId[]) => {
    beginExpertJob()
    robotEngine?.setWorking()
    try {
      const result: ExpertCleanResult[] = await cleanExpertFiles(categoryIds)
      robotEngine?.setDone()
      return result
    } catch (err) {
      robotEngine?.setIdle()
      throw err
    } finally {
      expertJobRunning = false
    }
  }
)

ipcMain.handle('expert:scanRegistry', async () => {
  beginExpertJob()
  robotEngine?.setWorking()
  try {
    const result = await scanRegistry()
    robotEngine?.setDone()
    return result
  } catch (err) {
    robotEngine?.setIdle()
    throw err
  } finally {
    expertJobRunning = false
  }
})

ipcMain.handle(
  'expert:cleanRegistry',
  async (_event, findings: RegistryFinding[]) => {
    beginExpertJob()
    robotEngine?.setWorking()
    try {
      const result = await cleanRegistry(findings)
      robotEngine?.setDone()
      return result
    } catch (err) {
      robotEngine?.setIdle()
      throw err
    } finally {
      expertJobRunning = false
    }
  }
)

ipcMain.handle('expert:listBackups', async () => listRegistryBackups())

ipcMain.handle('expert:restoreBackup', async (_event, fileName: string) =>
  restoreRegistryBackup(fileName)
)

// ---- Disk Analyzer ---------------------------------------------------
ipcMain.handle('disk:analyze', async (_event, rootPath: string) => {
  if (robotEngine?.isEmptying()) {
    throw new Error('Robot đang đi xả rác — đợi nó xả xong rồi thử lại.')
  }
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
      title:
        (loadSettings().language ?? 'en') === 'vi'
          ? 'Chọn thư mục để phân tích'
          : 'Choose a folder to analyze',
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
// Native menu labels follow the UI language (v0.6); rebuilt whenever
// the language changes (see 'robot:setLanguage').
const MENU_STRINGS: Record<
  Language,
  {
    file: string
    quit: string
    view: string
    reload: string
    forceReload: string
    devTools: string
  }
> = {
  en: {
    file: 'File',
    quit: 'Quit',
    view: 'View',
    reload: 'Reload',
    forceReload: 'Reload (clear cache)',
    devTools: 'Developer Tools',
  },
  vi: {
    file: 'Tệp',
    quit: 'Thoát',
    view: 'Xem',
    reload: 'Tải lại',
    forceReload: 'Tải lại (xóa cache)',
    devTools: 'Công cụ nhà phát triển',
  },
}

function buildAppMenu(lang: Language): void {
  const s = MENU_STRINGS[lang]
  const template: MenuItemConstructorOptions[] = [
    {
      label: s.file,
      submenu: [
        {
          label: s.quit,
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            quitApp()
          },
        },
      ],
    },
    {
      label: s.view,
      submenu: [
        { role: 'reload', label: s.reload },
        { role: 'forceReload', label: s.forceReload },
        { role: 'toggleDevTools', label: s.devTools },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
