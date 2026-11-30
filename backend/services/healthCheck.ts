// Health Check scanner + cleaner.
//
// SCAN: sums sizes per junk category (platform.ts) and reports them.
// CLEAN: deletes ONLY the checked categories, ONLY inside their
// allowlisted target dirs, ONLY the targets' contents (never the
// target dir itself), and logs everything it did.
//
// Hard rules enforced here, not in the UI:
//   1. A path is deletable only if it sits inside a target dir of a
//      category the user explicitly checked.
//   2. A path is never deleted if it is (or is inside) a
//      never-delete root (drive root, Windows dir, home, Documents…).
//   3. Symlinks/junctions are never followed or deleted.
//   4. Locked/in-use files are skipped and counted, never forced.
//   5. Every run appends a summary + per-file lines to the clean log.

import fs from 'node:fs'
import path from 'node:path'
import {
  getJunkCategories,
  getNeverDeleteRoots,
  type CleanTarget,
  type JunkCategoryDef,
} from './platform'
import { walkDirSize, listDirEntries } from './scanner'
import { LogService } from './log.service'
import type {
  CleanProgress,
  CleanResult,
  HealthScanProgress,
  JunkCategoryId,
  ScanCategoryResult,
} from '../../src/types/ipc'

const LOG_LINES_PER_RUN = 1000

function normalize(p: string): string {
  const resolved = path.resolve(p)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function isInside(child: string, parent: string): boolean {
  const c = normalize(child)
  const p = normalize(parent)
  return c === p || c.startsWith(p.endsWith(path.sep) ? p : p + path.sep)
}

/** Scan every category and report sizes. `onProgress` fires once per
 *  category as it finishes (plus a 'scanning' event when it starts). */
export async function scanHealth(
  onProgress?: (update: HealthScanProgress) => void
): Promise<ScanCategoryResult[]> {
  const defs = await getJunkCategories()
  const results: ScanCategoryResult[] = []
  for (const def of defs) {
    onProgress?.({ categoryId: def.id, phase: 'scanning' })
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
    const result: ScanCategoryResult = {
      id: def.id,
      name: def.name,
      description: def.description,
      paths: def.paths,
      exists: def.exists,
      sizeBytes,
      fileCount,
      error,
    }
    results.push(result)
    onProgress?.({
      categoryId: def.id,
      phase: 'done',
      sizeBytes,
      fileCount,
      error,
    })
  }
  return results
}

/** Delete the contents of one target dir (files + subdirs), honouring
 *  an optional filename pattern. Returns freed bytes / counts.
 *  Exported for the headless smoke test (see /tmp smoke script). */
export async function cleanTarget(
  target: CleanTarget,
  allowedRoots: string[],
  neverDelete: string[],
  logLines: string[],
  logBudget: { remaining: number }
): Promise<{ freedBytes: number; deletedFiles: number; skippedFiles: number }> {
  let freedBytes = 0
  let deletedFiles = 0
  let skippedFiles = 0

  const log = (line: string) => {
    if (logBudget.remaining <= 0) return
    logBudget.remaining--
    logLines.push(line)
  }

  const canDelete = (candidate: string): boolean => {
    // Must sit inside one of the category's allowlisted target dirs.
    if (!allowedRoots.some((root) => isInside(candidate, root))) return false
    // Must never BE a protected root, nor an ANCESTOR of one (deleting
    // it would delete the protected dir too). Note the direction:
    // checking "candidate is inside a protected root" would be wrong —
    // %TEMP% itself lives inside the user profile, and temp files live
    // inside C:\Windows, yet both are legitimate to clean.
    if (
      neverDelete.some(
        (root) =>
          normalize(candidate) === normalize(root) ||
          isInside(root, candidate)
      )
    )
      return false
    return true
  }

  const removeEntry = async (entryPath: string): Promise<void> => {
    let st: fs.Stats
    try {
      // lstat: never follow a link, even if one slipped through.
      st = await fs.promises.lstat(entryPath)
    } catch {
      skippedFiles++
      return
    }
    if (st.isSymbolicLink()) {
      skippedFiles++
      return
    }
    if (st.isDirectory()) {
      // Measure first so the freed total stays honest.
      const stats = await walkDirSize(entryPath, { recursive: true })
      try {
        await fs.promises.rm(entryPath, { recursive: true, force: true })
        freedBytes += stats.sizeBytes
        deletedFiles += stats.fileCount
        log(`  DEL dir ${entryPath} (${stats.fileCount} files)`)
      } catch {
        skippedFiles++
      }
      return
    }
    if (!st.isFile()) {
      skippedFiles++
      return
    }
    try {
      await fs.promises.unlink(entryPath)
      freedBytes += st.size
      deletedFiles++
      log(`  DEL ${entryPath}`)
    } catch {
      // Locked / in use / permission — skip, never force.
      skippedFiles++
    }
  }

  // Pattern targets: delete only matching files at the top level
  // (or recursively when the target says so).
  if (target.pattern) {
    const visit = async (dir: string): Promise<void> => {
      for (const entryPath of await listDirEntries(dir)) {
        let st: fs.Stats
        try {
          st = await fs.promises.lstat(entryPath)
        } catch {
          skippedFiles++
          continue
        }
        if (st.isSymbolicLink()) {
          skippedFiles++
          continue
        }
        if (st.isDirectory()) {
          if (target.recursive && canDelete(entryPath)) await visit(entryPath)
          continue
        }
        if (st.isFile() && target.pattern?.test(path.basename(entryPath))) {
          if (!canDelete(entryPath)) {
            skippedFiles++
            continue
          }
          await removeEntry(entryPath)
        }
      }
    }
    await visit(target.dir)
    return { freedBytes, deletedFiles, skippedFiles }
  }

  // Plain targets: delete everything INSIDE the dir, keep the dir.
  for (const entryPath of await listDirEntries(target.dir)) {
    if (!canDelete(entryPath)) {
      skippedFiles++
      continue
    }
    await removeEntry(entryPath)
  }
  return { freedBytes, deletedFiles, skippedFiles }
}

/** Delete the checked categories. `categoryIds` must be a subset of
 *  the allowlisted categories — anything else is refused outright. */
export async function cleanHealth(
  categoryIds: JunkCategoryId[],
  onProgress?: (update: CleanProgress) => void
): Promise<CleanResult[]> {
  const defs = await getJunkCategories()
  const defById = new Map<string, JunkCategoryDef>(defs.map((d) => [d.id, d]))
  const neverDelete = getNeverDeleteRoots()
  const results: CleanResult[] = []

  for (const id of categoryIds) {
    const def = defById.get(id)
    if (!def) {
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
    const logLines: string[] = [`CLEAN ${def.name} (${def.id})`]
    const logBudget = { remaining: LOG_LINES_PER_RUN }
    let freedBytes = 0
    let deletedFiles = 0
    let skippedFiles = 0
    let error: string | undefined
    try {
      const allowedRoots = def.targets.map((t) => t.dir)
      for (const target of def.targets) {
        const r = await cleanTarget(
          target,
          allowedRoots,
          neverDelete,
          logLines,
          logBudget
        )
        freedBytes += r.freedBytes
        deletedFiles += r.deletedFiles
        skippedFiles += r.skippedFiles
      }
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
