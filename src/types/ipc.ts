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

/** Context-scan junk groups (v0.7): junk file types inside the folder
 *  the user is looking at. These ids never appear in the fixed
 *  Health Check set — the main process routes them to the context
 *  cleaner instead (see contextScan.ts). */
export type ContextCategoryId =
  | 'ctxTmp'
  | 'ctxLog'
  | 'ctxBak'
  | 'ctxThumbs'
  | 'ctxCache'

/** Any category id a scan result / clean result can carry. */
export type ScanResultId = JunkCategoryId | ContextCategoryId

export interface JunkCategoryInfo {
  /** A Health Check id, or a context-scan id (ctx*) for results that
   *  come from the context scan. */
  id: ScanResultId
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
  categoryId: ScanResultId
  phase: HealthPhase
  sizeBytes?: number
  fileCount?: number
  error?: string
}

export interface CleanResult {
  categoryId: ScanResultId
  freedBytes: number
  deletedFiles: number
  skippedFiles: number
  error?: string
}

export type CleanPhase = 'cleaning' | 'done'

export interface CleanProgress {
  categoryId: ScanResultId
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
export type RobotMode = 'idle' | 'working' | 'done' | 'emptying'

/** Dustbin capacity: the robot drives itself to the Recycle Bin to
 *  empty when the dustbin reaches this level (v0.5). Fixed for now. */
export const DUSTBIN_CAPACITY_BYTES = 500 * 1024 * 1024

/** Dustbin fill level, broadcast to the main window whenever it
 *  changes (after a clean, or after the robot empties itself). */
export interface DustbinLevel {
  levelBytes: number
  capacityBytes: number
  /** True while the robot is running its empty sequence. */
  emptying: boolean
}

export interface EmptyDustbinResult {
  ok: boolean
  /** 'busy' when the robot is working/emptying, or why it refused. */
  reason?: string
}

/** Frame state the engine sends to the desktop overlay window (and to
 *  the charging-dock window, which only reads `docked` + `mode`). */
export interface RobotOverlayState {
  /** Heading in radians (0 = facing right). */
  angle: number
  /** Brush spin phase in radians. */
  brush: number
  mode: RobotMode
  /** Job progress 0..1 (indeterminate jobs send a triangle wave). */
  progress: number
  /** True while the robot is parked on its charging dock. */
  docked: boolean
  /** Dustbin lid: 0 = closed, 1 = fully open (v0.5, only open while
   *  the robot is emptying into the Recycle Bin). */
  lidOpen: number
}

/** UI language (v0.6): 'en' is the default, 'vi' is Tiếng Việt. */
export type Language = 'en' | 'vi'

export interface RobotSettings {
  /** "Robot chạy khắp desktop" toggle — default ON. */
  desktopRobot: boolean
  /** Bytes of trash sitting in the robot's dustbin (v0.5) — grows
   *  with every clean, resets to 0 when the robot empties itself. */
  dustbinBytes: number
  /** UI language for the whole app (v0.6) — 'en' by default. */
  language: Language
}

/** The four buttons on the charging dock (v0.6; they sat on the
 *  robot's belly in v0.3–v0.5, which crowded the body). */
export type RobotAction =
  | 'settings'
  | 'quick-clean'
  | 'smart-clean'
  | 'manual-clean'

export interface RobotActionResult {
  ok: boolean
  /** Bytes freed by a quick clean (only for quick-clean). */
  freedBytes?: number
  /** 'busy' when a scan/clean is already running, else an error message. */
  reason?: string
}

/** Payload the main process sends to the Health Check page when the
 *  robot's Smart Clean suggests categories (v0.3). Nothing is deleted
 *  yet — the page just pre-ticks them for the user to confirm. */
export interface SmartSuggestPayload {
  results: ScanCategoryResult[]
  selectedIds: JunkCategoryId[]
}

/** Ask the main window to switch to a page (from the robot buttons). */
export interface NavigatePayload {
  page: string
}

/** --- Expert mode (v0.4): deep system files + registry ------------- */

export type ExpertFileCategoryId =
  | 'winUpdate'
  | 'memoryDumps'
  | 'errorReports'
  | 'prefetch'

export interface ExpertFileResult {
  id: ExpertFileCategoryId
  name: string
  description: string
  paths: string[]
  /** False when the paths do not exist on this machine (on Linux all
   *  four are Windows-only and report exists: false). */
  exists: boolean
  sizeBytes: number
  fileCount: number
  error?: string
}

export interface ExpertCleanResult {
  categoryId: ExpertFileCategoryId
  freedBytes: number
  deletedFiles: number
  skippedFiles: number
  error?: string
}

export type RegistryCategoryId =
  | 'sharedDlls'
  | 'uninstall'
  | 'fileExts'
  | 'emptyKeys'
  | 'com'
  | 'appPaths'

/** One registry problem found by the read-only scan. `kind` says what
 *  will be deleted: a whole subkey, or a single value inside a key.
 *  `valueName` is undefined for the key's (Default) value. */
export interface RegistryFinding {
  category: RegistryCategoryId
  /** Full path, e.g. HKEY_LOCAL_MACHINE\SOFTWARE\...\Uninstall\Foo */
  keyPath: string
  kind: 'key' | 'value'
  valueName?: string
  /** Why this is junk, e.g. the file the value points to. */
  reason: string
}

export interface RegistryScanResult {
  /** False on non-Windows — the registry does not exist there, so
   *  there is never anything to scan (no fake results). */
  supported: boolean
  items: RegistryFinding[]
  error?: string
}

export interface RegistryCleanItemResult {
  finding: RegistryFinding
  ok: boolean
  /** .reg backup file written before the deletion (mandatory). */
  backupFile?: string
  error?: string
}

export interface RegistryBackupInfo {
  /** File name inside the backups folder (never a path). */
  fileName: string
  /** What was backed up, from the backup index. */
  keyPath: string
  category: RegistryCategoryId
  createdAt: string
  sizeBytes: number
}


/** --- Context-aware scan (v0.7): "scan where I am looking" --------- */

/** Browsers the foreground detection knows by process name. Only
 *  chrome/edge have a cache category in the app. */
export type ContextBrowserId =
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'brave'
  | 'opera'
  | 'vivaldi'

/** What the user is looking at, as detected on Windows. */
export interface ForegroundContext {
  /** False on non-Windows — there is no foreground window to detect,
   *  so the UI must say so instead of inventing a context. */
  supported: boolean
  kind: 'folder' | 'browser' | 'unknown'
  /** Folder to scan when kind is 'folder' (Explorer folder, or the
   *  Desktop when the desktop is in front). */
  path?: string
  /** Browser key when kind is 'browser'. */
  browser?: ContextBrowserId
  /** Foreground process name when kind is 'unknown' (for the
   *  "fell back to the default scan" message). */
  processName?: string
  /** Platform string when supported is false (for the Windows-only
   *  message, e.g. 'linux'). */
  platform?: string
  /** True when the detected browser has no cache category in the app
   *  (e.g. Firefox) — the UI falls back to the default scan. */
  browserUnsupported?: boolean
  error?: string
}

/** The API the preload script exposes to the renderer as window.electronAPI. */
export interface RoboCleanerAPI {
  getAppInfo: () => Promise<AppInfo>
  getDrives: () => Promise<DriveInfo[]>
  scanHealth: () => Promise<ScanCategoryResult[]>
  cleanHealth: (categoryIds: ScanResultId[]) => Promise<CleanResult[]>
  analyzeDisk: (rootPath: string) => Promise<DiskAnalysisResult>
  selectFolder: () => Promise<{ canceled: boolean; path?: string }>
  getLogTail: () => Promise<string[]>
  getRobotSettings: () => Promise<RobotSettings>
  setDesktopRobot: (visible: boolean) => Promise<RobotSettings>
  /** Persist the UI language (v0.6): the main process saves it,
   *  rebuilds the menu/tray, and broadcasts it to every window. */
  setLanguage: (language: Language) => Promise<RobotSettings>
  /** Fired on every window when the language changes (v0.6). */
  onLanguageChange: (
    callback: (payload: { language: Language }) => void
  ) => () => void
  /** Hover activation for the dock buttons (v0.6): true while the
   *  pointer is over a button (dock window becomes clickable), false
   *  everywhere else (window is click-through again). */
  setDockInteractive: (interactive: boolean) => Promise<boolean>
  /** One of the four buttons on the charging dock (v0.6). */
  robotAction: (action: RobotAction) => Promise<RobotActionResult>
  /** A Smart Clean suggestion left over for the Health Check page
   *  (consumed once — returns null afterwards). */
  getPendingSuggestion: () => Promise<SmartSuggestPayload | null>
  onSmartSuggest: (
    callback: (payload: SmartSuggestPayload) => void
  ) => () => void
  onNavigateRequest: (
    callback: (payload: NavigatePayload) => void
  ) => () => void
  onLogAppend: (
    callback: (payload: { line: string }) => void
  ) => () => void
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
  /** --- Dustbin (v0.5): the robot empties itself at the Recycle Bin --- */
  getDustbinLevel: () => Promise<DustbinLevel>
  /** Manual empty: runs the same empty sequence as the auto trigger.
   *  Refused while the robot is busy or the dustbin is already empty. */
  emptyDustbin: () => Promise<EmptyDustbinResult>
  onDustbinLevel: (
    callback: (level: DustbinLevel) => void
  ) => () => void
  /** --- Context-aware scan (v0.7) --- */
  /** Detect what the user is looking at (Windows-only). The main
   *  process briefly minimizes its own window first, so the detected
   *  window is the one underneath — the one the user was looking at
   *  before opening the app. */
  detectContext: () => Promise<ForegroundContext>
  /** Scan one folder tree for junk file types only (the context the
   *  user is looking at). Platform-independent. */
  scanContextFolder: (folderPath: string) => Promise<ScanCategoryResult[]>
  /** Scan only one browser's cache categories. */
  scanContextBrowser: (
    browser: 'chrome' | 'edge'
  ) => Promise<ScanCategoryResult[]>
  /** --- Expert mode (v0.4) --- */
  scanExpertFiles: () => Promise<ExpertFileResult[]>
  cleanExpertFiles: (
    categoryIds: ExpertFileCategoryId[]
  ) => Promise<ExpertCleanResult[]>
  scanRegistry: () => Promise<RegistryScanResult>
  cleanRegistry: (
    findings: RegistryFinding[]
  ) => Promise<RegistryCleanItemResult[]>
  listRegistryBackups: () => Promise<RegistryBackupInfo[]>
  restoreRegistryBackup: (fileName: string) => Promise<{
    ok: boolean
    error?: string
  }>
}
