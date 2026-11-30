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

## Tính năng v0.2

| Trang / tính năng | Trạng thái |
|---|---|
| Kiểm tra sức khỏe (Health Check) | ✅ Hoạt động thật |
| Phân tích ổ đĩa (Disk Analyzer) | ✅ Hoạt động thật (chỉ đọc) |
| **Robot chạy khắp desktop** | ✅ Mới trong v0.2 |
| **Nút bấm trên dock sạc** | ✅ Mới trong v0.3, dời lên dock trong v0.6 |
| **Ngôn ngữ English / Tiếng Việt** | ✅ Mới trong v0.6 (mặc định English) |
| **Chuyên gia (Registry + file hệ thống sâu)** | ✅ Mới trong v0.4 |
| **Thùng rác của robot (tự đi xả)** | ✅ Mới trong v0.5 |
| Tìm file trùng lặp | ⏳ Sắp có |
| Ứng dụng khởi động | ⏳ Sắp có |
| Dọn dẹp thông minh | ⏳ Sắp có |
| Tối ưu hiệu suất | ⏳ Sắp có |

### Robot chạy khắp desktop (mới trong v0.2)
Robot không chỉ chạy trong bản đồ của app nữa — nó đi lại trên **toàn bộ
màn hình desktop** của bạn, kể cả khi bạn đang dùng chương trình khác:

- Một cửa sổ nhỏ trong suốt, không viền, luôn nổi trên cùng, **xuyên
  chuột** (click-through) nên không bao giờ chặn cú bấm của bạn vào cửa
  sổ khác. Robot khoảng 300×300px, đi chậm rãi, không gây xao nhãng.
- Lúc rảnh: robot tự đi lang thang nhẹ nhàng quanh màn hình (đi, dừng,
  đổi hướng), luôn ở trong màn hình chính.
- Khi đang quét/dọn/phân tích: robot quét theo đúng tiến độ thật — đi
  ngang màn hình theo từng dải, bàn chải xoay nhanh; xong việc nó tự
  quay về góc dock, hiện dấu tick xanh rồi mới về chế độ lang thang.
- Bản đồ trong app vẫn chạy y như cũ — hai khung hình là cùng một con
  robot, đồng bộ qua process chính.

Bật/tắt: tick **"Robot chạy khắp desktop"** ở cuối thanh sidebar (mặc
định BẬT). Tắt thì cửa sổ robot ẩn đi, chỉ còn robot trong bản đồ.

Khay hệ thống (system tray): app có icon khay với menu **Hiện/Ẩn robot
· Mở RoboCleaner · Thoát**. Đóng cửa sổ chính (nút X) chỉ **ẩn app
xuống khay** — robot vẫn tiếp tục đi lang thang; bấm icon khay để mở
lại app. Thoát hẳn chỉ khi chọn **Thoát** trong menu khay (hoặc Ctrl+Q).

Giới hạn v0.2: robot chỉ chạy trên **màn hình chính** (chưa hỗ trợ
đa màn hình). Hành vi always-on-top trên các app khác và icon khay
chỉ kiểm chứng được trên Windows thật.

### Nút bấm trên dock sạc (mới trong v0.3, dời lên dock trong v0.6)

**Ngoại hình robot (v0.3.1, v0.6):** robot vẽ giống máy hút bụi thật — 2 mắt
là 2 ụ cảm biến lidar nổi trên mặt, chổi quét cạnh (side brush) 3 cánh
**nằm dưới thân** (v0.6) — chỉ đầu lông thò ra ngoài mép thân; đã bỏ hiệu
ứng bóng đổ.

4 nút hành động từng nằm trên bụng robot (v0.3–v0.5) — quá to, che cả mắt
lidar — nên từ v0.6 chúng dời lên **trạm sạc**: 2 nút bên trái, 2 nút bên
phải platform, chỉ hiện icon. Di chuột qua nút nào thì dòng chữ dưới dock
hiện tên nút đó:

- **Cài đặt** — mở cửa sổ chính của app ở trang Cài đặt.
- **Dọn nhanh** — robot quét rồi dọn ngay chỉ các hạng mục an toàn
  (tạm Windows, tạm người dùng, cache hình thu nhỏ, file log); KHÔNG
  đụng thùng rác hay cache trình duyệt. Số dung lượng giải phóng được
  ghi vào nhật ký trong app, robot hiện dấu tick xanh khi xong.
