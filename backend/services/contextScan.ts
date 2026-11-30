// Context-aware scan (v0.7) — "Quét chỗ tôi đang xem".
//
// Instead of always running the fixed Health Check set, this scans
// the junk in whatever the user is currently looking at:
//
//   - Desktop in the foreground            → the user's Desktop folder
//   - An Explorer folder window            → that folder (and its children;
//                                             C:\ scans the whole drive,
//                                             C:\Windows scans only C:\Windows)
//   - A browser in the foreground          → that browser's cache only
//   - Anything else                        → fall back to Health Check
//
// Detection is Windows-only (PowerShell: GetForegroundWindow +
// GetWindowThreadProcessId + Shell.Application COM for the Explorer
// folder path). On Linux detectForegroundContext() reports
// supported: false and the UI says so honestly — no fake results.
//
// The folder junk scan itself is platform-independent: one walk of
// the tree, grouping junk files by type (*.tmp / ~$*, *.log, *.bak,
// thumbs.db, *.cache). Deletion reuses healthCheck's cleanTarget, so
// the same hard rules apply: only those junk files, never the folder
// itself, never follow symlinks/junctions, locked files skipped.
//
// The scan walk skips exactly the directories cleanTarget cannot
// descend into (any directory that IS a never-delete root, plus the
// system dirs $Recycle.Bin / System Volume Information / Recovery),
// so what the scan counts is exactly what the clean can delete —
// the two totals never disagree.

import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { cleanTarget } from './healthCheck'
import { walkDirSize } from './scanner'
import { getJunkCategories, getNeverDeleteRoots, isWin } from './platform'
import { LogService } from './log.service'
import type {
  CleanProgress,
  CleanResult,
  ContextBrowserId,
  ContextCategoryId,
  ForegroundContext,
  ScanCategoryResult,
} from '../../src/types/ipc'

const execFileAsync = promisify(execFile)
const DETECT_TIMEOUT_MS = 15_000
const CONTEXT_MAX_FILES = 500_000

// ------------------------------------------------------------------
// Foreground detection (Windows-only)
// ------------------------------------------------------------------

/** Browsers the app knows by process name. Only chrome/edge have a
 *  cache category in the app — the rest are reported honestly as
 *  "no cache category yet" so the UI can fall back. */
const BROWSER_PROCESS_NAMES: Record<string, ContextBrowserId> = {
  chrome: 'chrome',
  msedge: 'edge',
  firefox: 'firefox',
  brave: 'brave',
  opera: 'opera',
  vivaldi: 'vivaldi',
}

/** Browsers with a cache category in Health Check. */
export const CONTEXT_SUPPORTED_BROWSERS: ContextBrowserId[] = [
  'chrome',
  'edge',
]

