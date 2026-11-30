import { contextBridge, ipcRenderer } from 'electron'
import type {
  AnalyzeProgress,
  CleanProgress,
  ContextBrowserId,
  DustbinLevel,
  EmptyDustbinResult,
  ExpertCleanResult,
  ExpertFileCategoryId,
  ExpertFileResult,
  ForegroundContext,
  HealthScanProgress,
  Language,
  NavigatePayload,
  RegistryBackupInfo,
  RegistryCleanItemResult,
  RegistryFinding,
  RegistryScanResult,
  RobotAction,
  RobotActionResult,
  RobotOverlayState,
  RobotSettings,
  ScanCategoryResult,
  ScanResultId,
  SmartSuggestPayload,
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

  cleanHealth: (categoryIds: ScanResultId[]) =>
    ipcRenderer.invoke('health:clean', categoryIds),

  // Context-aware scan (v0.7): scan where the user is looking.
  detectContext: (): Promise<ForegroundContext> =>
    ipcRenderer.invoke('context:detect'),

  scanContextFolder: (folderPath: string): Promise<ScanCategoryResult[]> =>
    ipcRenderer.invoke('context:scanFolder', folderPath),

  scanContextBrowser: (
    browser: ContextBrowserId
  ): Promise<ScanCategoryResult[]> =>
    ipcRenderer.invoke('context:scanBrowser', browser),

  analyzeDisk: (rootPath: string) =>
    ipcRenderer.invoke('disk:analyze', rootPath),

  selectFolder: () => ipcRenderer.invoke('dialog:selectFolder'),

  getLogTail: () => ipcRenderer.invoke('log:getTail'),

  getRobotSettings: (): Promise<RobotSettings> =>
    ipcRenderer.invoke('robot:getSettings'),

  setDesktopRobot: (visible: boolean): Promise<RobotSettings> =>
    ipcRenderer.invoke('robot:setDesktop', visible),

  // Language (v0.6): persist + broadcast to every window.
  setLanguage: (language: Language): Promise<RobotSettings> =>
    ipcRenderer.invoke('robot:setLanguage', language),

  onLanguageChange: (callback: (payload: { language: Language }) => void) =>
    subscribe<{ language: Language }>('app:language', callback),

  setDockInteractive: (interactive: boolean): Promise<boolean> =>
    ipcRenderer.invoke('robot:setDockInteractive', interactive),

  robotAction: (action: RobotAction): Promise<RobotActionResult> =>
    ipcRenderer.invoke('robot:action', action),

  getPendingSuggestion: (): Promise<SmartSuggestPayload | null> =>
    ipcRenderer.invoke('health:getPendingSuggestion'),

  onSmartSuggest: (callback: (payload: SmartSuggestPayload) => void) =>
    subscribe<SmartSuggestPayload>('health:smartSuggest', callback),

  onNavigateRequest: (callback: (payload: NavigatePayload) => void) =>
    subscribe<NavigatePayload>('app:goto', callback),

  onLogAppend: (callback: (payload: { line: string }) => void) =>
    subscribe<{ line: string }>('log:append', callback),

  onRobotState: (callback: (state: RobotOverlayState) => void) =>
    subscribe<RobotOverlayState>('robot:state', callback),

  onHealthProgress: (callback: (update: HealthScanProgress) => void) =>
    subscribe<HealthScanProgress>('health:progress', callback),

  onCleanProgress: (callback: (update: CleanProgress) => void) =>
    subscribe<CleanProgress>('health:cleanProgress', callback),

  onAnalyzeProgress: (callback: (update: AnalyzeProgress) => void) =>
    subscribe<AnalyzeProgress>('disk:analyzeProgress', callback),

  // Dustbin (v0.5): the robot empties itself at the Recycle Bin.
  getDustbinLevel: (): Promise<DustbinLevel> =>
    ipcRenderer.invoke('dustbin:get'),

  emptyDustbin: (): Promise<EmptyDustbinResult> =>
    ipcRenderer.invoke('dustbin:empty'),

  onDustbinLevel: (callback: (level: DustbinLevel) => void) =>
    subscribe<DustbinLevel>('dustbin:level', callback),

  // Expert mode (v0.4): deep system files + registry.
  scanExpertFiles: (): Promise<ExpertFileResult[]> =>
    ipcRenderer.invoke('expert:scanFiles'),

  cleanExpertFiles: (
    categoryIds: ExpertFileCategoryId[]
  ): Promise<ExpertCleanResult[]> =>
    ipcRenderer.invoke('expert:cleanFiles', categoryIds),

  scanRegistry: (): Promise<RegistryScanResult> =>
    ipcRenderer.invoke('expert:scanRegistry'),

  cleanRegistry: (
    findings: RegistryFinding[]
  ): Promise<RegistryCleanItemResult[]> =>
    ipcRenderer.invoke('expert:cleanRegistry', findings),

  listRegistryBackups: (): Promise<RegistryBackupInfo[]> =>
    ipcRenderer.invoke('expert:listBackups'),

  restoreRegistryBackup: (fileName: string): Promise<{
    ok: boolean
    error?: string
  }> => ipcRenderer.invoke('expert:restoreBackup', fileName),
}

contextBridge.exposeInMainWorld('electronAPI', preload)

// Note: the Window.electronAPI type is declared once in
// src/types/electron.ts. Declaring it here too would conflict
// when both files are type-checked.
