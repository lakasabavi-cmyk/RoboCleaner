// Lightweight i18n (v0.6) — English / Tiếng Việt, default English.
//
// A flat key → string dictionary per language, a React context that
// re-renders the app when the language changes, and a provider that
// loads the persisted language from settings and follows the
// 'app:language' broadcast (so the dock/bin/overlay windows switch
// too when the user picks a language in the main window).
//
// Placeholders are {name} and are replaced by translate().
// Log lines (the activity log + the log file) are NOT translated:
// they are append-only diagnostic records, written in Vietnamese by
// the main process and the backend services.

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Language } from '@/types/ipc'
import { setNumberLocale } from './format'

export type { Language }

type Dict = Record<string, string>

const en: Dict = {
  // ---- App shell ----
  'common.select': 'Select',
  'app.tagline': 'Windows junk-cleaning robot',
  'app.loading': 'loading…',
  'app.version': 'Version {version} · {platform}',
  'app.safetyNote':
    'Only deletes junk in the allowed categories — never touches your documents.',
  'app.noApiBefore':
    'Could not connect to Electron — run the app with ',
  'app.noApiAfter': ' to use this feature.',

  // ---- Sidebar nav ----
  'nav.health': 'Health Check',
  'nav.analyzer': 'Disk Analyzer',
  'nav.duplicates': 'Duplicate Finder',
  'nav.startup': 'Startup Apps',
  'nav.smart': 'Smart Cleaning',
  'nav.optimizer': 'Performance Optimizer',
  'nav.expert': 'Expert',
  'nav.settings': 'Settings',
  'nav.comingSoon': 'Coming soon',
  'nav.careful': 'Careful',
  'nav.comingSoonTitle': '{label} — coming in a future update',

  // ---- Sidebar robot toggle ----
  'sidebar.robotToggle': 'Desktop robot',
  'sidebar.robotHint':
    'On: the robot roams the whole screen, even outside the app window. Off: it only runs inside the map.',

  // ---- Settings page ----
  'settings.title': 'Settings',
  'settings.desc':
    'Language and the desktop robot. Changes apply immediately and are saved for next time.',
  'settings.languageTitle': 'Language',
  'settings.languageDesc':
    'The whole app interface switches immediately — menus, pages, and the robot’s buttons on the dock.',
  'settings.languageNote': 'Default is English.',
  'settings.robotTitle': 'Desktop robot',

  // ---- Health Check ----
  'health.title': 'Health Check',
  'health.desc':
    'Quickly scan the whole system for leftover files and things that slow the machine down — with a single click. The robot walks through each room on the map; a room turns clean once it is done.',
  'health.scan': 'Scan now',
  'health.scanning': 'Scanning…',
  'health.statusIdle':
    'The robot is waiting at its dock — press “Scan now” to start.',
  'health.statusScanning': 'The robot is sweeping each area…',
  'health.statusScanningCat': 'Scanning: {id}…',
  'health.statusScanDone':
    'Scan complete: found {total} of junk in {withJunk}/{count} categories. Tick to select, then press “Clean”.',
  'health.statusScanClean':
    'Scan complete: the machine is already clean, no junk found in these categories.',
  'health.statusScanError': 'Scan failed: {error}',
  'health.statusCleaning': 'The robot is cleaning the selected areas…',
  'health.statusCleanDone':
    'Cleaned: freed {freed} ({deleted} files deleted, {skipped} locked files skipped).',
  'health.statusCleanError': 'Clean failed: {error}',
  'health.suggestTitle': 'Robot suggestion (Smart Clean):',
  'health.suggestStatus':
    'The robot suggests cleaning the safe categories below — check them, then press “Clean”.',
  'health.suggestBody':
    'safe categories are already ticked{list}. The Recycle Bin and browser caches are not in the suggestion; tick them too if you like. Nothing deleted yet — check and press “Clean”.',
  'health.suggestNone': ' — no junk found in the safe categories.',
  'health.suggestHide': 'Hide suggestion',
  'health.totalFound': 'Total junk found:',
  'health.selected': 'Selected:',
  'health.selectAll': 'Select / deselect all',
  'health.cleanBtn': 'Clean ({count})',
  'health.cleanedBadge': 'Cleaned',
  'health.notOnMachine': 'Not on this machine',
  'health.scanErrorLabel': 'Scan error: {error}',
  'health.cleanDoneTitle': 'Cleaned.',
  'health.freedSummary':
    'Freed {freed} — {parts}. All actions are logged below.',
  'health.roomNotScanned': 'Not scanned yet',
  'health.roomCleaned': 'Cleaned',
  'health.roomEmpty': 'Empty — no junk',
  'health.roomMissing': 'Not found on this machine',
  'health.confirmTitle': 'Confirm clean-up',
  'health.confirmNote':
    'The robot will only delete files inside the categories selected above. Your documents, photos, videos and system files are not in this list and will not be touched. Files locked by another program will be skipped.',
  'health.confirmLabel': 'Clean now',
  'health.cat.winTemp': 'Windows Temp',
  'health.cat.userTemp': 'User Temp',
  'health.cat.recycleBin': 'Recycle Bin',
  'health.cat.chromeCache': 'Chrome Cache',
  'health.cat.edgeCache': 'Edge Cache',
  'health.cat.thumbnails': 'Thumbnail Cache',
  'health.cat.logs': 'Log Files',

  // ---- Context-aware scan (v0.7) ----
  'health.contextScan': 'Scan where I am looking',
  'health.contextDetecting': 'Looking at the window in front…',
  'health.ctx.windowsOnly':
    'Context scan only runs on Windows — this machine ({platform}) has no foreground window to detect, so there is nothing to scan.',
  'health.ctx.scanningFolder': 'Scanning: folder {path}',
  'health.ctx.scannedFolder': 'Scanned: folder {path}',
  'health.ctx.scanningBrowser': 'Scanning: {browser} cache',
  'health.ctx.scannedBrowser': 'Scanned: {browser} cache',
  'health.ctx.unknownFallback':
    'Could not tell what window is in front ({process}) — running the default Health Check scan instead.',
  'health.ctx.browserUnsupported':
    '{browser} has no cache category in the app yet — running the default Health Check scan instead.',
  'health.ctx.detectError': 'Could not detect the foreground window: {error}',
  'health.ctx.scanError': 'Context scan failed: {error}',
  'health.ctxCat.tmp': 'Temp files in this folder',
  'health.ctxCat.log': 'Log files in this folder',
  'health.ctxCat.bak': 'Backup files in this folder',
  'health.ctxCat.thumbs': 'Thumbnail database in this folder',
  'health.ctxCat.cache': 'Cache files in this folder',

  // ---- Disk Analyzer ----
  'disk.title': 'Disk Analyzer',
  'disk.desc':
    'See how much space each kind of data uses on the drive — images, videos, documents, music, archives. Read-only, nothing is deleted.',
  'disk.analyze': 'Analyze',
  'disk.analyzing': 'Analyzing…',
  'disk.statusIdle':
    'Pick a drive or folder, then press “Analyze” — this only reads, it deletes nothing.',
  'disk.statusWorking': 'The robot is measuring each room in {root}…',
  'disk.statusProgress':
    'Analyzing {root} — read {files} files ({bytes})…',
  'disk.statusDone':
    'Done in {duration}: {total} in {files} files{truncated}.',
  'disk.statusDoneTrunc': ' (stopped at the scan limit)',
  'disk.statusError': 'Analysis failed — try another folder.',
  'disk.chooseFolder': 'Choose folder…',
  'disk.folderChosen': '{path} (chosen folder)',
  'disk.driveFree': 'free',
  'disk.progressLine': 'Read {files} files · {bytes}',
  'disk.total': 'Total:',
  'disk.filesInDirs': '{files} files in {dirs} folders',
  'disk.skipped': ' · {count} unreadable entries skipped',
  'disk.truncatedNote': ' · stopped at the 1,000,000-file limit',
  'disk.largest': 'Largest files ({count})',
  'disk.noFiles': 'No files found.',
  'disk.roomAnalyzing': 'Analyzing…',
  'disk.roomNotAnalyzed': 'Not analyzed yet',
  'disk.cat.images': 'Images',
  'disk.cat.video': 'Videos',
  'disk.cat.documents': 'Documents',
  'disk.cat.music': 'Music',
  'disk.cat.archives': 'Archives / disk images',
  'disk.cat.other': 'Other',

  // ---- Expert ----
  'expert.title': 'Expert',
  'expert.desc': 'Deep system files and Windows Registry cleaning.',
  'expert.gateTitle':
    'For technicians or people who understand computer architecture only',
  'expert.gateB1':
    'This mode cleans deep system files and the Windows Registry. Deleting the wrong thing can break Windows, stop apps from opening, even prevent the machine from booting.',
  'expert.gateB2a':
    'Only use it when you understand exactly what you are deleting. If you are not sure, go back to ',
  'expert.gateB2b': ' — safe enough for everyone.',
  'expert.gateB3a':
    'Before deleting any Registry key, RoboCleaner exports a ',
  'expert.gateB3b':
    ' backup — a wrong deletion can still be recovered from ',
  'expert.gateB3c': ' below.',
  'expert.gateB4': 'Every deletion is written to the log.',
  'expert.gateButton': 'I understand the risk — enter Expert mode',
  'expert.descLong':
    'Deep system files and Windows Registry cleaning — for technicians only. Every deletion must be ticked one by one and confirmed; Registry keys are always backed up to .reg first.',
  'expert.warnStrip':
    'You are in Expert mode. Deleting the wrong Registry entry can break Windows — check each item before deleting, and remember the Backup & Restore section at the bottom of the page.',
  'expert.regTitle': 'Registry Cleaning',
  'expert.regDesc':
    'Read-only scan first, listing each item with its full key path and reason. Nothing is pre-ticked. Windows only.',
  'expert.scanReg': 'Scan Registry',
  'expert.scanning': 'Scanning…',
  'expert.regNotWin':
    'Registry cleaning only runs on Windows — this machine ({platform}) has no Windows Registry, so there is nothing to scan. The deep system files below are the same.',
  'expert.regScanUnsupported': 'Registry scan only runs on Windows.',
  'expert.regScanError': 'Registry scan failed: {error}',
  'expert.regScanDone':
    'Registry scan complete: found {count} items. Nothing is pre-ticked — pick items one by one, then press “Delete selected”.',
  'expert.regScanNone': 'Registry scan complete: no broken entries found.',
  'expert.found': 'Found',
  'expert.items': '{count} items',
  'expert.selected': 'Selected',
  'expert.deleteSelected': 'Delete selected ({count})',
  'expert.regNone': 'Scan complete: no broken Registry entries found.',
  'expert.regCleanDone':
    'Registry deletion complete: {ok} items deleted (backed up to .reg first), {failed} items failed/skipped. See details below.',
  'expert.regCleanError': 'Registry deletion failed: {error}',
  'expert.regResultTitle': 'Registry deletion results:',
  'expert.regResultOk': '✓ Deleted — {label} (backup {backup})',
  'expert.regResultFail': '✗ Skipped/failed — {label}: {error}{backup}',
  'expert.regResultBackup': ' (backup {file})',
  'expert.defaultValue': '(Default)',
  'expert.filesTitle': 'Deep System Files',
  'expert.filesDesc':
    'Only deletes inside the allowed folders, never the root folder itself; locked files are skipped. Windows only.',
  'expert.scanFiles': 'Scan system files',
  'expert.filesScanDone':
    'System file scan complete: found {total}. Tick to select, then press “Clean”.',
  'expert.filesScanNone':
    'System file scan complete: no files found in these categories.',
  'expert.filesScanError': 'System file scan failed: {error}',
  'expert.filesTotal': 'Total files found:',
  'expert.cleanBtn': 'Clean ({count})',
  'expert.filesCleanDone':
    'System files cleaned: freed {freed} ({deleted} files deleted, {skipped} locked files skipped).',
  'expert.filesCleanError': 'System file clean failed: {error}',
  'expert.filesCleanDoneBox': 'Cleaned.',
  'expert.backupsTitle': 'Registry Backup & Restore',
  'expert.backupsDesc':
    'Every deleted Registry key is exported to a .reg backup first (the app’s backup folder). Deleted the wrong one? Press Restore to import that key back.',
  'expert.backupsEmpty':
    'No backups yet — backups will appear here after the first Registry deletion.',
  'expert.restoreBtn': 'Restore',
  'expert.restoreDone':
    'Restored backup {file}. Restart the affected app if needed for the change to take effect.',
  'expert.restoreError': 'Restore failed: {error}',
  'expert.confirmRegTitle': 'Confirm Registry deletion',
  'expert.confirmRegNote':
    'Before deleting, RoboCleaner exports a .reg backup of each key into the app’s backup folder. If you delete the wrong one, restore it from Backup & Restore below. Any item whose backup fails will NOT be deleted.',
  'expert.confirmRegLabel': 'Delete now',
  'expert.confirmFilesTitle': 'Confirm system file clean-up',
  'expert.confirmFilesNote':
    'The robot will only delete files inside the folders selected above, never the root folder itself. Files locked by another program will be skipped.',
  'expert.confirmFilesLabel': 'Clean now',
  'expert.confirmRestoreTitle': 'Confirm Registry restore',
  'expert.confirmRestoreNote':
    'RoboCleaner will import this .reg file back into the Registry, restoring the deleted key. Apps using that key may need a restart.',
  'expert.confirmRestoreLabel': 'Restore',
  'expert.regCat.sharedDlls': 'Missing shared DLLs',
  'expert.regCat.sharedDllsHint':
    'SharedDLLs pointing to files that no longer exist',
  'expert.regCat.uninstall': 'Broken uninstall entries',
  'expert.regCat.uninstallHint':
    'Uninstall entries pointing to uninstallers that no longer exist',
  'expert.regCat.fileExts': 'Unused file extensions',
  'expert.regCat.fileExtsHint':
    'Extensions pointing to ProgIDs that do not exist',
  'expert.regCat.emptyKeys': 'Empty Registry keys',
  'expert.regCat.emptyKeysHint': 'Keys with no values and no subkeys',
  'expert.regCat.com': 'Broken ActiveX / COM',
  'expert.regCat.comHint':
    'InprocServer32 pointing to DLLs that no longer exist',
  'expert.regCat.appPaths': 'Wrong app paths',
  'expert.regCat.appPathsHint':
    'App Paths pointing to files that no longer exist',
  'expert.fileCat.winUpdate': 'Windows Update cleanup',
  'expert.fileCat.winUpdateDesc':
    'Downloaded Windows Update files (SoftwareDistribution\\Download) — Windows will re-download them if needed.',
  'expert.fileCat.memoryDumps': 'Memory dump files',
  'expert.fileCat.memoryDumpsDesc':
    'Memory dumps from blue screens (Minidump + MEMORY.DMP).',
  'expert.fileCat.errorReports': 'Windows error reports',
  'expert.fileCat.errorReportsDesc':
    'Windows Error Reporting reports, sent or waiting to be sent.',
  'expert.fileCat.prefetch': 'Prefetch',
  'expert.fileCat.prefetchDesc':
    'App launch acceleration data (Windows\\Prefetch) — Windows recreates it when needed.',

  // ---- Confirm dialog ----
  'confirm.cancel': 'Cancel',
  'confirm.cleaning': 'Cleaning…',
  'confirm.total': 'Total to clean: {total}',
  'confirm.close': 'Close',

  // ---- Dustbin meter ----
  'dustbin.title': 'Robot’s dustbin',
  'dustbin.aria': 'Robot dustbin fill level',
  'dustbin.emptying': 'The robot is out emptying…',
  'dustbin.full':
    'Full — the robot will empty itself when it finishes its job.',
  'dustbin.hint':
    'When it reaches 500 MB the robot drives itself to the Recycle Bin to empty.',
  'dustbin.emptyBtn': 'Empty',
  'dustbin.emptyingBtn': 'Emptying…',
  'dustbin.failNote': 'Could not empty — try again later.',

  // ---- Activity log ----
  'log.title': 'Activity log',
  'log.empty': 'No activity yet. Press “Scan now” and the robot will start.',

  // ---- Robot map ----
  'map.coverage': 'Map coverage: {pct}%',
  'map.aria': 'Robot cleaning map',

  // ---- Charging dock ----
  'dock.charging': 'Charging',
  'dock.station': 'Charging dock',
  'dock.working': 'Robot is out cleaning…',
  'dock.ariaCharging': 'Charging dock — robot is charging',
  'dock.ariaAway': 'Charging dock — robot is out cleaning',
  'dock.action.settings': 'Settings',
  'dock.action.quick-clean': 'Quick Clean',
  'dock.action.smart-clean': 'Smart Clean',
  'dock.action.manual-clean': 'Manual Clean',

  // ---- Recycle Bin station ----
  'bin.ariaIdle': 'Recycle Bin — the robot’s empty station',
  'bin.ariaReceiving': 'Recycle Bin — robot is emptying into it',
  'bin.receiving': 'Receiving trash…',
  'bin.idle': 'Recycle Bin',

  // ---- Desktop overlay ----
  'overlay.aria': 'Vacuum robot roaming the screen',

  // ---- Coming-soon pages ----
  'coming.badge': 'Coming in a future update',
  'coming.duplicates.title': 'Duplicate Finder',
  'coming.duplicates.desc':
    'Scan a drive or a folder to find identical files by name, size or content — then choose which copy to keep and which to delete to free space.',
  'coming.duplicates.p1': 'Compare by content (hash), not just by name',
  'coming.duplicates.p2': 'Group the copies, keep 1 safe original',
  'coming.duplicates.p3': 'Preview and pick each file before deleting',
  'coming.startup.title': 'Startup Apps',
  'coming.startup.desc':
    'List every program that starts with Windows, and turn each one off or on to shorten boot time.',
  'coming.startup.p1': 'Shows each startup app and how much it slows boot',
  'coming.startup.p2': 'Turn off / on with 1 click, reversible',
  'coming.startup.p3': 'Warns before disabling an important system app',
  'coming.smart.title': 'Smart Cleaning',
  'coming.smart.desc':
    'Runs in the background: cleans junk automatically when it passes a limit you set, or right after you close your web browser.',
  'coming.smart.p1': 'Your own junk limit (e.g. clean above 500 MB)',
  'coming.smart.p2': 'Cleans right after the browser closes',
  'coming.smart.p3': 'Light background work, never interrupts you',
  'coming.optimizer.title': 'Performance Optimizer',
  'coming.optimizer.desc':
    'Puts unneeded background apps to sleep (Sleep mode) to save RAM, CPU and battery — open them again and they run right away.',
  'coming.optimizer.p1': 'Lists background apps by RAM/CPU use',
  'coming.optimizer.p2': 'Sleep mode: paused, not uninstalled',
  'coming.optimizer.p3': 'Wake up with a single click',
}