const FOREGROUND_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class FG {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
}
'@
$hwnd = [FG]::GetForegroundWindow()
$pid = 0
[void][FG]::GetWindowThreadProcessId($hwnd, [ref]$pid)
$proc = Get-Process -Id $pid -ErrorAction SilentlyContinue
$sb = New-Object System.Text.StringBuilder 256
[void][FG]::GetClassName($hwnd, $sb, 256)
$folder = $null
if ($proc -and $proc.ProcessName -eq 'explorer') {
  $shell = New-Object -ComObject Shell.Application
  foreach ($w in $shell.Windows()) {
    try {
      if ($w.HWND -eq $hwnd.ToInt64()) {
        $folder = $w.Document.Folder.Self.Path
        break
      }
    } catch {}
  }
}
@{ processName = $proc.ProcessName; exePath = $proc.Path; windowClass = $sb.ToString(); folderPath = $folder } | ConvertTo-Json -Compress
`

interface ForegroundRaw {
  processName?: unknown
  exePath?: unknown
  windowClass?: unknown
  folderPath?: unknown
}

export async function detectForegroundContext(): Promise<ForegroundContext> {
  if (!isWin) {
    // No Windows foreground window on this machine — say so, never
    // invent a context.
    return { supported: false, kind: 'unknown', platform: process.platform }
  }
  let raw: ForegroundRaw
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        FOREGROUND_SCRIPT,
      ],
      {
        encoding: 'buffer',
        timeout: DETECT_TIMEOUT_MS,
        maxBuffer: 1 * 1024 * 1024,
      }
    )
    const text = (stdout as Buffer).toString('utf8').replace(/^\uFEFF/, '').trim()
    if (!text) {
      return { supported: true, kind: 'unknown', error: 'PowerShell trả về rỗng.' }
    }
    raw = JSON.parse(text) as ForegroundRaw
  } catch (err) {
    return {
      supported: true,
      kind: 'unknown',
      error: `Không chạy được PowerShell: ${(err as Error).message}`,
    }
  }

  const processName =
    typeof raw.processName === 'string' ? raw.processName.toLowerCase() : ''
  const windowClass =
    typeof raw.windowClass === 'string' ? raw.windowClass : ''
  const folderPath =
    typeof raw.folderPath === 'string' && raw.folderPath.length > 0
      ? raw.folderPath
      : undefined

  // The app itself (or its Electron host) can never be a context —
  // the main window is minimized before detection, but if it is
  // somehow still in front, fall back instead of scanning itself.
  if (processName === 'robocleaner' || processName === 'electron') {
    return { supported: true, kind: 'unknown', processName }
  }

  const browser = BROWSER_PROCESS_NAMES[processName]
  if (browser) {
    return {
      supported: true,
      kind: 'browser',
      browser,
      browserUnsupported: !CONTEXT_SUPPORTED_BROWSERS.includes(browser),
      processName,
    }
  }

  if (processName === 'explorer') {
    if (folderPath) {
      return { supported: true, kind: 'folder', path: folderPath, processName }
    }
    // No Shell window matched this HWND. Progman/WorkerW is the
    // desktop itself; CabinetWClass is an Explorer folder window
    // whose path COM could not read — do not guess it is the desktop.
    if (windowClass === 'Progman' || windowClass === 'WorkerW') {
      return {
        supported: true,
        kind: 'folder',
        path: path.join(os.homedir(), 'Desktop'),
        processName,
      }
    }
    return { supported: true, kind: 'unknown', processName }
  }

  return { supported: true, kind: 'unknown', processName }
}

// ------------------------------------------------------------------
// Folder junk scan (platform-independent)
// ------------------------------------------------------------------

export interface ContextCategoryDef {
  id: ContextCategoryId
  /** English fallback name — the renderer shows its own translated
   *  label from the i18n dictionary instead. */
  name: string
  description: string
  pattern: RegExp
}

export const CONTEXT_CATEGORIES: ContextCategoryDef[] = [
  {
    id: 'ctxTmp',
    name: 'Temp files in this folder',
    description: '*.tmp and ~$* files',
    pattern: /(^~\$.*|\.tmp$)/i,
  },
  {
    id: 'ctxLog',
    name: 'Log files in this folder',
    description: '*.log files',
    pattern: /\.log$/i,
  },
  {
    id: 'ctxBak',
    name: 'Backup files in this folder',
    description: '*.bak files',
    pattern: /\.bak$/i,
  },
  {
    id: 'ctxThumbs',
    name: 'Thumbnail database in this folder',
    description: 'thumbs.db',
    pattern: /^thumbs\.db$/i,
  },
  {
    id: 'ctxCache',
    name: 'Cache files in this folder',
    description: '*.cache files',
    pattern: /\.cache$/i,
  },
]

/** Directory names never walked, even inside a drive root — they hold
 *  system trash, not the user's junk. */
const SKIP_DIR_NAMES = new Set([
  '$recycle.bin',
  'system volume information',
  'recovery',
])

function normalize(p: string): string {
  const resolved = path.resolve(p)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

/** One walk of `root`, counting junk per category. Skips symlinks,
 *  the system dirs above, and any directory that IS a never-delete
 *  root — exactly the directories cleanTarget refuses to descend
 *  into, so scan totals and clean totals always agree. */
export async function scanContextFolder(
  root: string
): Promise<ScanCategoryResult[]> {
  const neverDelete = getNeverDeleteRoots().map(normalize)
  const stats = new Map<ContextCategoryId, { sizeBytes: number; fileCount: number }>(
    CONTEXT_CATEGORIES.map((c) => [c.id, { sizeBytes: 0, fileCount: 0 }])
  )
  let totalFiles = 0
  let truncated = false
  let rootOk = false

  try {
    const st = await fs.promises.stat(root)
    rootOk = st.isDirectory()
  } catch {
    rootOk = false
  }

  if (rootOk) {
    const stack: string[] = [root]
    while (stack.length > 0) {
      const dir = stack.pop()
      if (!dir) break
      let dirents: fs.Dirent[]
      try {
        dirents = await fs.promises.readdir(dir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const dirent of dirents) {
        if (dirent.isSymbolicLink()) continue
        const full = path.join(dir, dirent.name)
        if (dirent.isDirectory()) {
          if (SKIP_DIR_NAMES.has(dirent.name.toLowerCase())) continue
          // Never descend into a protected root (Desktop, C:\Windows…)
          // — cleanTarget refuses those too.
          if (neverDelete.includes(normalize(full))) continue
          stack.push(full)
        } else if (dirent.isFile()) {
          if (totalFiles >= CONTEXT_MAX_FILES) {
            truncated = true
            continue
          }
          const name = dirent.name
          for (const cat of CONTEXT_CATEGORIES) {
            if (!cat.pattern.test(name)) continue
            let st: fs.Stats
            try {
              st = await fs.promises.stat(full)
            } catch {
              break
            }
            const s = stats.get(cat.id)
            if (s) {
              s.sizeBytes += st.size
              s.fileCount++
            }
            totalFiles++
            break
          }
        }
      }
    }
  }

  const truncatedNote =
    'Đã dừng ở giới hạn 500.000 file — kết quả có thể chưa đủ.'
  return CONTEXT_CATEGORIES.map((cat) => {
    const s = stats.get(cat.id) ?? { sizeBytes: 0, fileCount: 0 }
    return {
      id: cat.id,
      name: cat.name,
      description: cat.description,
      paths: [root],
      exists: rootOk,
      sizeBytes: s.sizeBytes,
      fileCount: s.fileCount,
      error: !rootOk
        ? 'Thư mục không tồn tại hoặc không đọc được.'
        : truncated
          ? truncatedNote
          : undefined,
    }
  })
}

// ------------------------------------------------------------------
// Browser cache scan — only that browser's Health Check categories
// ------------------------------------------------------------------

export async function scanContextBrowser(
  browser: 'chrome' | 'edge'
): Promise<ScanCategoryResult[]> {
  const defs = await getJunkCategories()
  const wanted = browser === 'chrome' ? 'chromeCache' : 'edgeCache'
  const def = defs.find((d) => d.id === wanted)
  if (!def) return []
  // Reuse the Health Check walk (walkDirSize) so the numbers match
  // the fixed scan exactly.
  let sizeBytes = 0
  let fileCount = 0
  let error: string | undefined
  try {
    for (const target of def.targets) {
      const stats = await walkDirSize(target.dir, {
        recursive: target.recursive,
        pattern: target.pattern,
        excludeDirs: target.excludeDirs,
      })
      sizeBytes += stats.sizeBytes
      fileCount += stats.fileCount
    }
  } catch (err) {
    error = (err as Error).message
  }
  return [
    {
      id: def.id,
      name: def.name,
      description: def.description,
      paths: def.paths,
      exists: def.exists,
      sizeBytes,
      fileCount,
      error,
    },
  ]
}

// ------------------------------------------------------------------
// Context clean — reuses cleanTarget, same guards as Health Check
// ------------------------------------------------------------------

const LOG_LINES_PER_RUN = 1000

export async function cleanContextFolder(
  root: string,
  categoryIds: ContextCategoryId[],
  onProgress?: (update: CleanProgress) => void
): Promise<CleanResult[]> {
  const neverDelete = getNeverDeleteRoots()
  const results: CleanResult[] = []

  for (const id of categoryIds) {
    const cat = CONTEXT_CATEGORIES.find((c) => c.id === id)
    if (!cat) {
      results.push({
        categoryId: id,
        freedBytes: 0,
        deletedFiles: 0,
        skippedFiles: 0,
        error: 'Hạng mục không nằm trong danh sách cho phép — đã từ chối.',
      })
      continue
    }
    onProgress?.({ categoryId: id, phase: 'cleaning' })
    const logLines: string[] = [`CLEAN ${cat.name} (${cat.id}) trong ${root}`]
    const logBudget = { remaining: LOG_LINES_PER_RUN }
    let freedBytes = 0
    let deletedFiles = 0
    let skippedFiles = 0
    let error: string | undefined
    try {
      const r = await cleanTarget(
        { dir: root, recursive: true, pattern: cat.pattern },
        [root],
        neverDelete,
        logLines,
        logBudget
      )
      freedBytes = r.freedBytes
      deletedFiles = r.deletedFiles
      skippedFiles = r.skippedFiles
    } catch (err) {
      error = (err as Error).message
    }
    logLines.push(
      `  => freed ${freedBytes} bytes, ${deletedFiles} files deleted, ${skippedFiles} skipped`
    )
    LogService.log('clean', logLines.join('\n'))
    const result: CleanResult = {
      categoryId: id,
      freedBytes,
      deletedFiles,
      skippedFiles,
      error,
    }
    results.push(result)
    onProgress?.({
      categoryId: id,
      phase: 'done',
      freedBytes,
      deletedFiles,
      skippedFiles,
      error,
    })
  }
  return results
}
