// Expert mode (v0.4) — deep system files + Windows registry cleaning.
//
// FOR TECHNICIANS ONLY. The page opens behind a warning gate on EVERY
// entry (the component unmounts when you navigate away, so the gate
// comes back). Registry findings are listed one by one with their full
// key path + reason and NOTHING is pre-ticked; the main process exports
// a .reg backup of each key before deleting it, and a failed backup
// skips that item. Deep-file cleaning reuses the Health Check safety
// guards. On Linux the registry section honestly says it only runs on
// Windows — no fake scan results.

import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Database,
  FileWarning,
  History,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react'
import ConfirmDialog from '@/components/ConfirmDialog'
import LogPanel from '@/components/LogPanel'
import { formatBytes, formatCount } from '@/lib/format'
import type {
  ExpertCleanResult,
  ExpertFileCategoryId,
  ExpertFileResult,
  RegistryBackupInfo,
  RegistryCategoryId,
  RegistryCleanItemResult,
  RegistryFinding,
} from '@/types/ipc'

const REGISTRY_META: { id: RegistryCategoryId; name: string; hint: string }[] =
  [
    {
      id: 'sharedDlls',
      name: 'DLL dùng chung bị thiếu',
      hint: 'SharedDLLs trỏ tới file không còn tồn tại',
    },
    {
      id: 'uninstall',
      name: 'Mục gỡ cài đặt lỗi',
      hint: 'Uninstall trỏ tới trình gỡ không còn tồn tại',
    },
    {
      id: 'fileExts',
      name: 'Đuôi file không dùng nữa',
      hint: 'Đuôi file trỏ tới ProgID không tồn tại',
    },
    {
      id: 'emptyKeys',
      name: 'Khóa Registry rỗng',
      hint: 'Khóa không có giá trị và không có khóa con',
    },
    {
      id: 'com',
      name: 'ActiveX / COM lỗi',
      hint: 'InprocServer32 trỏ tới DLL không còn tồn tại',
    },
    {
      id: 'appPaths',
      name: 'Đường dẫn ứng dụng sai',
      hint: 'App Paths trỏ tới file không còn tồn tại',
    },
  ]

function findingKey(f: RegistryFinding): string {
  return `${f.category}|${f.keyPath}|${f.valueName ?? ''}`
}

function findingLabel(f: RegistryFinding): string {
  const value =
    f.kind === 'value'
      ? f.valueName
        ? ` [${f.valueName}]`
        : ' [(Mặc định)]'
      : ''
  return `${f.keyPath}${value}`
}

