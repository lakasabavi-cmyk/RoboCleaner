// Directory walker shared by the Health Check scanner and the Disk
// Analyzer. Iterative (no recursion depth risk), skips symlinks and
// junctions so it can never loop, tolerates permission errors, and
// stops at a file cap instead of running forever on huge drives.

import fs from 'node:fs'
import path from 'node:path'

export interface WalkStats {
  sizeBytes: number
  fileCount: number
  dirCount: number
  skippedEntries: number
  truncated: boolean
}

export interface WalkOptions {
  recursive: boolean
  /** Only count/delete files whose name matches. */
  pattern?: RegExp
  /** Subdirectory names to skip (matched against the bare name). */
  excludeDirs?: string[]
  /** Stop counting new files after this many (walk still finishes
   *  quickly instead of scanning a whole drive forever). */
  maxFiles?: number
  /** Called every ~2000 files so the UI can show progress. */
  onProgress?: (stats: WalkStats, currentDir: string) => void
}

const DEFAULT_MAX_FILES = 500_000

interface StackEntry {
  dir: string
  isRoot: boolean
}

/** Sum sizes under `root`. When `recursive` is false only the top
 *  level is read. Only the root's own entries are considered — the
 *  caller decides which roots are allowed. */
export async function walkDirSize(
  root: string,
  options: WalkOptions
): Promise<WalkStats> {
  const stats: WalkStats = {
    sizeBytes: 0,
    fileCount: 0,
    dirCount: 0,
    skippedEntries: 0,
    truncated: false,
  }
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES
  const exclude = new Set(options.excludeDirs ?? [])

  let rootStat: fs.Stats
  try {
    rootStat = await fs.promises.stat(root)
  } catch {
    stats.skippedEntries++
    return stats
  }
  if (!rootStat.isDirectory()) {
    // A lone file passed as root (should not happen for categories,
    // but handle it rather than crash).
    if (!options.pattern || options.pattern.test(path.basename(root))) {
      stats.sizeBytes = rootStat.size
      stats.fileCount = 1
    }
    return stats
  }

  const stack: StackEntry[] = [{ dir: root, isRoot: true }]
  let sinceProgress = 0

  while (stack.length > 0) {
    const entry = stack.pop()
    if (!entry) break
    let dirents: fs.Dirent[]
    try {
      dirents = await fs.promises.readdir(entry.dir, { withFileTypes: true })
    } catch {
      stats.skippedEntries++
      continue
    }
    stats.dirCount++
    for (const dirent of dirents) {
      // Never follow symlinks or junctions — they can point anywhere,
      // including back up the tree.
      if (dirent.isSymbolicLink()) {
        stats.skippedEntries++
        continue
      }
      const full = path.join(entry.dir, dirent.name)
      if (dirent.isDirectory()) {
        // Non-recursive targets only read the top level.
        if (!options.recursive) continue
        if (exclude.has(dirent.name)) {
          stats.skippedEntries++
          continue
        }
        stack.push({ dir: full, isRoot: false })
      } else if (dirent.isFile()) {
        if (options.pattern && !options.pattern.test(dirent.name)) continue
        if (stats.fileCount >= maxFiles) {
          stats.truncated = true
          continue
        }
        let st: fs.Stats
        try {
          st = await fs.promises.stat(full)
        } catch {
          stats.skippedEntries++
          continue
        }
        stats.sizeBytes += st.size
        stats.fileCount++
        sinceProgress++
        if (options.onProgress && sinceProgress >= 2000) {
          sinceProgress = 0
          options.onProgress({ ...stats }, entry.dir)
        }
      }
    }
  }
  return stats
}

/** List the entries directly inside `dir` (files and subdirectories),
 *  for the cleaner. Returns absolute paths. */
export async function listDirEntries(dir: string): Promise<string[]> {
  let dirents: fs.Dirent[]
  try {
    dirents = await fs.promises.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  return dirents
    .filter((d) => !d.isSymbolicLink())
    .map((d) => path.join(dir, d.name))
}
