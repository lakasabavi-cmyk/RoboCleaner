// Platform layer — every filesystem path the app is ever allowed to
// scan or clean lives here, behind one function. There are two maps:
// real Windows paths on win32, equivalent tmp/cache dirs on Linux so
// the features can actually be verified on the dev VM.
//
// SAFETY: cleaning only ever touches the contents of the targets
// declared here. The cleaner refuses any path that is not inside one
// of these targets, and never deletes a target directory itself.

import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { JunkCategoryId, JunkCategoryInfo } from '../../src/types/ipc'

const execFileAsync = promisify(execFile)

export interface CleanTarget {
  /** Directory whose CONTENTS may be deleted (the dir itself stays). */
  dir: string
  /** Walk subdirectories too. */
  recursive: boolean
  /** When set, only files whose name matches are deleted/scanned. */
  pattern?: RegExp
  /** Subdirectory names to skip while walking (e.g. browser caches
   *  that belong to their own category, so totals are not double-counted). */
  excludeDirs?: string[]
}

export interface JunkCategoryDef extends JunkCategoryInfo {
  targets: CleanTarget[]
}

const isWin = process.platform === 'win32'
const home = os.homedir()

function env(name: string): string | undefined {
  return process.env[name]
}

/** Current Windows user SID, needed to find this user's Recycle Bin
 *  folder ($Recycle.Bin\<SID>). Cached after the first lookup. */
let cachedSid: string | null | undefined
export async function getCurrentUserSid(): Promise<string | null> {
  if (cachedSid !== undefined) return cachedSid
  cachedSid = null
  if (!isWin) return null
  try {
    const { stdout } = await execFileAsync('whoami', ['/user', '/fo', 'csv', '/nh'])
    const match = stdout.match(/"?(S-1-5-[\d-]+)"?/)
    if (match) cachedSid = match[1]
  } catch {
    cachedSid = null
  }
  return cachedSid
}

function winTargets(): JunkCategoryDef[] {
  const systemRoot = env('SystemRoot') ?? 'C:\\Windows'
  const localAppData = env('LOCALAPPDATA') ?? path.join(home, 'AppData', 'Local')
  const temp = env('TEMP') ?? path.join(localAppData, 'Temp')
  const systemDrive = path.parse(systemRoot).root // e.g. "C:\"
  return [
    {
      id: 'winTemp',
      name: 'Bộ nhớ tạm Windows',
      description: 'Thư mục tạm của hệ thống (Windows\\Temp).',
      paths: [path.join(systemRoot, 'Temp')],
      exists: fs.existsSync(path.join(systemRoot, 'Temp')),
      targets: [
        { dir: path.join(systemRoot, 'Temp'), recursive: true },
      ],
    },
    {
      id: 'userTemp',
      name: 'Bộ nhớ tạm người dùng',
      description: 'Thư mục tạm của tài khoản đang đăng nhập (%TEMP%).',
      paths: [temp],
      exists: fs.existsSync(temp),
      targets: [{ dir: temp, recursive: true }],
    },
    {
      id: 'recycleBin',
      name: 'Thùng rác',
      description:
        'File đã xóa vẫn nằm trong Recycle Bin cho tới khi dọn. Chỉ dọn thùng rác của tài khoản hiện tại.',
      // Resolved lazily in getJunkCategories() — the SID is async.
      // Placeholder replaced below; see getJunkCategories.
      paths: [path.join(systemDrive, '$Recycle.Bin')],
      exists: fs.existsSync(path.join(systemDrive, '$Recycle.Bin')),
      targets: [],
    },
    {
      id: 'chromeCache',
      name: 'Cache Chrome',
      description: 'Bộ nhớ đệm của Google Chrome (Cache + Code Cache).',
      paths: [
        path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Cache'),
        path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Code Cache'),
      ],
      exists: fs.existsSync(
        path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Cache')
      ),
      targets: [
        {
          dir: path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Cache'),
          recursive: true,
        },
        {
          dir: path.join(localAppData, 'Google', 'Chrome', 'User Data', 'Default', 'Code Cache'),
          recursive: true,
        },
      ],
    },
    {
      id: 'edgeCache',
      name: 'Cache Edge',
      description: 'Bộ nhớ đệm của Microsoft Edge (Cache + Code Cache).',
      paths: [
        path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'),
        path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Code Cache'),
      ],
      exists: fs.existsSync(
        path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache')
      ),
      targets: [
        {
          dir: path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'),
          recursive: true,
        },
        {
          dir: path.join(localAppData, 'Microsoft', 'Edge', 'User Data', 'Default', 'Code Cache'),
          recursive: true,
        },
      ],
    },
    {
      id: 'thumbnails',
      name: 'Cache hình thu nhỏ',
      description:
        'File thumbcache_*.db và iconcache_*.db của Windows Explorer — Windows sẽ tạo lại khi cần.',
      paths: [path.join(localAppData, 'Microsoft', 'Windows', 'Explorer')],
      exists: fs.existsSync(
        path.join(localAppData, 'Microsoft', 'Windows', 'Explorer')
      ),
      targets: [
        {
          dir: path.join(localAppData, 'Microsoft', 'Windows', 'Explorer'),
          recursive: false,
          pattern: /^(thumbcache_.*\.db|iconcache_.*\.db)$/i,
        },
      ],
    },
    {
      id: 'logs',
      name: 'File nhật ký (log)',
      description: 'Log hệ thống trong Windows\\Logs và file *.log ở thư mục Windows.',
      paths: [path.join(systemRoot, 'Logs'), systemRoot],
      exists:
        fs.existsSync(path.join(systemRoot, 'Logs')) ||
        fs.existsSync(systemRoot),
      targets: [
        { dir: path.join(systemRoot, 'Logs'), recursive: true },
        { dir: systemRoot, recursive: false, pattern: /\.log$/i },
      ],
    },
  ]
}

