// System tray: the app lives here when the main window is hidden.
// The tray is why closing the main window does NOT quit the app — the
// robot keeps roaming and the user can bring the window back.
//
// On machines without a system tray (e.g. this Linux dev VM under bare
// Xvfb) creating the Tray can fail; that must never crash the app, so
// creation is wrapped in try/catch and the app simply runs without a
// tray icon there. Tray icon rendering on real Windows can only be
// verified on Hung's PC.

import { Menu, Tray, nativeImage } from 'electron'
import path from 'path'
import { LogService } from '../../backend/services/log.service'
import type { Language } from '../../src/types/ipc'

export interface TrayCallbacks {
  /** Toggle the desktop robot; returns the new visibility. */
  onToggleRobot: () => boolean
  /** Show (and focus) the main window. */
  onShowApp: () => void
  /** Quit the whole app for real. */
  onQuit: () => void
  /** Current desktop-robot visibility, for the checkbox state. */
  isRobotVisible: () => boolean
}

export interface TrayHandle {
  tray: Tray
  /** Rebuild the menu (e.g. after the robot toggle changes). */
  refresh: () => void
  /** Switch the menu language (v0.6). */
  setLanguage: (lang: Language) => void
}

// Tray menu labels follow the UI language (v0.6).
const TRAY_STRINGS: Record<
  Language,
  { toggle: string; open: string; quit: string; tooltip: string }
> = {
  en: {
    toggle: 'Show/Hide robot',
    open: 'Open RoboCleaner',
    quit: 'Quit',
    tooltip: 'RoboCleaner — Windows junk-cleaning robot',
  },
  vi: {
    toggle: 'Hiện/Ẩn robot',
    open: 'Mở RoboCleaner',
    quit: 'Thoát',
    tooltip: 'RoboCleaner — Robot dọn rác Windows',
  },
}

export function createTray(
  callbacks: TrayCallbacks,
  initialLanguage: Language = 'en'
): TrayHandle | null {
  let tray: Tray
  let language: Language = initialLanguage
  try {
    const iconPath = path.join(__dirname, '../../assets/tray.png')
    let image = nativeImage.createFromPath(iconPath)
    if (image.isEmpty()) {
      LogService.log('tray', `tray icon missing at ${iconPath}, using empty image`)
      image = nativeImage.createEmpty()
    }
    tray = new Tray(image)
  } catch (err) {
    LogService.log('tray', `could not create tray icon: ${(err as Error).message}`)
    return null
  }

  tray.setToolTip(TRAY_STRINGS[language].tooltip)

  const refresh = () => {
    const s = TRAY_STRINGS[language]
    const menu = Menu.buildFromTemplate([
      {
        label: s.toggle,
        type: 'checkbox',
        checked: callbacks.isRobotVisible(),
        click: () => {
          callbacks.onToggleRobot()
          refresh()
        },
      },
      { label: s.open, click: () => callbacks.onShowApp() },
      { type: 'separator' },
      { label: s.quit, click: () => callbacks.onQuit() },
    ])
    tray.setContextMenu(menu)
  }
  refresh()

  // Single click on the tray icon brings the main window back.
  tray.on('click', () => callbacks.onShowApp())

  return {
    tray,
    refresh,
    setLanguage: (lang: Language) => {
      language = lang
      tray.setToolTip(TRAY_STRINGS[language].tooltip)
    },
  }
}