- **Dọn thông minh** — robot quét rồi mở cửa sổ chính ở trang Kiểm tra
  sức khỏe, tick sẵn các hạng mục an toàn và hiện banner "Robot gợi ý"
  để bạn xem lại. **Chưa xóa gì cả** — bạn bấm “Dọn dẹp” xác nhận một
  lần mới xóa.
- **Dọn tay** — mở cửa sổ chính ở trang Kiểm tra sức khỏe để bạn tự
  tick chọn từng hạng mục rồi dọn.

Vì cửa sổ dock mặc định **xuyên chuột** (để không chặn cú bấm của bạn
vào cửa sổ khác), các nút dùng chế độ **bật khi di chuột qua**: đưa
chuột lên nút thì cửa sổ dock tạm nhận bấm được; rời chuột khỏi nút thì
cửa sổ lại xuyên chuột như cũ. Trong lúc robot đang quét/dọn thì các nút
tạm khóa.

### Ngôn ngữ English / Tiếng Việt (mới trong v0.6)

Trang **Cài đặt** trong sidebar có mục **Ngôn ngữ**: English hoặc Tiếng
Việt, **mặc định là English**. Chọn xong toàn bộ giao diện đổi ngay —
menu, các trang, nút bấm trên dock, cả trạm thùng rác — và được lưu lại
cho lần mở sau. Nút bật/tắt robot cũng có ở trang Cài đặt, đồng bộ với
nút ở cuối thanh sidebar.

Lưu ý: các dòng trong **nhật ký hoạt động** vẫn viết bằng tiếng Việt —
đó là bản ghi chẩn đoán, không dịch theo ngôn ngữ giao diện.

### Quét chỗ tôi đang xem — quét theo ngữ cảnh (mới trong v0.7)

Nút **Quét chỗ tôi đang xem** nằm cạnh nút **Quét ngay** trên trang Kiểm
tra sức khỏe. Thay vì luôn quét bộ hạng mục cố định, nó quét rác trong
đúng thứ bạn đang nhìn:

