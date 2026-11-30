// Number/date formatting. The locale follows the UI language
// (v0.6): set by the LanguageProvider in src/lib/i18n.ts. The main
// process never sets it, so log lines keep the Vietnamese format.

import type { Language } from '@/types/ipc'

let locale: Language = 'en'

export function setNumberLocale(lang: Language): void {
  locale = lang
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  )
  const value = bytes / Math.pow(1024, i)
  const text =
    value >= 100 ? value.toFixed(0) : value >= 10 ? value.toFixed(1) : value.toFixed(2)
  return `${text} ${units[i]}`
}

export function formatCount(n: number): string {
  return n.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US')
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60)
    return locale === 'vi' ? `${s} giây` : s === 1 ? '1 sec' : `${s} sec`
  const m = Math.floor(s / 60)
  const rest = s % 60
  return locale === 'vi'
    ? `${m} phút ${rest} giây`
    : `${m} min ${rest} sec`
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US')
}
