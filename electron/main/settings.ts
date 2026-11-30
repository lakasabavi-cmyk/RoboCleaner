// Tiny persisted settings (JSON in the app's userData folder).
// Only the desktop-robot toggle lives here in v0.2; keep it boring.

import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { RobotSettings } from '../../src/types/ipc'

const DEFAULTS: RobotSettings = {
  desktopRobot: true,
  dustbinBytes: 0,
  language: 'en',
}

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json')
}

export function loadSettings(): RobotSettings {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(settingsPath(), 'utf8')
    ) as Partial<RobotSettings>
    return { ...DEFAULTS, ...parsed }
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveSettings(settings: RobotSettings): void {
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true })
    fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2))
  } catch {
    // Settings are best-effort; a failed write must never break the app.
  }
}

/** Load, merge a partial update, save, and return the merged settings.
 *  Use this instead of saveSettings for single-field updates — a bare
 *  saveSettings({ desktopRobot: x }) would silently drop the other
 *  fields (e.g. the dustbin level, v0.5). */
export function updateSettings(
  partial: Partial<RobotSettings>
): RobotSettings {
  const merged: RobotSettings = { ...loadSettings(), ...partial }
  saveSettings(merged)
  return merged
}
