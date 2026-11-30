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
}

export function createTray(callbacks: TrayCallbacks): TrayHandle | null {
  let tray: Tray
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

  tray.setToolTip('RoboCleaner — Robot dọn rác Windows')

  const refresh = () => {
    const menu = Menu.buildFromTemplate([
      {
        label: 'Hiện/Ẩn robot',
        type: 'checkbox',
        checked: callbacks.isRobotVisible(),
        click: () => {
          callbacks.onToggleRobot()
          refresh()
        },
      },
      { label: 'Mở RoboCleaner', click: () => callbacks.onShowApp() },
      { type: 'separator' },
      { label: 'Thoát', click: () => callbacks.onQuit() },
    ])
    tray.setContextMenu(menu)
  }
  refresh()

  // Single click on the tray icon brings the main window back.
  tray.on('click', () => callbacks.onShowApp())

  return { tray, refresh }
}