const vi: Dict = {
  // ---- App shell ----
  'common.select': 'Chọn',
  'app.tagline': 'Robot dọn rác Windows',
  'app.loading': 'đang tải…',
  'app.version': 'Phiên bản {version} · {platform}',
  'app.safetyNote':
    'Chỉ xóa rác trong danh mục cho phép — không động vào tài liệu của bạn.',
  'app.noApiBefore':
    'Chưa kết nối được với Electron — hãy chạy app bằng ',
  'app.noApiAfter': ' để dùng tính năng này.',

  // ---- Sidebar nav ----
  'nav.health': 'Kiểm tra sức khỏe',
  'nav.analyzer': 'Phân tích ổ đĩa',
  'nav.duplicates': 'Tìm file trùng lặp',
  'nav.startup': 'Ứng dụng khởi động',
  'nav.smart': 'Dọn dẹp thông minh',
  'nav.optimizer': 'Tối ưu hiệu suất',
  'nav.expert': 'Chuyên gia',
  'nav.settings': 'Cài đặt',
  'nav.comingSoon': 'Sắp có',
  'nav.careful': 'Cẩn thận',
  'nav.comingSoonTitle': '{label} — sẽ có trong bản cập nhật tới',

  // ---- Sidebar robot toggle ----
  'sidebar.robotToggle': 'Robot chạy khắp desktop',
  'sidebar.robotHint':
    'Bật: robot đi lại trên toàn màn hình, kể cả ngoài cửa sổ app. Tắt: robot chỉ chạy trong bản đồ.',

  // ---- Settings page ----
  'settings.title': 'Cài đặt',
  'settings.desc':
    'Ngôn ngữ và robot chạy khắp desktop. Thay đổi có hiệu lực ngay và được lưu lại cho lần sau.',
  'settings.languageTitle': 'Ngôn ngữ',
  'settings.languageDesc':
    'Toàn bộ giao diện app đổi ngay — menu, các trang, và nút bấm của robot trên dock.',
  'settings.languageNote': 'Mặc định là tiếng Anh.',
  'settings.robotTitle': 'Robot chạy khắp desktop',

  // ---- Health Check ----
  'health.title': 'Kiểm tra sức khỏe',
  'health.desc':
    'Quét nhanh toàn bộ hệ thống để phát hiện tập tin thừa và các yếu tố làm chậm máy — chỉ với một lần nhấn. Robot sẽ đi từng phòng trên bản đồ, phòng nào dọn xong sẽ chuyển sang màu sạch.',
  'health.scan': 'Quét ngay',
  'health.scanning': 'Đang quét…',
  'health.statusIdle':
    'Robot đang đợi ở dock — bấm “Quét ngay” để bắt đầu.',
  'health.statusScanning': 'Robot đang đi quét từng khu vực…',
  'health.statusScanningCat': 'Đang quét: {id}…',
  'health.statusScanDone':
    'Quét xong: tìm thấy {total} rác trong {withJunk}/{count} hạng mục. Tick chọn rồi bấm “Dọn dẹp”.',
  'health.statusScanClean':
    'Quét xong: máy đã sạch, không tìm thấy rác trong các hạng mục này.',
  'health.statusScanError': 'Quét lỗi: {error}',
  'health.statusCleaning': 'Robot đang dọn từng khu vực đã chọn…',
  'health.statusCleanDone':
    'Dọn xong: giải phóng {freed} ({deleted} file đã xóa, {skipped} file đang bị khóa nên bỏ qua).',
  'health.statusCleanError': 'Dọn lỗi: {error}',
  'health.suggestTitle': 'Robot gợi ý (Dọn thông minh):',
  'health.suggestStatus':
    'Robot gợi ý dọn các hạng mục an toàn sau — kiểm tra lại rồi bấm “Dọn dẹp”.',
  'health.suggestBody':
    'đã tick sẵn các hạng mục an toàn{list}. Thùng rác và cache trình duyệt không nằm trong gợi ý; bạn có thể tick thêm nếu muốn. Chưa xóa gì cả — kiểm tra lại rồi bấm “Dọn dẹp”.',
  'health.suggestNone': ' — không tìm thấy rác trong các hạng mục an toàn.',
  'health.suggestHide': 'Ẩn gợi ý',
  'health.totalFound': 'Tổng rác tìm thấy:',
  'health.selected': 'Đã chọn:',
  'health.selectAll': 'Chọn / bỏ chọn tất cả',
  'health.cleanBtn': 'Dọn dẹp ({count})',
  'health.cleanedBadge': 'Đã dọn',
  'health.notOnMachine': 'Không có trên máy này',
  'health.scanErrorLabel': 'Lỗi quét: {error}',
  'health.cleanDoneTitle': 'Đã dọn xong.',
  'health.freedSummary':
    'Giải phóng {freed} — {parts}. Mọi thao tác đã ghi vào nhật ký bên dưới.',
  'health.roomNotScanned': 'Chưa quét',
  'health.roomCleaned': 'Đã dọn sạch',
  'health.roomEmpty': 'Trống — không có rác',
  'health.roomMissing': 'Không tìm thấy trên máy này',
  'health.confirmTitle': 'Xác nhận dọn dẹp',
  'health.confirmNote':
    'Robot sẽ chỉ xóa file bên trong các hạng mục đã chọn ở trên. Tài liệu, ảnh, video và file hệ thống của bạn không nằm trong danh sách này và sẽ không bị động vào. File đang bị chương trình khác khóa sẽ được bỏ qua.',
  'health.confirmLabel': 'Dọn ngay',
  'health.cat.winTemp': 'Bộ nhớ tạm Windows',
  'health.cat.userTemp': 'Bộ nhớ tạm người dùng',
  'health.cat.recycleBin': 'Thùng rác',
  'health.cat.chromeCache': 'Cache Chrome',
  'health.cat.edgeCache': 'Cache Edge',
  'health.cat.thumbnails': 'Cache hình thu nhỏ',
  'health.cat.logs': 'File nhật ký (log)',

  // ---- Quét theo ngữ cảnh (v0.7) ----
  'health.contextScan': 'Quét chỗ tôi đang xem',
  'health.contextDetecting': 'Đang nhìn cửa sổ phía trước…',
  'health.ctx.windowsOnly':
    'Quét theo ngữ cảnh chỉ chạy trên Windows — máy này ({platform}) không có cửa sổ foreground để nhận diện nên không có gì để quét.',
  'health.ctx.scanningFolder': 'Đang quét: thư mục {path}',
  'health.ctx.scannedFolder': 'Đã quét: thư mục {path}',
  'health.ctx.scanningBrowser': 'Đang quét: cache của {browser}',
  'health.ctx.scannedBrowser': 'Đã quét: cache của {browser}',
  'health.ctx.unknownFallback':
    'Không nhận diện được cửa sổ đang mở ({process}) — quét mặc định (Kiểm tra sức khỏe).',
  'health.ctx.browserUnsupported':
    '{browser} chưa có hạng mục cache trong app — quét mặc định (Kiểm tra sức khỏe).',
  'health.ctx.detectError': 'Không nhận diện được cửa sổ foreground: {error}',
  'health.ctx.scanError': 'Quét theo ngữ cảnh lỗi: {error}',
  'health.ctxCat.tmp': 'File tạm trong thư mục này',
  'health.ctxCat.log': 'File log trong thư mục này',
  'health.ctxCat.bak': 'File sao lưu trong thư mục này',
  'health.ctxCat.thumbs': 'Cơ sở dữ liệu hình thu nhỏ',
  'health.ctxCat.cache': 'File cache trong thư mục này',

  // ---- Disk Analyzer ----
  'disk.title': 'Phân tích ổ đĩa',
  'disk.desc':
    'Thống kê dung lượng từng loại dữ liệu đang chiếm dụng trên ổ cứng — hình ảnh, video, tài liệu, nhạc, file nén. Chỉ đọc, không xóa gì cả.',
  'disk.analyze': 'Phân tích',
  'disk.analyzing': 'Đang phân tích…',
  'disk.statusIdle':
    'Chọn ổ đĩa hoặc thư mục rồi bấm “Phân tích” — tính năng này chỉ đọc, không xóa gì cả.',
  'disk.statusWorking': 'Robot đang đi đo từng phòng trong {root}…',
  'disk.statusProgress':
    'Đang phân tích {root} — đã đọc {files} file ({bytes})…',
  'disk.statusDone':
    'Xong trong {duration}: {total} trong {files} file{truncated}.',
  'disk.statusDoneTrunc': ' (đã dừng ở giới hạn quét)',
  'disk.statusError': 'Phân tích lỗi — thử chọn thư mục khác.',
  'disk.chooseFolder': 'Chọn thư mục…',
  'disk.folderChosen': '{path} (thư mục đã chọn)',
  'disk.driveFree': 'trống',
  'disk.progressLine': 'Đã đọc {files} file · {bytes}',
  'disk.total': 'Tổng cộng:',
  'disk.filesInDirs': '{files} file trong {dirs} thư mục',
  'disk.skipped': ' · {count} mục không đọc được đã bỏ qua',
  'disk.truncatedNote': ' · đã dừng ở giới hạn 1.000.000 file',
  'disk.largest': 'File lớn nhất ({count})',
  'disk.noFiles': 'Không tìm thấy file nào.',
  'disk.roomAnalyzing': 'Đang phân tích…',
  'disk.roomNotAnalyzed': 'Chưa phân tích',
  'disk.cat.images': 'Hình ảnh',
  'disk.cat.video': 'Video',
  'disk.cat.documents': 'Tài liệu',
  'disk.cat.music': 'Nhạc',
  'disk.cat.archives': 'File nén / ảnh đĩa',
  'disk.cat.other': 'Khác',

  // ---- Expert ----
  'expert.title': 'Chuyên gia',
  'expert.desc': 'Dọn dẹp file hệ thống sâu và Registry của Windows.',
  'expert.gateTitle':
    'Chỉ dành cho kỹ thuật viên hoặc người hiểu rõ kiến trúc máy tính',
  'expert.gateB1':
    'Chế độ này dọn file hệ thống sâu và Registry của Windows. Xóa nhầm có thể làm Windows lỗi, ứng dụng không mở được, thậm chí máy không khởi động được.',
  'expert.gateB2a':
    'Chỉ dùng khi bạn hiểu rõ mình đang xóa cái gì. Nếu không chắc, hãy quay lại ',
  'expert.gateB2b': ' — đủ an toàn cho mọi người dùng.',
  'expert.gateB3a':
    'Trước khi xóa bất kỳ khóa Registry nào, RoboCleaner sẽ tự xuất bản sao lưu ',
  'expert.gateB3b':
    ' — xóa nhầm vẫn khôi phục được từ mục ',
  'expert.gateB3c': ' bên dưới.',
  'expert.gateB4': 'Mọi thao tác xóa đều ghi vào nhật ký.',
  'expert.gateButton': 'Tôi hiểu rủi ro, vào chế độ Chuyên gia',
  'expert.descLong':
    'Dọn dẹp file hệ thống sâu và Registry của Windows — chỉ dành cho kỹ thuật viên. Mọi mục xóa đều phải tick chọn từng cái và xác nhận lại; khóa Registry luôn được sao lưu .reg trước khi xóa.',
  'expert.warnStrip':
    'Bạn đang ở chế độ Chuyên gia. Xóa nhầm Registry có thể làm hỏng Windows — kiểm tra kỹ từng mục trước khi xóa, và nhớ mục Sao lưu & Khôi phục ở cuối trang.',
  'expert.regTitle': 'Dọn dẹp Registry',
  'expert.regDesc':
    'Quét chỉ-đọc trước, liệt kê từng mục kèm đường dẫn khóa đầy đủ và lý do. Không mục nào được tick sẵn. Chỉ chạy trên Windows.',
  'expert.scanReg': 'Quét Registry',
  'expert.scanning': 'Đang quét…',
  'expert.regNotWin':
    'Dọn dẹp Registry chỉ chạy trên Windows — máy này ({platform}) không có Registry Windows nên không có gì để quét. Các mục bên dưới (file hệ thống sâu) cũng vậy.',
  'expert.regScanUnsupported': 'Quét Registry chỉ chạy trên Windows.',
  'expert.regScanError': 'Quét Registry lỗi: {error}',
  'expert.regScanDone':
    'Quét Registry xong: tìm thấy {count} mục. Không mục nào được tick sẵn — chọn từng mục rồi bấm “Xóa mục đã chọn”.',
  'expert.regScanNone':
    'Quét Registry xong: không tìm thấy mục lỗi nào.',
  'expert.found': 'Tìm thấy',
  'expert.items': '{count} mục',
  'expert.selected': 'Đã chọn',
  'expert.deleteSelected': 'Xóa mục đã chọn ({count})',
  'expert.regNone': 'Quét xong: không tìm thấy mục Registry lỗi nào.',
  'expert.regCleanDone':
    'Xóa Registry xong: {ok} mục đã xóa (đã sao lưu .reg trước), {failed} mục lỗi/bỏ qua. Xem chi tiết bên dưới.',
  'expert.regCleanError': 'Xóa Registry lỗi: {error}',
  'expert.regResultTitle': 'Kết quả xóa Registry:',
  'expert.regResultOk': '✓ Đã xóa — {label} (sao lưu {backup})',
  'expert.regResultFail': '✗ Bỏ qua/lỗi — {label}: {error}{backup}',
  'expert.regResultBackup': ' (sao lưu {file})',
  'expert.defaultValue': '(Mặc định)',
  'expert.filesTitle': 'File hệ thống sâu',
  'expert.filesDesc':
    'Chỉ xóa bên trong các thư mục cho phép, không bao giờ xóa thư mục gốc; file đang bị khóa sẽ được bỏ qua. Chỉ chạy trên Windows.',
  'expert.scanFiles': 'Quét file hệ thống',
  'expert.filesScanDone':
    'Quét file hệ thống xong: tìm thấy {total}. Tick chọn rồi bấm “Dọn dẹp”.',
  'expert.filesScanNone':
    'Quét file hệ thống xong: không tìm thấy file nào trong các hạng mục này.',
  'expert.filesScanError': 'Quét file hệ thống lỗi: {error}',
  'expert.filesTotal': 'Tổng file tìm thấy:',
  'expert.cleanBtn': 'Dọn dẹp ({count})',
  'expert.filesCleanDone':
    'Dọn file hệ thống xong: giải phóng {freed} ({deleted} file đã xóa, {skipped} file đang bị khóa nên bỏ qua).',
  'expert.filesCleanError': 'Dọn file hệ thống lỗi: {error}',
  'expert.filesCleanDoneBox': 'Đã dọn xong.',
  'expert.backupsTitle': 'Sao lưu & Khôi phục Registry',
  'expert.backupsDesc':
    'Mỗi khóa Registry bị xóa đều được xuất bản sao lưu .reg trước (thư mục sao lưu của app). Xóa nhầm thì bấm Khôi phục để nhập lại khóa đó.',
  'expert.backupsEmpty':
    'Chưa có bản sao lưu nào — bản sao lưu sẽ xuất hiện ở đây sau lần xóa Registry đầu tiên.',
  'expert.restoreBtn': 'Khôi phục',
  'expert.restoreDone':
    'Đã khôi phục bản sao lưu {file}. Khởi động lại ứng dụng liên quan nếu cần để nhận thay đổi.',
  'expert.restoreError': 'Khôi phục lỗi: {error}',
  'expert.confirmRegTitle': 'Xác nhận xóa Registry',
  'expert.confirmRegNote':
    'Trước khi xóa, RoboCleaner sẽ xuất bản sao lưu .reg của từng khóa vào thư mục sao lưu của app. Nếu xóa nhầm, khôi phục lại từ mục Sao lưu & Khôi phục bên dưới. Mục nào sao lưu thất bại sẽ KHÔNG bị xóa.',
  'expert.confirmRegLabel': 'Xóa ngay',
  'expert.confirmFilesTitle': 'Xác nhận dọn file hệ thống',
  'expert.confirmFilesNote':
    'Robot sẽ chỉ xóa file bên trong các thư mục đã chọn ở trên, không bao giờ xóa thư mục gốc. File đang bị chương trình khác khóa sẽ được bỏ qua.',
  'expert.confirmFilesLabel': 'Dọn ngay',
  'expert.confirmRestoreTitle': 'Xác nhận khôi phục Registry',
  'expert.confirmRestoreNote':
    'RoboCleaner sẽ nhập lại file .reg này vào Registry, khôi phục khóa đã xóa. Các ứng dụng đang dùng khóa đó có thể cần khởi động lại.',
  'expert.confirmRestoreLabel': 'Khôi phục',
  'expert.regCat.sharedDlls': 'DLL dùng chung bị thiếu',
  'expert.regCat.sharedDllsHint':
    'SharedDLLs trỏ tới file không còn tồn tại',
  'expert.regCat.uninstall': 'Mục gỡ cài đặt lỗi',
  'expert.regCat.uninstallHint':
    'Uninstall trỏ tới trình gỡ không còn tồn tại',
  'expert.regCat.fileExts': 'Đuôi file không dùng nữa',
  'expert.regCat.fileExtsHint': 'Đuôi file trỏ tới ProgID không tồn tại',
  'expert.regCat.emptyKeys': 'Khóa Registry rỗng',
  'expert.regCat.emptyKeysHint': 'Khóa không có giá trị và không có khóa con',
  'expert.regCat.com': 'ActiveX / COM lỗi',
  'expert.regCat.comHint':
    'InprocServer32 trỏ tới DLL không còn tồn tại',
  'expert.regCat.appPaths': 'Đường dẫn ứng dụng sai',
  'expert.regCat.appPathsHint': 'App Paths trỏ tới file không còn tồn tại',
  'expert.fileCat.winUpdate': 'Dọn dẹp Windows Update',
  'expert.fileCat.winUpdateDesc':
    'File tải về của Windows Update (SoftwareDistribution\\Download) — Windows sẽ tải lại khi cần.',
  'expert.fileCat.memoryDumps': 'File memory dump',
  'expert.fileCat.memoryDumpsDesc':
    'Bản ghi bộ nhớ khi máy bị màn hình xanh (Minidump + MEMORY.DMP).',
  'expert.fileCat.errorReports': 'Báo cáo lỗi Windows',
  'expert.fileCat.errorReportsDesc':
    'Báo cáo lỗi đã gửi/đang chờ gửi của Windows Error Reporting.',
  'expert.fileCat.prefetch': 'Prefetch',
  'expert.fileCat.prefetchDesc':
    'Dữ liệu tăng tốc mở ứng dụng (Windows\\Prefetch) — Windows sẽ tạo lại khi cần.',

  // ---- Confirm dialog ----
  'confirm.cancel': 'Hủy',
  'confirm.cleaning': 'Đang dọn…',
  'confirm.total': 'Tổng cộng sẽ dọn: {total}',
  'confirm.close': 'Đóng',

  // ---- Dustbin meter ----
  'dustbin.title': 'Thùng rác của robot',
  'dustbin.aria': 'Mức đầy thùng rác của robot',
  'dustbin.emptying': 'Robot đang đi xả rác…',
  'dustbin.full': 'Đã đầy — robot sẽ tự đi xả khi xong việc.',
  'dustbin.hint': 'Đầy 500 MB thì robot tự chạy ra thùng rác để xả.',
  'dustbin.emptyBtn': 'Xả rác',
  'dustbin.emptyingBtn': 'Đang xả…',
  'dustbin.failNote': 'Không xả được — thử lại sau.',

  // ---- Activity log ----
  'log.title': 'Nhật ký hoạt động',
  'log.empty': 'Chưa có hoạt động nào. Bấm “Quét ngay” để robot bắt đầu làm việc.',

  // ---- Robot map ----
  'map.coverage': 'Độ phủ bản đồ: {pct}%',
  'map.aria': 'Bản đồ dọn dẹp của robot',

  // ---- Charging dock ----
  'dock.charging': 'Đang sạc',
  'dock.station': 'Trạm sạc',
  'dock.working': 'Robot đang đi dọn…',
  'dock.ariaCharging': 'Trạm sạc — robot đang sạc',
  'dock.ariaAway': 'Trạm sạc — robot đang đi dọn',
  'dock.action.settings': 'Cài đặt',
  'dock.action.quick-clean': 'Dọn nhanh',
  'dock.action.smart-clean': 'Dọn thông minh',
  'dock.action.manual-clean': 'Dọn tay',

  // ---- Recycle Bin station ----
  'bin.ariaIdle': 'Thùng rác — trạm xả của robot',
  'bin.ariaReceiving': 'Thùng rác — robot đang xả rác vào',
  'bin.receiving': 'Đang nhận rác…',
  'bin.idle': 'Thùng rác',

  // ---- Desktop overlay ----
  'overlay.aria': 'Robot hút bụi đang đi trên màn hình',

  // ---- Coming-soon pages ----
  'coming.badge': 'Sắp có trong bản cập nhật tới',
  'coming.duplicates.title': 'Tìm file trùng lặp',
  'coming.duplicates.desc':
    'Quét ổ đĩa hoặc thư mục chỉ định để lọc ra các file giống nhau về tên, dung lượng hoặc nội dung — rồi chọn giữ bản nào, xóa bản nào để giải phóng bộ nhớ.',
  'coming.duplicates.p1': 'So sánh theo nội dung (hash) chứ không chỉ theo tên',
  'coming.duplicates.p2': 'Nhóm các bản trùng, giữ lại 1 bản gốc an toàn',
  'coming.duplicates.p3': 'Xem trước và chọn từng file trước khi xóa',
  'coming.startup.title': 'Ứng dụng khởi động',
  'coming.startup.desc':
    'Liệt kê mọi chương trình tự chạy cùng Windows, cho tắt hoặc bật từng cái để rút ngắn thời gian mở máy.',
  'coming.startup.p1':
    'Hiện rõ từng app khởi động cùng Windows và mức ảnh hưởng',
  'coming.startup.p2': 'Tắt / bật bằng 1 lần bấm, có thể hoàn tác',
  'coming.startup.p3': 'Cảnh báo khi tắt app hệ thống quan trọng',
  'coming.smart.title': 'Dọn dẹp thông minh',
  'coming.smart.desc':
    'Chạy nền tự động: xóa rác khi dung lượng rác vượt ngưỡng bạn đặt, hoặc ngay khi bạn vừa đóng trình duyệt web.',
  'coming.smart.p1': 'Ngưỡng rác tự đặt (ví dụ: trên 500 MB thì tự dọn)',
  'coming.smart.p2': 'Dọn ngay khi đóng trình duyệt',
  'coming.smart.p3': 'Chạy nền nhẹ, không làm phiền lúc bạn đang làm việc',
  'coming.optimizer.title': 'Tối ưu hiệu suất',
  'coming.optimizer.desc':
    'Đưa các ứng dụng chạy nền không cần thiết vào chế độ ngủ (Sleep mode) để tiết kiệm RAM, CPU và pin — mở lại là chạy ngay.',
  'coming.optimizer.p1': 'Liệt kê app chạy nền theo mức tốn RAM/CPU',
  'coming.optimizer.p2': 'Sleep mode: dừng tạm thời, không gỡ cài đặt',
  'coming.optimizer.p3': 'Đánh thức lại chỉ với 1 lần bấm',
}

