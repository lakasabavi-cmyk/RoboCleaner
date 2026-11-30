// Expert mode (v0.4) — deep system files + Windows registry cleaning.
//
// FOR TECHNICIANS ONLY. Every deletion here is more dangerous than
// Health Check, so the rules are stricter:
//   1. Registry scan is READ-ONLY and lists every finding with its
//      full key path + reason; nothing is pre-ticked.
//   2. Before ANY registry key/value is deleted, its parent key is
//      exported with `reg export` to a timestamped .reg backup. If
//      the export fails, that item is skipped — never deleted.
//   3. Registry work runs ONLY on Windows. On Linux the scan reports
//      supported: false and the UI says so honestly — no fake results.
//   4. Deep-file cleaning reuses healthCheck's cleanTarget (same
//      allowlist-only guards, locked files skipped, never the target
//      dir itself), and every run is logged.
//   5. Nothing is deleted without the UI's per-item confirmation
//      dialog (the service only deletes what it is explicitly given).

import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { walkDirSize } from './scanner'
import { cleanTarget } from './healthCheck'
import { getNeverDeleteRoots, isWin, type CleanTarget } from './platform'
import { LogService } from './log.service'
import type {
  ExpertCleanResult,
  ExpertFileCategoryId,
  ExpertFileResult,
  RegistryBackupInfo,
  RegistryCategoryId,
  RegistryCleanItemResult,
  RegistryFinding,
  RegistryScanResult,
} from '../../src/types/ipc'

const execFileAsync = promisify(execFile)
const systemRoot = process.env.SystemRoot ?? 'C:\\Windows'
const programData = process.env.ProgramData ?? 'C:\\ProgramData'

const MAX_FINDINGS_PER_CATEGORY = 200
const REGISTRY_SCAN_TIMEOUT_MS = 120_000
const REG_TIMEOUT_MS = 30_000

// ------------------------------------------------------------------
// Deep system files
// ------------------------------------------------------------------

export interface ExpertFileDef {
  id: ExpertFileCategoryId
  name: string
  description: string
  paths: string[]
  exists: boolean
  targets: CleanTarget[]
}

export function getExpertFileCategories(): ExpertFileDef[] {
  if (!isWin) {
    // Windows-only categories. Show the real Windows paths so the UI
    // can explain why they are unavailable — do NOT invent Linux
    // equivalents.
    const defs: ExpertFileDef[] = [
      {
        id: 'winUpdate',
        name: 'Dọn dẹp Windows Update',
        description:
          'File tải về của Windows Update (SoftwareDistribution\\Download) — Windows sẽ tải lại khi cần.',
        paths: ['C:\\Windows\\SoftwareDistribution\\Download'],
        exists: false,
        targets: [],
      },
      {
        id: 'memoryDumps',
        name: 'File memory dump',
        description:
          'Bản ghi bộ nhớ khi máy bị màn hình xanh (Minidump + MEMORY.DMP).',
        paths: ['C:\\Windows\\Minidump', 'C:\\Windows\\MEMORY.DMP'],
        exists: false,
        targets: [],
      },
      {
        id: 'errorReports',
        name: 'Báo cáo lỗi Windows',
        description:
          'Báo cáo lỗi đã gửi/đang chờ gửi của Windows Error Reporting.',
        paths: [
          'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportArchive',
          'C:\\ProgramData\\Microsoft\\Windows\\WER\\ReportQueue',
        ],
        exists: false,
        targets: [],
      },
      {
        id: 'prefetch',
        name: 'Prefetch',
        description:
          'Dữ liệu tăng tốc mở ứng dụng (Windows\\Prefetch) — Windows sẽ tạo lại khi cần.',
        paths: ['C:\\Windows\\Prefetch'],
        exists: false,
        targets: [],
      },
    ]
    return defs
  }
  const downloadDir = path.join(systemRoot, 'SoftwareDistribution', 'Download')
  const minidumpDir = path.join(systemRoot, 'Minidump')
  const werBase = path.join(programData, 'Microsoft', 'Windows', 'WER')
  const prefetchDir = path.join(systemRoot, 'Prefetch')
  return [
    {
      id: 'winUpdate',
      name: 'Dọn dẹp Windows Update',
      description:
        'File tải về của Windows Update (SoftwareDistribution\\Download) — Windows sẽ tải lại khi cần.',
      paths: [downloadDir],
      exists: fs.existsSync(downloadDir),
      targets: [{ dir: downloadDir, recursive: true }],
    },
    {
      id: 'memoryDumps',
      name: 'File memory dump',
      description:
        'Bản ghi bộ nhớ khi máy bị màn hình xanh (Minidump + MEMORY.DMP).',
      paths: [minidumpDir, path.join(systemRoot, 'MEMORY.DMP')],
      exists:
        fs.existsSync(minidumpDir) ||
        fs.existsSync(path.join(systemRoot, 'MEMORY.DMP')),
      targets: [
        { dir: minidumpDir, recursive: true },
        {
          dir: systemRoot,
          recursive: false,
          pattern: /^MEMORY\.DMP$/i,
        },
      ],
    },
    {
      id: 'errorReports',
      name: 'Báo cáo lỗi Windows',
      description:
        'Báo cáo lỗi đã gửi/đang chờ gửi của Windows Error Reporting.',
      paths: [
        path.join(werBase, 'ReportArchive'),
        path.join(werBase, 'ReportQueue'),
      ],
      exists:
        fs.existsSync(path.join(werBase, 'ReportArchive')) ||
        fs.existsSync(path.join(werBase, 'ReportQueue')),
      targets: [
        { dir: path.join(werBase, 'ReportArchive'), recursive: true },
        { dir: path.join(werBase, 'ReportQueue'), recursive: true },
      ],
    },
    {
      id: 'prefetch',
      name: 'Prefetch',
      description:
        'Dữ liệu tăng tốc mở ứng dụng (Windows\\Prefetch) — Windows sẽ tạo lại khi cần.',
      paths: [prefetchDir],
      exists: fs.existsSync(prefetchDir),
      targets: [{ dir: prefetchDir, recursive: true }],
    },
  ]
}

