# RoboCleaner — Robot dọn rác Windows

Trình dọn rác phong cách CCleaner, giao diện robot hút bụi: mỗi lần quét/dọn,
con robot loay hoay đi khắp "bản đồ" hệ thống, từng phòng chuyển từ bẩn sang
sạch, có % độ phủ bản đồ.

## Chạy trên Windows (máy Hung)

```bat
cd RoboCleaner
npm install
npm run dev
```

App mở ở cửa sổ Electron, Vite chạy ở `http://localhost:5173` (chỉ nội bộ).
Đóng app: `Ctrl+Q` hoặc nút X.

Đóng gói file cài đặt `.exe` (chạy trên Windows):

```bat
npm run dist
```

File cài đặt sẽ nằm trong `release/` (NSIS installer).

## Tính năng v0.1

| Trang | Trạng thái |
|---|---|
| Kiểm tra sức khỏe (Health Check) | ✅ Hoạt động thật |
| Phân tích ổ đĩa (Disk Analyzer) | ✅ Hoạt động thật (chỉ đọc) |
| Tìm file trùng lặp | ⏳ Sắp có |
| Ứng dụng khởi động | ⏳ Sắp có |
| Dọn dẹp thông minh | ⏳ Sắp có |
| Tối ưu hiệu suất | ⏳ Sắp có |

### Kiểm tra sức khỏe
Quét các hạng mục rác trên Windows và báo dung lượng từng loại:
- Bộ nhớ tạm Windows (`C:\Windows\Temp`)
- Bộ nhớ tạm người dùng (`%TEMP%`)
- Thùng rác (chỉ thùng rác của tài khoản hiện tại)
- Cache Chrome / Edge
- Cache hình thu nhỏ (`thumbcache_*.db`, `iconcache_*.db`)
- File log hệ thống (`Windows\Logs`, `*.log`)

Tick chọn hạng mục → bấm "Dọn dẹp" → hộp thoại xác nhận liệt kê đúng những
gì sẽ xóa → xác nhận mới xóa. Chỉ xóa bên trong các thư mục cho phép, không
bao giờ xóa thư mục gốc, không động vào tài liệu/ảnh/video/file hệ thống.
File đang bị khóa sẽ được bỏ qua và báo cáo. Mọi lần dọn đều ghi nhật ký
(`%APPDATA%\RoboCleaner\logs\robocleaner.log`).

### Phân tích ổ đĩa
Chọn ổ đĩa hoặc thư mục → đi bộ toàn bộ cây thư mục, thống kê theo loại
(hình ảnh, video, tài liệu, nhạc, file nén, khác), xếp hạng theo dung lượng,
liệt kê 50 file lớn nhất. **Chỉ đọc — không xóa gì cả.**

## An toàn (luật cứng của v0.1)

- Xóa chỉ sau khi người dùng xác nhận đúng danh sách đã chọn.
- Không ghi registry. Không suspend process.
- Mọi đường dẫn rác nằm sau một lớp platform (`backend/services/platform.ts`):
  trên Windows là đường dẫn Windows thật; trên Linux là thư mục tạm/cache
  tương đương để kiểm chứng trên máy dev.
- Mọi thao tác xóa đều ghi log.

## Lệnh dev

```bash
npm install     # cài dependencies
npm run dev     # chạy app (Vite + Electron)
npm run type-check
npm run build   # build Vite + Electron main + preload
npm run dist    # build + đóng gói NSIS cho Windows (chạy trên Windows)
```

## Cấu trúc

```
electron/main/main.ts        process chính, IPC handlers
electron/preload/index.ts    cầu nối an toàn ra renderer (contextBridge)
backend/services/
  platform.ts                đường dẫn rác theo từng hệ điều hành
  scanner.ts                 đi bộ thư mục, tính dung lượng
  healthCheck.ts             quét + dọn (luật an toàn ở đây)
  diskAnalyzer.ts            phân tích ổ đĩa (chỉ đọc)
  drives.ts                  liệt kê ổ đĩa
  log.service.ts             nhật ký dọn dẹp
src/
  components/RobotMap.tsx    bản đồ robot hút bụi (canvas)
  components/Sidebar.tsx     thanh điều hướng
  components/ConfirmDialog.tsx  xác nhận trước khi xóa
  components/LogPanel.tsx    nhật ký hoạt động
  pages/HealthCheck.tsx      trang Kiểm tra sức khỏe
  pages/DiskAnalyzer.tsx     trang Phân tích ổ đĩa
  pages/ComingSoon.tsx       trang giữ chỗ cho tính năng sau
```
