import { contextBridge, ipcRenderer } from 'electron'
import type {
  AnalyzeProgress,
  CleanProgress,
  HealthScanProgress,
  JunkCategoryId,
  RobotOverlayState,
  RobotSettings,
} from '@/types/ipc'

function subscribe<T>(
  channel: string,
  callback: (update: T) => void
): () => void {
  const listener = (_event: unknown, payload: T) => callback(payload)
  ipcRenderer.on(channel, listener as never)
  return () => {
    ipcRenderer.removeListener(channel, listener as never)
  }
}

export const preload = {
  getAppInfo: () => ipcRenderer.invoke('app:info'),

  getDrives: () => ipcRenderer.invoke('disk:drives'),

  scanHealth: () => ipcRenderer.invoke('health:scan'),

  cleanHealth: (categoryIds: JunkCategoryId[]) =>
    ipcRenderer.invoke('health:clean', categoryIds),

  analyzeDisk: (rootPath: string) =>
    ipcRenderer.invoke('disk:analyze', rootPath),

  selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),

  getLogTail: () => ipcRenderer.invoke('log:getTail'),

  getRobotSettings: (): Promise<RobotSettings> =>
    ipcRenderer.invoke('robot:getSettings'),

  setDesktopRobot: (visible: boolean): Promise<RobotSettings> =>
    ipcRenderer.invoke('robot:setDesktop', visible),

  onRobotState: (callback: (state: RobotOverlayState) => void) =>
    subscribe<RobotOverlayState>('robot:state', callback),

  onHealthProgress: (callback: (update: HealthScanProgress) => void) =>
    subscribe<HealthScanProgress>('health:progress', callback),

  onCleanProgress: (callback: (update: CleanProgress) => void) =>
    subscribe<CleanProgress>('health:cleanProgress', callback),

  onAnalyzeProgress: (callback: (update: AnalyzeProgress) => void) =>
    subscribe<AnalyzeProgress>('disk:analyzeProgress', callback),
}

contextBridge.exposeInMainWorld('electronAPI', preload)

// Note: the Window.electronAPI type is declared once in
// src/types/electron.ts. Declaring it here too would conflict
// when both files are type-checked.