const STRINGS: Record<Language, Dict> = { en, vi }

/** Look a key up in the dictionary; {var} placeholders are replaced.
 *  A missing key falls back to the English string, then to the key
 *  itself, so the UI never renders blank. */
export function translate(
  lang: Language,
  key: string,
  vars?: Record<string, string | number>
): string {
  const dict = STRINGS[lang] ?? STRINGS.en
  let s = dict[key] ?? STRINGS.en[key] ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.split(`{${k}}`).join(String(v))
    }
  }
  return s
}

export interface LanguageContextValue {
  lang: Language
  /** Switch language: updates this window immediately, persists it,
   *  and broadcasts it so the other windows follow. */
  setLang: (lang: Language) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: 'en',
  setLang: () => undefined,
  t: (key) => translate('en', key),
})

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext)
}

/** Wraps a renderer page so it follows the persisted language.
 *  Loads the stored language on mount (default 'en' when there is
 *  none yet) and subscribes to the 'app:language' broadcast, so a
 *  language change in the main window also switches the dock/bin/
 *  overlay windows. The number/date formatting locale follows. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>('en')

  useEffect(() => {
    const api = window.electronAPI
    if (!api) return
    api
      .getRobotSettings()
      .then((s) => {
        if (s.language && s.language !== lang) setLangState(s.language)
      })
      .catch(() => undefined)
    const unsub = api.onLanguageChange?.((payload) => {
      if (payload.language && payload.language !== lang) {
        setLangState(payload.language)
      }
    })
    return () => {
      unsub?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    setNumberLocale(lang)
  }, [lang])

  const value: LanguageContextValue = {
    lang,
    setLang: (next: Language) => {
      if (next === lang) return
      setLangState(next)
      setNumberLocale(next)
      window.electronAPI?.setLanguage?.(next).catch(() => undefined)
    },
    t: (key, vars) => translate(lang, key, vars),
  }

  return createElement(LanguageContext.Provider, { value }, children)
}