export async function scanExpertFiles(): Promise<ExpertFileResult[]> {
  const defs = getExpertFileCategories()
  const results: ExpertFileResult[] = []
  for (const def of defs) {
    let sizeBytes = 0
    let fileCount = 0
    let error: string | undefined
    try {
      for (const target of def.targets) {
        const stats = await walkDirSize(target.dir, {
          recursive: target.recursive,
          pattern: target.pattern,
        })
        sizeBytes += stats.sizeBytes
        fileCount += stats.fileCount
      }
    } catch (err) {
      error = (err as Error).message
    }
    results.push({
      id: def.id,
      name: def.name,
      description: def.description,
      paths: def.paths,
      exists: def.exists,
      sizeBytes,
      fileCount,
      error,
    })
  }
  return results
}

export async function cleanExpertFiles(
  categoryIds: ExpertFileCategoryId[]
): Promise<ExpertCleanResult[]> {
  const defs = getExpertFileCategories()
  const defById = new Map<string, ExpertFileDef>(defs.map((d) => [d.id, d]))
  const neverDelete = getNeverDeleteRoots()
  const results: ExpertCleanResult[] = []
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
    if (def.targets.length === 0) {
      results.push({
        categoryId: id,
        freedBytes: 0,
        deletedFiles: 0,
        skippedFiles: 0,
        error: 'Hạng mục chỉ chạy trên Windows — không có gì để dọn trên máy này.',
      })
      continue
    }
    const logLines: string[] = [`EXPERT CLEAN ${def.name} (${def.id})`]
    const logBudget = { remaining: 1000 }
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
    LogService.log('expert', logLines.join('\n'))
    results.push({ categoryId: id, freedBytes, deletedFiles, skippedFiles, error })
  }
  return results
}

// ------------------------------------------------------------------
// Registry — Windows only
// ------------------------------------------------------------------

const REGISTRY_CATEGORIES: ReadonlySet<string> = new Set([
  'sharedDlls',
  'uninstall',
  'fileExts',
  'emptyKeys',
  'com',
  'appPaths',
])

function backupsDir(): string {
  const dir = path.join(app.getPath('userData'), 'backups')
  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch {
    // Best effort — the caller reports the failure.
  }
  return dir
}

function indexPath(): string {
  return path.join(backupsDir(), 'index.json')
}

interface BackupIndexEntry {
  fileName: string
  keyPath: string
  valueName?: string
  category: RegistryCategoryId
  createdAt: string
}

function readBackupIndex(): BackupIndexEntry[] {
  try {
    const raw = fs.readFileSync(indexPath(), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (e): e is BackupIndexEntry =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as BackupIndexEntry).fileName === 'string' &&
        typeof (e as BackupIndexEntry).keyPath === 'string'
    )
  } catch {
    return []
  }
}

function writeBackupIndex(entries: BackupIndexEntry[]): void {
  fs.writeFileSync(indexPath(), JSON.stringify(entries, null, 2), 'utf8')
}