export default function Expert() {
  const api = window.electronAPI
  // Warning gate — false on every mount, so it shows on every entry.
  const [entered, setEntered] = useState(false)
  const [platform, setPlatform] = useState('')
  const isWin = platform === 'win32'

  const [logLines, setLogLines] = useState<string[]>([])
  const [statusText, setStatusText] = useState('')

  // Registry
  const [regItems, setRegItems] = useState<RegistryFinding[] | null>(null)
  const [regSelected, setRegSelected] = useState<Set<string>>(new Set())
  const [regBusy, setRegBusy] = useState(false)
  const [regError, setRegError] = useState('')
  const [regResults, setRegResults] = useState<RegistryCleanItemResult[] | null>(
    null
  )
  const [regConfirmOpen, setRegConfirmOpen] = useState(false)
  const [regCleanBusy, setRegCleanBusy] = useState(false)

  // Deep files
  const [fileResults, setFileResults] = useState<ExpertFileResult[] | null>(
    null
  )
  const [fileSelected, setFileSelected] = useState<
    Set<ExpertFileCategoryId>
  >(new Set())
  const [fileBusy, setFileBusy] = useState(false)
  const [fileConfirmOpen, setFileConfirmOpen] = useState(false)
  const [fileCleanBusy, setFileCleanBusy] = useState(false)
  const [fileSummary, setFileSummary] = useState<ExpertCleanResult[] | null>(
    null
  )

  // Backups
  const [backups, setBackups] = useState<RegistryBackupInfo[]>([])
  const [restoreTarget, setRestoreTarget] =
    useState<RegistryBackupInfo | null>(null)
  const [restoreBusy, setRestoreBusy] = useState(false)

  useEffect(() => {
    if (!api) return
    api.getAppInfo().then((info) => setPlatform(info.platform)).catch(() => undefined)
    api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
    refreshBackups()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refreshBackups = () => {
    if (!api) return
    api
      .listRegistryBackups()
      .then((list) => setBackups(list))
      .catch(() => undefined)
  }

  const refreshLog = () => {
    if (!api) return
    api.getLogTail().then((lines) => setLogLines(lines)).catch(() => undefined)
  }

  const busy = regBusy || fileBusy || regCleanBusy || fileCleanBusy

  const regGrouped = useMemo(() => {
    if (!regItems) return []
    return REGISTRY_META.map((meta) => ({
      meta,
      items: regItems.filter((f) => f.category === meta.id),
    })).filter((g) => g.items.length > 0)
  }, [regItems])

  const regSelectedFindings = useMemo(
    () =>
      (regItems ?? []).filter((f) => regSelected.has(findingKey(f))),
    [regItems, regSelected]
  )

  const fileTotal = useMemo(
    () => (fileResults ?? []).reduce((s, r) => s + r.sizeBytes, 0),
    [fileResults]
  )
  const fileSelectedTotal = useMemo(
    () =>
      (fileResults ?? [])
        .filter((r) => fileSelected.has(r.id))
        .reduce((s, r) => s + r.sizeBytes, 0),
    [fileResults, fileSelected]
  )

  const runRegistryScan = async () => {
    if (!api || busy) return
    setRegBusy(true)
    setRegError('')
    setRegResults(null)
    setRegItems(null)
    setRegSelected(new Set())
    try {
      const result = await api.scanRegistry()
      if (!result.supported) {
        setRegError('Quét Registry chỉ chạy trên Windows.')
        return
      }
      if (result.error) setRegError(result.error)
      setRegItems(result.items)
      setStatusText(
        result.items.length > 0
          ? `Quét Registry xong: tìm thấy ${result.items.length} mục. Không mục nào được tick sẵn — chọn từng mục rồi bấm “Xóa mục đã chọn”.`
          : 'Quét Registry xong: không tìm thấy mục lỗi nào.'
      )
    } catch (err) {
      setRegError(`Quét Registry lỗi: ${(err as Error).message}`)
    } finally {
      setRegBusy(false)
    }
  }

  const runRegistryClean = async () => {
    if (!api || regSelectedFindings.length === 0) return
    setRegCleanBusy(true)
    try {
      const done = await api.cleanRegistry(regSelectedFindings)
      setRegResults(done)
      const ok = done.filter((r) => r.ok).length
      const failed = done.length - ok
      setStatusText(
        `Xóa Registry xong: ${ok} mục đã xóa (đã sao lưu .reg trước), ${failed} mục lỗi/bỏ qua. Xem chi tiết bên dưới.`
      )
      setRegSelected(new Set())
      refreshBackups()
      refreshLog()
    } catch (err) {
      setRegError(`Xóa Registry lỗi: ${(err as Error).message}`)
    } finally {
      setRegCleanBusy(false)
      setRegConfirmOpen(false)
    }
  }

  const runFileScan = async () => {
    if (!api || busy) return
    setFileBusy(true)
    setFileSummary(null)
    setFileSelected(new Set())
    try {
      const found = await api.scanExpertFiles()
      setFileResults(found)
      setFileSelected(
        new Set(found.filter((r) => r.sizeBytes > 0).map((r) => r.id))
      )
      const total = found.reduce((s, r) => s + r.sizeBytes, 0)
      setStatusText(
        total > 0
          ? `Quét file hệ thống xong: tìm thấy ${formatBytes(total)}. Tick chọn rồi bấm “Dọn dẹp”.`
          : 'Quét file hệ thống xong: không tìm thấy file nào trong các hạng mục này.'
      )
    } catch (err) {
      setStatusText(`Quét file hệ thống lỗi: ${(err as Error).message}`)
    } finally {
      setFileBusy(false)
    }
  }

  const runFileClean = async () => {
    if (!api || fileSelected.size === 0) return
    setFileCleanBusy(true)
    try {
      const done = await api.cleanExpertFiles([...fileSelected])
      setFileSummary(done)
      const freed = done.reduce((s, r) => s + r.freedBytes, 0)
      const deleted = done.reduce((s, r) => s + r.deletedFiles, 0)
      const skipped = done.reduce((s, r) => s + r.skippedFiles, 0)
      setStatusText(
        `Dọn file hệ thống xong: giải phóng ${formatBytes(freed)} (${formatCount(deleted)} file đã xóa, ${formatCount(skipped)} file đang bị khóa nên bỏ qua).`
      )
      setFileSelected(new Set())
      refreshLog()
    } catch (err) {
      setStatusText(`Dọn file hệ thống lỗi: ${(err as Error).message}`)
    } finally {
      setFileCleanBusy(false)
      setFileConfirmOpen(false)
    }
  }

  const runRestore = async () => {
    if (!api || !restoreTarget) return
    setRestoreBusy(true)
    try {
      const result = await api.restoreRegistryBackup(restoreTarget.fileName)
      setStatusText(
        result.ok
          ? `Đã khôi phục bản sao lưu ${restoreTarget.fileName}. Khởi động lại ứng dụng liên quan nếu cần để nhận thay đổi.`
          : `Khôi phục lỗi: ${result.error ?? 'không rõ nguyên nhân'}`
      )
      refreshLog()
    } catch (err) {
      setStatusText(`Khôi phục lỗi: ${(err as Error).message}`)
    } finally {
      setRestoreBusy(false)
      setRestoreTarget(null)
    }
  }

  // ---- Warning gate (every entry) ----
  if (!entered) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-100">
            <Wrench size={22} className="text-amber-400" />
            Chuyên gia
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Dọn dẹp file hệ thống sâu và Registry của Windows.
          </p>
        </div>
        <div className="max-w-2xl rounded-xl border border-red-500/50 bg-red-500/10 px-5 py-5">
          <div className="flex items-start gap-3">
            <ShieldAlert size={24} className="mt-0.5 shrink-0 text-red-400" />
            <div>
              <h2 className="text-base font-bold text-red-200">
                Chỉ dành cho kỹ thuật viên hoặc người hiểu rõ kiến trúc máy tính
              </h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-red-100/90">
                <li>
                  Chế độ này dọn file hệ thống sâu và Registry của Windows.
                  Xóa nhầm có thể làm Windows lỗi, ứng dụng không mở được,
                  thậm chí máy không khởi động được.
                </li>
                <li>
                  Chỉ dùng khi bạn hiểu rõ mình đang xóa cái gì. Nếu không
                  chắc, hãy quay lại <strong>Kiểm tra sức khỏe</strong> — đủ
                  an toàn cho mọi người dùng.
                </li>
                <li>
                  Trước khi xóa bất kỳ khóa Registry nào, RoboCleaner sẽ tự
                  xuất bản sao lưu <code>.reg</code> — xóa nhầm vẫn khôi phục
                  được từ mục <strong>Sao lưu &amp; Khôi phục</strong> bên dưới.
                </li>
                <li>Mọi thao tác xóa đều ghi vào nhật ký.</li>
              </ul>
              <button
                type="button"
                onClick={() => setEntered(true)}
                className="mt-4 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500"
              >
                Tôi hiểu rủi ro, vào chế độ Chuyên gia
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-100">
          <Wrench size={22} className="text-amber-400" />
          Chuyên gia
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">
          Dọn dẹp file hệ thống sâu và Registry của Windows — chỉ dành cho
          kỹ thuật viên. Mọi mục xóa đều phải tick chọn từng cái và xác nhận
          lại; khóa Registry luôn được sao lưu .reg trước khi xóa.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
        <AlertTriangle size={18} className="mt-0.5 shrink-0" />
        <span>
          Bạn đang ở chế độ Chuyên gia. Xóa nhầm Registry có thể làm hỏng
          Windows — kiểm tra kỹ từng mục trước khi xóa, và nhớ mục{' '}
          <strong>Sao lưu &amp; Khôi phục</strong> ở cuối trang.
        </span>
      </div>

      {statusText && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/60 px-4 py-3 text-sm text-slate-200">
          {statusText}
        </div>
      )}

      {!api && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          Chưa kết nối được với Electron — hãy chạy app bằng{' '}
          <code>npm run dev</code> để dùng tính năng này.
        </div>
      )}

      {/* ---- Registry ---- */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
              <Database size={18} className="text-teal-300" />
              Dọn dẹp Registry
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Quét chỉ-đọc trước, liệt kê từng mục kèm đường dẫn khóa đầy đủ
              và lý do. Không mục nào được tick sẵn. Chỉ chạy trên Windows.
            </p>
          </div>
          <button
            type="button"
            onClick={runRegistryScan}
            disabled={busy || !api}
            className="flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={15} />
            {regBusy ? 'Đang quét…' : 'Quét Registry'}
          </button>
        </div>

        {!isWin && platform !== '' && (
          <div className="flex items-start gap-3 px-4 py-4 text-sm text-slate-300">
            <FileWarning size={18} className="mt-0.5 shrink-0 text-amber-400" />
            <span>
              Dọn dẹp Registry chỉ chạy trên Windows — máy này ({platform}) không
              có Registry Windows nên không có gì để quét. Các mục bên dưới
              (file hệ thống sâu) cũng vậy.
            </span>
          </div>
        )}

        {regError && (
          <div className="border-b border-slate-800 px-4 py-3 text-sm text-amber-300">
            {regError}
          </div>
        )}

        {regItems && (
          <>
            {regItems.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-4 text-sm text-teal-300">
                <ShieldCheck size={18} />
                Quét xong: không tìm thấy mục Registry lỗi nào.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
                  <div className="text-sm text-slate-300">
                    Tìm thấy{' '}
                    <span className="font-bold text-slate-100">
                      {regItems.length} mục
                    </span>
                    {' · '}Đã chọn{' '}
                    <span className="font-bold text-slate-100">
                      {regSelected.size} mục
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRegConfirmOpen(true)}
                    disabled={busy || regSelected.size === 0}
                    className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                    Xóa mục đã chọn ({regSelected.size})
                  </button>
                </div>
                <ul className="divide-y divide-slate-800">
                  {regGrouped.map(({ meta, items }) => (
                    <li key={meta.id}>
                      <div className="bg-slate-800/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                        {meta.name} — {items.length} mục · {meta.hint}
                      </div>
                      <ul className="divide-y divide-slate-800/70">
                        {items.map((f) => {
                          const key = findingKey(f)
                          const checked = regSelected.has(key)
                          return (
                            <li key={key} className="flex items-start gap-3 px-4 py-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={busy}
                                onChange={() =>
                                  setRegSelected((prev) => {
                                    const next = new Set(prev)
                                    if (next.has(key)) next.delete(key)
                                    else next.add(key)
                                    return next
                                  })
                                }
                                className="mt-0.5 h-4 w-4 shrink-0 accent-teal-500"
                                aria-label={`Chọn ${findingLabel(f)}`}
                              />
                              <div className="min-w-0">
                                <div className="break-all font-mono text-xs text-slate-200">
                                  {findingLabel(f)}
                                </div>
                                <div className="mt-0.5 text-xs text-slate-500">
                                  {f.reason}
                                </div>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        {regResults && (
          <div className="border-t border-slate-800 px-4 py-3">
            <div className="text-sm font-semibold text-slate-100">
              Kết quả xóa Registry:
            </div>
            <ul className="mt-2 space-y-1.5">
              {regResults.map((r, i) => (
                <li key={i} className="text-xs leading-relaxed">
                  {r.ok ? (
                    <span className="text-teal-300">
                      ✓ Đã xóa — {findingLabel(r.finding)} (sao lưu{' '}
                      {r.backupFile})
                    </span>
                  ) : (
                    <span className="text-red-300">
                      ✗ Bỏ qua/lỗi — {findingLabel(r.finding)}: {r.error}
                      {r.backupFile ? ` (sao lưu ${r.backupFile})` : ''}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* ---- Deep system files ---- */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
              <FileWarning size={18} className="text-teal-300" />
              File hệ thống sâu
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Chỉ xóa bên trong các thư mục cho phép, không bao giờ xóa thư
              mục gốc; file đang bị khóa sẽ được bỏ qua. Chỉ chạy trên Windows.
            </p>
          </div>
          <button
            type="button"
            onClick={runFileScan}
            disabled={busy || !api}
            className="flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={15} />
            {fileBusy ? 'Đang quét…' : 'Quét file hệ thống'}
          </button>
        </div>

        {fileResults && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
              <div className="text-sm text-slate-300">
                Tổng file tìm thấy:{' '}
                <span className="font-bold text-teal-300">
                  {formatBytes(fileTotal)}
                </span>
                {' · '}Đã chọn:{' '}
                <span className="font-bold text-slate-100">
                  {formatBytes(fileSelectedTotal)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFileConfirmOpen(true)}
                disabled={busy || fileSelected.size === 0}
                className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 size={14} />
                Dọn dẹp ({fileSelected.size})
              </button>
            </div>
            <ul className="divide-y divide-slate-800">
              {fileResults.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={fileSelected.has(r.id)}
                    disabled={busy || r.sizeBytes === 0}
                    onChange={() =>
                      setFileSelected((prev) => {
                        const next = new Set(prev)
                        if (next.has(r.id)) next.delete(r.id)
                        else next.add(r.id)
                        return next
                      })
                    }
                    className="h-4 w-4 shrink-0 accent-teal-500"
                    aria-label={`Chọn ${r.name}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-100">
                        {r.name}
                      </span>
                      {!r.exists && (
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
                          Không có trên máy này
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-slate-500">
                      {r.description} · {r.paths.join(' · ')}
                    </div>
                    {r.error && (
                      <div className="text-xs text-amber-400">
                        Lỗi quét: {r.error}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-bold text-slate-100">
                      {formatBytes(r.sizeBytes)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatCount(r.fileCount)} file
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {fileSummary && (
          <div className="border-t border-slate-800 px-4 py-3 text-sm text-teal-100">
            <span className="font-semibold">Đã dọn xong.</span> Giải phóng{' '}
            <span className="font-bold">
              {formatBytes(fileSummary.reduce((s, r) => s + r.freedBytes, 0))}
            </span>
            {' — '}
            {fileSummary
              .map(
                (r) =>
                  `${r.categoryId}: ${formatBytes(r.freedBytes)} (${formatCount(r.deletedFiles)} file)`
              )
              .join(' · ')}
            . Mọi thao tác đã ghi vào nhật ký bên dưới.
          </div>
        )}
      </section>

      {/* ---- Backups & restore ---- */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/60">
        <div className="border-b border-slate-800 px-4 py-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <History size={18} className="text-teal-300" />
            Sao lưu &amp; Khôi phục Registry
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Mỗi khóa Registry bị xóa đều được xuất bản sao lưu .reg trước
            (thư mục sao lưu của app). Xóa nhầm thì bấm Khôi phục để nhập
            lại khóa đó.
          </p>
        </div>
        {backups.length === 0 ? (
          <div className="px-4 py-4 text-sm text-slate-400">
            Chưa có bản sao lưu nào — bản sao lưu sẽ xuất hiện ở đây sau lần
            xóa Registry đầu tiên.
          </div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {backups.map((b) => (
              <li key={b.fileName} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="break-all font-mono text-xs text-slate-200">
                    {b.fileName}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-slate-500">
                    {b.keyPath} ·{' '}
                    {new Date(b.createdAt).toLocaleString('vi-VN')} ·{' '}
                    {formatBytes(b.sizeBytes)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRestoreTarget(b)}
                  disabled={busy || !isWin}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                >
                  <RotateCcw size={13} />
                  Khôi phục
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LogPanel lines={logLines} />

      <ConfirmDialog
        open={regConfirmOpen}
        title="Xác nhận xóa Registry"
        items={regSelectedFindings.map((f) => ({ name: findingLabel(f) }))}
        note="Trước khi xóa, RoboCleaner sẽ xuất bản sao lưu .reg của từng khóa vào thư mục sao lưu của app. Nếu xóa nhầm, khôi phục lại từ mục Sao lưu & Khôi phục bên dưới. Mục nào sao lưu thất bại sẽ KHÔNG bị xóa."
        confirmLabel="Xóa ngay"
        busy={regCleanBusy}
        onConfirm={runRegistryClean}
        onCancel={() => setRegConfirmOpen(false)}
      />

      <ConfirmDialog
        open={fileConfirmOpen}
        title="Xác nhận dọn file hệ thống"
        items={(fileResults ?? [])
          .filter((r) => fileSelected.has(r.id))
          .map((r) => ({ name: r.name, sizeBytes: r.sizeBytes }))}
        note="Robot sẽ chỉ xóa file bên trong các thư mục đã chọn ở trên, không bao giờ xóa thư mục gốc. File đang bị chương trình khác khóa sẽ được bỏ qua."
        confirmLabel="Dọn ngay"
        busy={fileCleanBusy}
        onConfirm={runFileClean}
        onCancel={() => setFileConfirmOpen(false)}
      />

      <ConfirmDialog
        open={restoreTarget !== null}
        title="Xác nhận khôi phục Registry"
        items={
          restoreTarget
            ? [{ name: `${restoreTarget.fileName} — ${restoreTarget.keyPath}` }]
            : []
        }
        note="RoboCleaner sẽ nhập lại file .reg này vào Registry, khôi phục khóa đã xóa. Các ứng dụng đang dùng khóa đó có thể cần khởi động lại."
        confirmLabel="Khôi phục"
        busy={restoreBusy}
        onConfirm={runRestore}
        onCancel={() => setRestoreTarget(null)}
      />
    </div>
  )
}
