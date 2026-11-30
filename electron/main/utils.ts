import { app } from 'electron'

// Packaged build = production. app.isPackaged is the canonical test.
export const isDev = !app.isPackaged