// The scan script uses .NET Registry classes (no PSDrive needed).
// String.raw on purpose: the script is full of backslashes
// (HKEY_LOCAL_MACHINE\SOFTWARE\...) that a normal template literal
// would eat as escapes. The script contains no ${...} sequences.
const REGISTRY_SCAN_SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
$maxPerCat = 200
$items = New-Object System.Collections.Generic.List[object]
function Count-Cat([string]$cat) {
  $n = 0
  foreach ($i in $items) { if ($i.category -eq $cat) { $n++ } }
  return $n
}
function Add-Item([string]$cat, [string]$key, [string]$kind, [string]$valueName, [string]$reason) {
  if ((Count-Cat $cat) -ge $maxPerCat) { return }
  $items.Add([pscustomobject]@{ category=$cat; keyPath=$key; kind=$kind; valueName=$valueName; reason=$reason })
}
function Open-Key($parent, [string]$name) {
  try { return $parent.OpenSubKey($name) } catch { return $null }
}
function Get-FileFromString([string]$s) {
  if ([string]::IsNullOrWhiteSpace($s)) { return $null }
  $s = $s.Trim()
  if ($s -match '^"([^"]+)"') { return $Matches[1] }
  if ($s -match '^([A-Za-z]:\\\S+\.(exe|msi|bat|cmd|dll|ocx|sys|cpl|scr))(\s|$)') { return $Matches[1] }
  return $null
}
function Test-MissingFile([string]$s) {
  $p = Get-FileFromString $s
  if (-not $p) { return $null }
  $p = [Environment]::ExpandEnvironmentVariables($p)
  if ($p -match '%') { return $null }
  try { if (Test-Path -LiteralPath $p) { return $null } } catch { return $null }
  return $p
}
# 1. Shared DLLs trỏ tới file không tồn tại
try {
  $sd = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SOFTWARE\Microsoft\Windows\CurrentVersion\SharedDLLs')
  if ($sd) {
    foreach ($n in $sd.GetValueNames()) {
      $v = $sd.GetValue($n)
      if ($v -is [string]) {
        $m = Test-MissingFile $v
        if ($m) { Add-Item 'sharedDlls' 'HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\SharedDLLs' 'value' $n "File không tồn tại: $m" }
      }
    }
    $sd.Close()
  }
} catch {}
# 2. Mục gỡ cài đặt trỏ tới trình gỡ không tồn tại
foreach ($pair in @(@([Microsoft.Win32.Registry]::LocalMachine, 'HKEY_LOCAL_MACHINE'), @([Microsoft.Win32.Registry]::CurrentUser, 'HKEY_CURRENT_USER'))) {
  try {
    $un = $pair[0].OpenSubKey('SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall')
    if (-not $un) { continue }
    foreach ($sub in $un.GetSubKeyNames()) {
      $k = Open-Key $un $sub
      if (-not $k) { continue }
      $us = $k.GetValue('UninstallString')
      if (($us -is [string]) -and ($us -notmatch '(?i)^\s*msiexec(\.exe)?\b')) {
        $m = Test-MissingFile $us
        if ($m) { Add-Item 'uninstall' "$($pair[1])\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$sub" 'key' '' "Trình gỡ cài đặt trỏ tới file không tồn tại: $m" }
      }
      $k.Close()
    }
    $un.Close()
  } catch {}
}
# 3. Đuôi file trỏ tới ProgID không tồn tại
try {
  $cr = [Microsoft.Win32.Registry]::ClassesRoot
  foreach ($name in $cr.GetSubKeyNames()) {
    if (-not $name.StartsWith('.')) { continue }
    $k = Open-Key $cr $name
    if (-not $k) { continue }
    $prog = $k.GetValue('')
    if (($prog -is [string]) -and (-not [string]::IsNullOrWhiteSpace($prog))) {
      $exists = $false
      try { $exists = $null -ne $cr.OpenSubKey($prog) } catch {}
      if (-not $exists) { Add-Item 'fileExts' "HKEY_CLASSES_ROOT\$name" 'value' '' "Đuôi file trỏ tới ProgID không tồn tại: $prog" }
    }
    $k.Close()
  }
} catch {}
# 4. Khóa rỗng dưới HKCU\Software (không giá trị, không khóa con)
try {
  $soft = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software')
  if ($soft) {
    foreach ($a in $soft.GetSubKeyNames()) {
      $ka = Open-Key $soft $a
      if (-not $ka) { continue }
      foreach ($b in $ka.GetSubKeyNames()) {
        $kb = Open-Key $ka $b
        if (-not $kb) { continue }
        if (($kb.ValueCount -eq 0) -and ($kb.SubKeyCount -eq 0)) {
          Add-Item 'emptyKeys' "HKEY_CURRENT_USER\Software\$a\$b" 'key' '' 'Khóa rỗng: không có giá trị và không có khóa con'
        }
        $kb.Close()
      }
      $ka.Close()
    }
    $soft.Close()
  }
} catch {}
# 5. COM InprocServer32 trỏ tới DLL không tồn tại
try {
  $clsid = [Microsoft.Win32.Registry]::ClassesRoot.OpenSubKey('CLSID')
  if ($clsid) {
    foreach ($g in $clsid.GetSubKeyNames()) {
      $k = Open-Key $clsid "$g\InprocServer32"
      if (-not $k) { continue }
      $dll = $k.GetValue('')
      if ($dll -is [string]) {
        $m = Test-MissingFile $dll
        if ($m) { Add-Item 'com' "HKEY_CLASSES_ROOT\CLSID\$g\InprocServer32" 'value' '' "DLL COM không tồn tại: $m" }
      }
      $k.Close()
    }
    $clsid.Close()
  }
} catch {}
# 6. App Paths trỏ tới file không tồn tại
try {
  $ap = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey('SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths')
  if ($ap) {
    foreach ($exe in $ap.GetSubKeyNames()) {
      $k = Open-Key $ap $exe
      if (-not $k) { continue }
      $p = $k.GetValue('')
      if ($p -is [string]) {
        $m = Test-MissingFile $p
        if ($m) { Add-Item 'appPaths' "HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$exe" 'value' '' "Đường dẫn ứng dụng không tồn tại: $m" }
      }
      $k.Close()
    }
    $ap.Close()
  }
} catch {}
if ($items.Count -eq 0) { '[]' } else { $items | ConvertTo-Json -Compress -Depth 3 }
`

function validFinding(f: unknown): f is RegistryFinding {
  if (typeof f !== 'object' || f === null) return false
  const o = f as RegistryFinding
  if (!REGISTRY_CATEGORIES.has(o.category)) return false
  if (typeof o.keyPath !== 'string' || !/^HKEY_[A-Z_]+\\/i.test(o.keyPath)) {
    return false
  }
  if (o.kind !== 'key' && o.kind !== 'value') return false
  if (typeof o.reason !== 'string' || o.reason.length === 0) return false
  // Depth guard: never delete a shallow key (a whole-key delete needs
  // hive + at least 3 levels; a value delete needs hive + 1 level).
  const parts = o.keyPath.split('\\').filter(Boolean)
  if (o.kind === 'key' && parts.length < 4) return false
  if (o.kind === 'value' && parts.length < 2) return false
  return true
}

export async function scanRegistry(): Promise<RegistryScanResult> {
  if (!isWin) {
    // There is no Windows registry on this machine — report that
    // honestly instead of inventing findings.
    return { supported: false, items: [] }
  }
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        REGISTRY_SCAN_SCRIPT,
      ],
      {
        encoding: 'buffer',
        timeout: REGISTRY_SCAN_TIMEOUT_MS,
        maxBuffer: 10 * 1024 * 1024,
      }
    )
    const text = (stdout as Buffer).toString('utf8').replace(/^\uFEFF/, '').trim()
    if (!text) return { supported: true, items: [] }
    const parsed: unknown = JSON.parse(text)
    const list = Array.isArray(parsed) ? parsed : [parsed]
    const items = list.filter(validFinding).slice(0, 1200)
    return { supported: true, items }
  } catch (err) {
    return {
      supported: true,
      items: [],
      error: `Quét Registry lỗi: ${(err as Error).message}`,
    }
  }
}

function backupFileName(category: RegistryCategoryId, index: number): string {
  const now = new Date()
  const stamp = now
    .toISOString()
    .replace(/[-:T]/g, '')
    .slice(0, 14) // YYYYMMDDHHmmss
  return `${stamp}_${category}_${index}.reg`
}

async function runReg(args: string[]): Promise<void> {
  await execFileAsync('reg.exe', args, {
    encoding: 'buffer',
    timeout: REG_TIMEOUT_MS,
    maxBuffer: 1024 * 1024,
  })
}

/** Export a .reg backup of `keyPath`. Returns the backup file name.
 *  Throws when the export fails — the caller must then skip the item. */
async function backupRegistryKey(
  finding: RegistryFinding,
  index: number
): Promise<string> {
  const dir = backupsDir()
  const fileName = backupFileName(finding.category, index)
  const filePath = path.join(dir, fileName)
  // reg export works on keys, not single values: exporting the parent
  // key also backs up the value that is about to be deleted.
  await runReg(['export', finding.keyPath, filePath, '/y'])
  const entries = readBackupIndex()
  entries.unshift({
    fileName,
    keyPath: finding.keyPath,
    valueName: finding.valueName || undefined,
    category: finding.category,
    createdAt: new Date().toISOString(),
  })
  writeBackupIndex(entries)
  return fileName
}

async function deleteRegistryFinding(finding: RegistryFinding): Promise<void> {
  if (finding.kind === 'key') {
    await runReg(['delete', finding.keyPath, '/f'])
    return
  }
  // Value: empty valueName (or undefined) means the (Default) value.
  if (!finding.valueName) {
    await runReg(['delete', finding.keyPath, '/ve', '/f'])
  } else {
    await runReg(['delete', finding.keyPath, '/v', finding.valueName, '/f'])
  }
}

/** Delete the given findings. Each item is backed up first; a failed
 *  backup skips that item (it is never deleted). */
export async function cleanRegistry(
  findings: RegistryFinding[]
): Promise<RegistryCleanItemResult[]> {
  const results: RegistryCleanItemResult[] = []
  if (!isWin) {
    for (const finding of findings) {
      results.push({
        finding,
        ok: false,
        error: 'Dọn Registry chỉ chạy trên Windows.',
      })
    }
    return results
  }
  let index = 0
  for (const finding of findings) {
    index++
    if (!validFinding(finding)) {
      results.push({
        finding,
        ok: false,
        error: 'Mục không hợp lệ hoặc không nằm trong danh sách cho phép — đã từ chối.',
      })
      continue
    }
    let backupFile: string
    try {
      backupFile = await backupRegistryKey(finding, index)
    } catch (err) {
      const msg = `Sao lưu thất bại nên KHÔNG xóa: ${(err as Error).message}`
      LogService.log('expert', `REG SKIP ${finding.keyPath} — ${msg}`)
      results.push({ finding, ok: false, error: msg })
      continue
    }
    try {
      await deleteRegistryFinding(finding)
      LogService.log(
        'expert',
        `REG DEL ${finding.keyPath}${finding.valueName ? ` [${finding.valueName}]` : ' [(Default)]'} (backup ${backupFile})`
      )
      results.push({ finding, ok: true, backupFile })
    } catch (err) {
      const msg = `Xóa thất bại (đã có bản sao lưu ${backupFile}): ${(err as Error).message}`
      LogService.log('expert', `REG FAIL ${finding.keyPath} — ${msg}`)
      results.push({ finding, ok: false, backupFile, error: msg })
    }
  }
  return results
}

export async function listRegistryBackups(): Promise<RegistryBackupInfo[]> {
  const dir = backupsDir()
  const entries = readBackupIndex()
  const out: RegistryBackupInfo[] = []
  for (const e of entries) {
    if (!/^[A-Za-z0-9._-]+\.reg$/.test(e.fileName)) continue
    const full = path.join(dir, e.fileName)
    if (path.resolve(full) !== full || !full.startsWith(path.resolve(dir))) {
      continue
    }
    let sizeBytes = 0
    try {
      sizeBytes = fs.statSync(full).size
    } catch {
      continue // Backup file is gone — drop it from the list.
    }
    out.push({
      fileName: e.fileName,
      keyPath: e.keyPath,
      category: e.category,
      createdAt: e.createdAt,
      sizeBytes,
    })
  }
  return out
}

/** Restore one backup with `reg import`. The file name must be a bare
 *  .reg name inside the backups folder — no paths, no traversal. */
export async function restoreRegistryBackup(
  fileName: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isWin) {
    return { ok: false, error: 'Khôi phục Registry chỉ chạy trên Windows.' }
  }
  if (!/^[A-Za-z0-9._-]+\.reg$/.test(fileName)) {
    return { ok: false, error: 'Tên file sao lưu không hợp lệ.' }
  }
  const dir = backupsDir()
  const full = path.resolve(dir, fileName)
  if (!full.startsWith(path.resolve(dir) + path.sep)) {
    return { ok: false, error: 'Tên file sao lưu không hợp lệ.' }
  }
  if (!fs.existsSync(full)) {
    return { ok: false, error: 'Không tìm thấy file sao lưu.' }
  }
  try {
    await runReg(['import', full])
    LogService.log('expert', `REG RESTORE ${fileName}`)
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: `Khôi phục lỗi: ${(err as Error).message}`,
    }
  }
}