function linuxTargets(): JunkCategoryDef[] {
  const cacheHome = env('XDG_CACHE_HOME') ?? path.join(home, '.cache')
  const trashFiles = path.join(home, '.local', 'share', 'Trash', 'files')
  const trashInfo = path.join(home, '.local', 'share', 'Trash', 'info')
  const chromeCache = path.join(cacheHome, 'google-chrome', 'Default', 'Cache')
  const chromeCacheAlt = path.join(home, '.config', 'google-chrome', 'Default', 'Cache')
  const edgeCache = path.join(cacheHome, 'microsoft-edge', 'Default', 'Cache')
  const thumbnails = path.join(cacheHome, 'thumbnails')
  return [
    {
      id: 'winTemp',
      name: 'Bộ nhớ tạm hệ thống',
      description: 'Thư mục tạm của hệ thống (/tmp) — tương đương Windows\\Temp trên Linux.',
      paths: ['/tmp'],
      exists: fs.existsSync('/tmp'),
      targets: [{ dir: '/tmp', recursive: true }],
    },
    {
      id: 'userTemp',
      name: 'Bộ nhớ tạm người dùng',
      description:
        'Cache của tài khoản (~/.cache), trừ cache trình duyệt và thumbnail đã có hạng mục riêng.',
      paths: [cacheHome],
      exists: fs.existsSync(cacheHome),
      targets: [
        {
          dir: cacheHome,
          recursive: true,
          excludeDirs: ['google-chrome', 'microsoft-edge', 'thumbnails'],
        },
      ],
    },
    {
      id: 'recycleBin',
      name: 'Thùng rác',
      description: 'File đã xóa trong ~/.local/share/Trash.',
      paths: [trashFiles],
      exists: fs.existsSync(trashFiles),
      targets: [
        { dir: trashFiles, recursive: true },
        { dir: trashInfo, recursive: true },
      ],
    },
    {
      id: 'chromeCache',
      name: 'Cache Chrome',
      description: 'Bộ nhớ đệm của Google Chrome.',
      paths: [chromeCache, chromeCacheAlt],
      exists: fs.existsSync(chromeCache) || fs.existsSync(chromeCacheAlt),
      targets: [
        { dir: chromeCache, recursive: true },
        { dir: chromeCacheAlt, recursive: true },
      ],
    },
    {
      id: 'edgeCache',
      name: 'Cache Edge',
      description: 'Bộ nhớ đệm của Microsoft Edge.',
      paths: [edgeCache],
      exists: fs.existsSync(edgeCache),
      targets: [{ dir: edgeCache, recursive: true }],
    },
    {
      id: 'thumbnails',
      name: 'Cache hình thu nhỏ',
      description: 'Thumbnail do hệ thống tạo (~/.cache/thumbnails) — sẽ tạo lại khi cần.',
      paths: [thumbnails],
      exists: fs.existsSync(thumbnails),
      targets: [{ dir: thumbnails, recursive: true }],
    },
    {
      id: 'logs',
      name: 'File nhật ký (log)',
      description: 'Log hệ thống trong /var/log (chỉ những file đọc được).',
      paths: ['/var/log'],
      exists: fs.existsSync('/var/log'),
      targets: [{ dir: '/var/log', recursive: true }],
    },
  ]
}

/** All junk categories for this platform, in display order. On Windows
 *  the Recycle Bin targets are resolved to the current user's SID
 *  folder (async); on Linux they are static. */
export async function getJunkCategories(): Promise<JunkCategoryDef[]> {
  const defs = isWin ? winTargets() : linuxTargets()
  if (isWin) {
    const sid = await getCurrentUserSid()
    const systemRoot = env('SystemRoot') ?? 'C:\\Windows'
    const systemDrive = path.parse(systemRoot).root
    const bin = defs.find((d) => d.id === 'recycleBin')
    if (bin) {
      if (sid) {
        const sidDir = path.join(systemDrive, '$Recycle.Bin', sid)
        bin.paths = [sidDir]
        bin.exists = fs.existsSync(sidDir)
        bin.targets = [{ dir: sidDir, recursive: true }]
      } else {
        // Cannot identify the user — never guess: disable the category.
        bin.paths = [path.join(systemDrive, '$Recycle.Bin')]
        bin.exists = false
        bin.targets = []
      }
    }
  }
  return defs
}

export function getCategoryDef(
  defs: JunkCategoryDef[],
  id: JunkCategoryId
): JunkCategoryDef | undefined {
  return defs.find((d) => d.id === id)
}

/** Paths that must NEVER be deleted, even if a bug pointed at them.
 *  The cleaner checks every candidate against this list first. */
export function getNeverDeleteRoots(): string[] {
  if (isWin) {
    const systemRoot = env('SystemRoot') ?? 'C:\\Windows'
    const systemDrive = path.parse(systemRoot).root
    return [
      systemDrive,
      systemRoot,
      home,
      path.join(home, 'Documents'),
      path.join(home, 'Desktop'),
      path.join(home, 'Pictures'),
      path.join(home, 'Videos'),
      path.join(home, 'Music'),
      path.join(home, 'Downloads'),
    ]
  }
  return ['/', home, path.join(home, 'Documents'), path.join(home, 'Downloads')]
}

export { isWin }
