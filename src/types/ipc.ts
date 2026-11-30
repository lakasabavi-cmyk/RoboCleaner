// Shared types between the Electron main process (backend/) and the
// renderer (src/). Plain data only — no Node/Electron imports here, so
// both sides can import this file.

export type JunkCategoryId =
  | 'winTemp'
  | 'userTemp'
  | 'recycleBin'
  | 'chromeCache'
  | 'edgeCache'
  | 'thumbnails'
  | 'logs'

export interface JunkCategoryInfo {
  id: JunkCategoryId
  /** Vietnamese display name, e.g. "Bộ nhớ tạm Windows". */
  name: string
  description: string
  /** The real filesystem paths this category covers (shown in the UI). */
  paths: string[]
  /** False when none of the paths exist on this machine. */
  exists: boolean
}

export interface ScanCategoryResult extends JunkCategoryInfo {
  sizeBytes: number
  fileCount: number
  /** Set when the scan hit an error (partial results still reported). */
  error?: string
}

export type HealthPhase = 'scanning' | 'done'

export interface HealthScanProgress {
  categoryId: JunkCategoryId
  phase: HealthPhase
  sizeBytes?: number
  fileCount?: number
  error?: string
}

export interface CleanResult {
  categoryId: JunkCategoryId
  freedBytes: number
  deletedFiles: number
  skippedFiles: number
  error?: string
}

export type CleanPhase = 'cleaning' | 'done'

export interface CleanProgress {
  categoryId: JunkCategoryId
  phase: CleanPhase
  freedBytes?: number
  deletedFiles?: number
  skippedFiles?: number
  error?: string
}

export type DiskCategoryId =
  | 'images'
  | 'video'
  | 'documents'
  | 'music'
  | 'archives'
  | 'other'

export interface DiskCategoryStat {
  id: DiskCategoryId
  name: string
  sizeBytes: number
  fileCount: number
}

export interface TopFile {
  path: string
  sizeBytes: number
}

export interface DiskAnalysisResult {
  root: string
  totalBytes: number
  fileCount: number
  dirCount: number
  skippedEntries: number
  /** True when the walk stopped early at the file cap. */
  truncated: boolean
  categories: DiskCategoryStat[]
  topFiles: TopFile[]
  durationMs: number
}

export interface AnalyzeProgress {
  filesScanned: number
  bytesSoFar: number
  currentDir?: string
}

export interface DriveInfo {
  path: string
  label: string
  totalBytes?: number
  freeBytes?: number
}

export interface AppInfo {
  version: string
  platform: NodeJS.Platform
}

/** Robot mode, owned by the main-process engine (robotEngine.ts). */
export type RobotMode = 'idle' | 'working' | 'done'

/** Frame state the engine sends to the desktop overlay window. */
export interface RobotOverlayState {
  /** Heading in radians (0 = facing right). */
  angle: number
  /** Brush spin phase in radians. */
  brush: number
  mode: RobotMode
  /** Job progress 0..1 (indeterminate jobs send a triangle wave). */
  progress: number
}

export interface RobotSettings {
  /** "Robot chạy khắp desktop" toggle — default ON. */
  desktopRobot: boolean
}

/** The API the preload script exposes to the renderer as window.electronAPI. */
export interface RoboCleanerAPI {
  getAppInfo: () => Promise<AppInfo>
  getDrives: () => Promise<DriveInfo[]>
  scanHealth: () => Promise<ScanCategoryResult[]>
  cleanHealth: (categoryIds: JunkCategoryId[]) => Promise<CleanResult[]>
  analyzeDisk: (rootPath: string) => Promise<DiskAnalysisResult>
  selectFolder: () => Promise<{ canceled: boolean; path?: string }>
  getLogTail: () => Promise<string[]>
  getRobotSettings: () => Promise<RobotSettings>
  setDesktopRobot: (visible: boolean) => Promise<RobotSettings>
  onRobotState: (
    callback: (state: RobotOverlayState) => void
  ) => () => void
  onHealthProgress: (
    callback: (update: HealthScanProgress) => void
  ) => () => void
  onCleanProgress: (callback: (update: CleanProgress) => void) => () => void
  onAnalyzeProgress: (
    callback: (update: AnalyzeProgress) => void
  ) => () => void
}
