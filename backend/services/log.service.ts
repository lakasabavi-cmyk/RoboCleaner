// Append-only log for everything RoboCleaner does, especially
// deletions. Lives in the app's userData folder so it survives
// reinstalls of the app itself. The UI reads the tail of this file.

import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

function logFilePath(): string {
  const dir = path.join(app.getPath('userData'), 'logs')
  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch {
    // If the folder cannot be created, logging is best-effort only.
  }
  return path.join(dir, 'robocleaner.log')
}

export class LogService {
  static log(scope: string, message: string): void {
    const line = `[${new Date().toISOString()}] [${scope}] ${message}`
    try {
      fs.appendFileSync(logFilePath(), `${line}\n`)
    } catch {
      // Logging must never break the action it records.
      console.log(line)
    }
  }

  static getTail(lines = 100): string[] {
    try {
      const content = fs.readFileSync(logFilePath(), 'utf8')
      const all = content.split('\n').filter(Boolean)
      return all.slice(-lines)
    } catch {
      return []
    }
  }
}