- **Đang mở một thư mục trong Explorer** → quét chính thư mục đó (cả thư
  mục con): mở `C:\` thì quét nguyên ổ C, mở `C:\Windows` thì chỉ quét
  `C:\Windows`. Chỉ tìm file rác theo loại: `*.tmp` và `~$*` (file tạm
  Office), `*.log`, `*.bak`, `thumbs.db`, `*.cache` — nhóm thành 5 hạng
  mục, dùng chung giao diện kết quả / tick chọn / xác nhận / dọn của
  Kiểm tra sức khỏe.
- **Đang ở màn hình Desktop** → quét thư mục Desktop.
- **Đang dùng trình duyệt** → chỉ quét cache của đúng trình duyệt đó
  (Chrome → cache Chrome, Edge → cache Edge). Firefox / Brave / Opera
  chưa có hạng mục cache trong app — app nói rõ điều đó rồi **quét mặc
  định** (Kiểm tra sức khỏe) thay vì bịa kết quả.
- **Cửa sổ khác (Notepad, Word, app lạ…)** → không nhận diện được, app
  báo rõ tên tiến trình rồi **quét mặc định**.

Trước khi quét, một dòng trạng thái xanh luôn cho biết **đang quét cái
gì**: "Đang quét: thư mục C:\Users\Admin\Desktop", "Đang quét: cache của
Chrome", hoặc "Không nhận diện được cửa sổ — quét mặc định".

Cách nhận diện (chỉ Windows): PowerShell đọc cửa sổ foreground
(`GetForegroundWindow` + `GetWindowThreadProcessId`), và khi đó là
Explorer thì hỏi `Shell.Application` COM để lấy đường dẫn thư mục của
đúng cửa sổ đó. **Lưu ý:** nút bấm nằm trong cửa sổ app, nên lúc bấm thì
chính app đang là cửa sổ foreground — app tự **thu nhỏ cửa sổ của mình
một lát** để nhìn thấy cửa sổ phía dưới (cửa sổ bạn đang xem trước khi
mở app), nhận diện xong thì mở lại cửa sổ ngay. Trên Linux, nút vẫn
bấm được nhưng báo rõ "chỉ chạy trên Windows" và không quét gì cả.

An toàn khi dọn: chỉ xóa file rác đúng loại kể trên, không bao giờ xóa
chính thư mục ngữ cảnh, không theo symlink/junction, file bị khóa thì
bỏ qua — cùng luật với Kiểm tra sức khỏe. Quét và dọn đếm cùng một
tập file nên hai con số luôn khớp nhau (quét không đếm những chỗ mà
dọn không được vào, ví dụ thư mục hệ thống được bảo vệ). Dung lượng
dọn được cũng cộng vào thùng rác của robot như mọi lần dọn khác, và
robot vẫn đi quét trong lúc quét theo ngữ cảnh chạy.

### Trạm sạc + mắt biết biểu cảm (mới trong v0.3.2)
- **Trạm sạc:** một dock sạc nhỏ cố định ngay trên thanh taskbar (góc
  dưới-phải màn hình). Khi chưa quét và khi quét xong, robot tự quay về
  đậu trên trạm sạc và đứng yên ở đó; chỉ rời trạm khi bắt đầu quét/dọn.
  Đèn tia sét trên trạm sáng xanh khi robot đang đậu sạc, mờ đi khi
  robot đang đi dọn.
- **Mắt lidar biết biểu cảm:** 2 ụ lidar có con ngươi chuyển động như
  mắt thật — liếc nhìn theo hướng di chuyển, chớp mắt, và đổi biểu cảm
  theo tình trạng: lim dim lúc đang sạc, mắt mở to háo hức khi còn
  nhiều rác phải dọn, tập trung khi đang làm việc, mắt cười ^^ khi dọn
  xong.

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

### Chuyên gia — Registry + file hệ thống sâu (mới trong v0.4)
Mục **Chuyên gia** trong sidebar, chỉ dành cho kỹ thuật viên hoặc người
hiểu rõ kiến trúc Windows:

- **Cổng cảnh báo:** mở trang lần nào cũng hiện cảnh báo đỏ trước — xóa
  nhầm Registry có thể làm hỏng Windows. Phải bấm "Tôi hiểu rủi ro, vào
  chế độ Chuyên gia" mới vào được.
- **Dọn dẹp Registry (chỉ Windows):** quét chỉ-đọc, liệt kê TỪNG mục kèm
  đường dẫn khóa đầy đủ và lý do (DLL dùng chung bị thiếu, mục gỡ cài đặt
  lỗi, đuôi file không dùng nữa, khóa rỗng, ActiveX/COM lỗi, đường dẫn ứng
  dụng sai). Không mục nào được tick sẵn.
- **Sao lưu trước khi xóa (bắt buộc):** trước khi xóa khóa Registry nào,
  RoboCleaner xuất bản sao lưu `.reg` của khóa đó (thư mục sao lưu của app).
  Sao lưu thất bại thì mục đó KHÔNG bị xóa. Mục **Sao lưu & Khôi phục**
  liệt kê các bản sao lưu kèm ngày giờ, bấm **Khôi phục** để nhập lại khóa
  đã xóa (`reg import`).
- **File hệ thống sâu:** Windows Update cleanup, memory dump, báo cáo lỗi
  Windows, Prefetch — quét báo dung lượng, tick chọn, xác nhận rồi mới xóa,
  dùng chung luật an toàn với Kiểm tra sức khỏe (chỉ xóa trong thư mục cho
  phép, file bị khóa thì bỏ qua).
- Trên Linux, mục Registry báo rõ "chỉ chạy trên Windows" và không bịa kết
  quả quét; các hạng mục file hệ thống sâu cũng hiện "Không có trên máy này".

### Thùng rác của robot — đầy thì tự đi xả (mới trong v0.5)

Robot có thùng rác riêng, dung tích **500 MB**. Mỗi lần dọn (Dọn nhanh từ
nút trên bụng robot hay Dọn từ trang Kiểm tra sức khỏe) đều cộng dung lượng
đã dọn vào thùng; mức đầy lưu lại trong settings nên tắt app mở lại vẫn còn.

- **Đồng hồ báo mức:** thanh đo trong sidebar, dưới mục "Robot chạy khắp
  desktop" — xanh bình thường, vàng từ 80%, đỏ khi đầy, kèm số MB cụ thể.
- **Tự xả khi đầy:** thùng vừa đầy, robot tự rời trạm sạc sau khi xong việc
  (không bao giờ bỏ dở giữa chừng), chạy tới **trạm Thùng rác ở góc dưới-trái
  màn hình**, mở nắp trên, hiệu ứng tệp bay từ robot sang thùng rác trong
  ~3 giây, rồi đóng nắp, quay về trạm sạc. Mức đầy về 0. Mọi bước đều ghi
  nhật ký.
- **Xả tay:** nút **Xả rác** cạnh thanh đo — chạy cùng quy trình trên, chỉ
  khi robot đang rảnh và thùng không trống.
- Trong lúc robot đang xả, các nút trên bụng robot bị khóa như lúc đang dọn;
  quét/dọn khác phải đợi nó xả xong mới chạy được.

### Nhẹ RAM — tắt tăng tốc phần cứng (mới trong v0.5.1)

App cố tình **tắt tăng tốc phần cứng** (`app.disableHardwareAcceleration()`
trong `electron/main/main.ts`): đây là app tiện ích nhỏ, canvas nào cũng bé,
vẽ bằng phần mềm là đủ — và nó bỏ hẳn tiến trình GPU của Chromium, vốn là
thủ phạm hay crash trên máy Hung (`GPU process exited unexpectedly`,
`tile memory limits exceeded`). Đổi lại, hiệu ứng vẽ hoàn toàn bằng CPU nên
trên máy yếu, cửa sổ chính cuộn trang có thể kém mượt hơn một chút; robot
và dock thì không ảnh hưởng vì canvas của chúng rất nhỏ. Cùng đợt này,
overlay của robot chỉ vẽ lại khi có trạng thái mới từ engine (~20 lần/giây)
thay vì 60 lần/giây như trước — mắt chớp/liếc và chổi quay vẫn chạy bình
thường vì chúng tính theo đồng hồ trong lúc vẽ.

### Phân tích ổ đĩa
Chọn ổ đĩa hoặc thư mục → đi bộ toàn bộ cây thư mục, thống kê theo loại
(hình ảnh, video, tài liệu, nhạc, file nén, khác), xếp hạng theo dung lượng,
liệt kê 50 file lớn nhất. **Chỉ đọc — không xóa gì cả.**

## An toàn (luật cứng của v0.1)

- Xóa chỉ sau khi người dùng xác nhận đúng danh sách đã chọn.
- Registry chỉ được động tới trong chế độ Chuyên gia (v0.4): từng mục do
  người dùng tick chọn, và luôn sao lưu `.reg` trước khi xóa; sao lưu thất
  bại thì không xóa. Không ghi registry ở bất kỳ chỗ nào khác.
  Không suspend process.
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
electron/main/robotEngine.ts engine robot desktop (cửa sổ overlay + vòng lặp di chuyển)
electron/main/robotMotion.ts toán di chuyển thuần túy (lang thang / quét dải) — test được bằng Node
electron/main/tray.ts        khay hệ thống (Hiện/Ẩn robot, Mở, Thoát)
electron/main/settings.ts    cài đặt đã lưu (toggle robot desktop)
electron/preload/index.ts    cầu nối an toàn ra renderer (contextBridge)
backend/services/
  platform.ts                đường dẫn rác theo từng hệ điều hành
  scanner.ts                 đi bộ thư mục, tính dung lượng
  healthCheck.ts             quét + dọn (luật an toàn ở đây)
  expert.ts                  chế độ Chuyên gia: file hệ thống sâu + Registry (sao lưu .reg trước khi xóa)
  diskAnalyzer.ts            phân tích ổ đĩa (chỉ đọc)
  drives.ts                  liệt kê ổ đĩa
  log.service.ts             nhật ký dọn dẹp
src/
  lib/robotDraw.ts           vẽ robot (dùng chung cho bản đồ + overlay)
  components/RobotMap.tsx    bản đồ robot hút bụi (canvas)
  components/Sidebar.tsx     thanh điều hướng + toggle robot desktop
  components/ConfirmDialog.tsx  xác nhận trước khi xóa
  components/LogPanel.tsx    nhật ký hoạt động
  pages/HealthCheck.tsx      trang Kiểm tra sức khỏe
  pages/DiskAnalyzer.tsx     trang Phân tích ổ đĩa
  pages/Expert.tsx           trang Chuyên gia (Registry + file hệ thống sâu, có cổng cảnh báo)
  pages/OverlayRobot.tsx     trang robot overlay (chạy ở #overlay)
  pages/DockStation.tsx      trạm sạc trên taskbar (chạy ở #dock)
  pages/ComingSoon.tsx       trang giữ chỗ cho tính năng sau
```
