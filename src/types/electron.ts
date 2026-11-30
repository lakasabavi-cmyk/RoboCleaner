import type { RoboCleanerAPI } from './ipc'

declare global {
  interface Window {
    electronAPI: RoboCleanerAPI
  }
}

export {}
