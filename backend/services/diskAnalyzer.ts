// Disk Analyzer — READ-ONLY. Walks a drive/folder, categorizes every
// file by type, and reports ranked sizes plus the largest files.
// Nothing here deletes, moves, or writes anything.

import fs from 'node:fs'
import path from 'node:path'
import type {
  AnalyzeProgress,
  DiskAnalysisResult,
  DiskCategoryId,
  DiskCategoryStat,
  TopFile,
} from '../../src/types/ipc'

const MAX_FILES = 1_000_000
const TOP_FILES = 50

const EXTENSION_MAP: Record<string, DiskCategoryId> = {
  // Images
  jpg: 'images',
  jpeg: 'images',
  png: 'images',
  gif: 'images',
  webp: 'images',
  bmp: 'images',
  svg: 'images',
  heic: 'images',
  heif: 'images',
  tif: 'images',
  tiff: 'images',
  avif: 'images',
  ico: 'images',
  raw: 'images',
  // Video
  mp4: 'video',
  mkv: 'video',
  avi: 'video',
  mov: 'video',
  webm: 'video',
  wmv: 'video',
  flv: 'video',
  m4v: 'video',
  mpg: 'video',
  mpeg: 'video',
  // Documents
  pdf: 'documents',
  doc: 'documents',
  docx: 'documents',
  xls: 'documents',
  xlsx: 'documents',
  ppt: 'documents',
  pptx: 'documents',
  txt: 'documents',
  md: 'documents',
  rtf: 'documents',
  odt: 'documents',
  ods: 'documents',
  odp: 'documents',
  epub: 'documents',
  csv: 'documents',
  // Music
  mp3: 'music',
  flac: 'music',
  wav: 'music',
  aac: 'music',
  ogg: 'music',
  m4a: 'music',
  wma: 'music',
  opus: 'music',
  // Archives
  zip: 'archives',
  rar: 'archives',
  '7z': 'archives',
  tar: 'archives',
  gz: 'archives',
  bz2: 'archives',
  xz: 'archives',
  iso: 'archives',
  dmg: 'archives',
}

const CATEGORY_NAMES: Record<DiskCategoryId, string> = {
  images: 'Hình ảnh',
  video: 'Video',
  documents: 'Tài liệu',
  music: 'Nhạc',
  archives: 'File nén / ảnh đĩa',
  other: 'Khác',
}

/** Directory names never descended into (system-protected on Windows). */
const SKIP_DIRS_WIN = new Set([
  '$recycle.bin',
  'system volume information',
  '$winre',
  'recovery',
  'config.msi',
])

function categoryOf(fileName: string): DiskCategoryId {
  const ext = path.extname(fileName).slice(1).toLowerCase()
  return EXTENSION_MAP[ext] ?? 'other'
}

export async function analyzeDisk(
  root: string,
  onProgress?: (update: AnalyzeProgress) => void
): Promise<DiskAnalysisResult> {
  const startedAt = Date.now()
  const totals = new Map<DiskCategoryId, { sizeBytes: number; fileCount: number }>()
  const ids: DiskCategoryId[] = [
    'images',
    'video',
    'documents',
    'music',
    'archives',
    'other',
  ]
  for (const id of ids) totals.set(id, { sizeBytes: 0, fileCount: 0 })

  const topFiles: TopFile[] = []
  const considerTop = (filePath: string, sizeBytes: number) => {
    if (topFiles.length < TOP_FILES) {
      topFiles.push({ path: filePath, sizeBytes })
      topFiles.sort((a, b) => b.sizeBytes - a.sizeBytes)
      return
    }
    if (sizeBytes > topFiles[topFiles.length - 1].sizeBytes) {
      topFiles[topFiles.length - 1] = { path: filePath, sizeBytes }
      topFiles.sort((a, b) => b.sizeBytes - a.sizeBytes)
    }
  }

  let totalBytes = 0
  let fileCount = 0
  let dirCount = 0
  let skippedEntries = 0
  let truncated = false
  let sinceProgress = 0

  let rootStat: fs.Stats
  try {
    rootStat = await fs.promises.stat(root)
  } catch {
    throw new Error(`Không mở được thư mục: ${root}`)
  }
  if (!rootStat.isDirectory()) {
    throw new Error(`Đường dẫn không phải thư mục: ${root}`)
  }

  const stack: string[] = [root]
  while (stack.length > 0) {
    const dir = stack.pop()
    if (!dir) break
    let dirents: fs.Dirent[]
    try {
      dirents = await fs.promises.readdir(dir, { withFileTypes: true })
    } catch {
      skippedEntries++
      continue
    }
    dirCount++
    for (const dirent of dirents) {
      if (dirent.isSymbolicLink()) {
        skippedEntries++
        continue
      }
      const full = path.join(dir, dirent.name)
      if (dirent.isDirectory()) {
        if (
          process.platform === 'win32' &&
          SKIP_DIRS_WIN.has(dirent.name.toLowerCase())
        ) {
          skippedEntries++
          continue
        }
        stack.push(full)
      } else if (dirent.isFile()) {
        if (fileCount >= MAX_FILES) {
          truncated = true
          continue
        }
        let st: fs.Stats
        try {
          st = await fs.promises.stat(full)
        } catch {
          skippedEntries++
          continue
        }
        const cat = categoryOf(dirent.name)
        const bucket = totals.get(cat)
        if (bucket) {
          bucket.sizeBytes += st.size
          bucket.fileCount++
        }
        totalBytes += st.size
        fileCount++
        considerTop(full, st.size)
        sinceProgress++
        if (onProgress && sinceProgress >= 2000) {
          sinceProgress = 0
          onProgress({ filesScanned: fileCount, bytesSoFar: totalBytes, currentDir: dir })
        }
      }
    }
  }

  const categories: DiskCategoryStat[] = ids
    .map((id) => ({
      id,
      name: CATEGORY_NAMES[id],
      sizeBytes: totals.get(id)?.sizeBytes ?? 0,
      fileCount: totals.get(id)?.fileCount ?? 0,
    }))
    .sort((a, b) => b.sizeBytes - a.sizeBytes)

  return {
    root,
    totalBytes,
    fileCount,
    dirCount,
    skippedEntries,
    truncated,
    categories,
    topFiles,
    durationMs: Date.now() - startedAt,
  }
}
