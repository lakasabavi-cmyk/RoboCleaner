// Drive listing. On Windows, real volumes via PowerShell (with a
// drive-letter fallback if PowerShell fails). On Linux, the root
// filesystem plus the user's home folder.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { DriveInfo } from '../../src/types/ipc'

const execFileAsync = promisify(execFile)

interface PsVolume {
  DriveLetter?: string
  Size?: number
  SizeRemaining?: number
  FileSystemLabel?: string
}

async function windowsDrives(): Promise<DriveInfo[]> {
  try {
    const { stdout } = await execFileAsync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        'Get-Volume | Where-Object { $_.DriveLetter } | Select-Object DriveLetter, Size, SizeRemaining, FileSystemLabel | ConvertTo-Json',
      ],
      { timeout: 15000 }
    )
    const parsed = JSON.parse(stdout) as PsVolume | PsVolume[]
    const list = Array.isArray(parsed) ? parsed : [parsed]
    const drives = list
      .filter((v) => v.DriveLetter)
      .map((v) => {
        const letter = `${v.DriveLetter}:\\`
        return {
          path: letter,
          label: v.FileSystemLabel
            ? `${letter} (${v.FileSystemLabel})`
            : `Ổ đĩa ${letter}`,
          totalBytes: typeof v.Size === 'number' ? v.Size : undefined,
          freeBytes:
            typeof v.SizeRemaining === 'number' ? v.SizeRemaining : undefined,
        } as DriveInfo
      })
    if (drives.length > 0) return drives
  } catch {
    // Fall through to the letter scan.
  }
  const drives: DriveInfo[] = []
  for (let code = 67; code <= 90; code++) {
    const letter = `${String.fromCharCode(code)}:\\`
    try {
      if (fs.existsSync(letter)) {
        drives.push({ path: letter, label: `Ổ đĩa ${letter}` })
      }
    } catch {
      // Ignore inaccessible letters.
    }
  }
  return drives
}

export async function getDrives(): Promise<DriveInfo[]> {
  if (process.platform === 'win32') return windowsDrives()
  return [
    { path: '/', label: 'Hệ thống (/)' },
    { path: os.homedir(), label: `Thư mục Home (${os.homedir()})` },
    { path: path.join(os.homedir(), 'Downloads'), label: 'Downloads' },
  ]
}

/** Default analyze root: the largest local drive on Windows, home on Linux. */
export async function getDefaultAnalyzeRoot(): Promise<string> {
  const drives = await getDrives()
  if (process.platform === 'win32') {
    const withSize = drives.filter((d) => typeof d.totalBytes === 'number')
    if (withSize.length > 0) {
      withSize.sort((a, b) => (b.totalBytes ?? 0) - (a.totalBytes ?? 0))
      return withSize[0].path
    }
    return drives.find((d) => d.path.toUpperCase().startsWith('C:'))?.path ?? 'C:\\'
  }
  return os.homedir()
}
