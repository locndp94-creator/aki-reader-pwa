# Hướng Dẫn 5 Phút: Kết Nối Google Drive 5TB & Web PWA (Tắt PC Vẫn Đọc – Nghe Mượt)

Kiến trúc **AKI Reader V38.0 Cloud PWA** dùng **đúng Google Drive 5TB sẵn có của bạn ($0)** với phạm vi quyền tối thiểu `https://www.googleapis.com/auth/drive.file` (chỉ đọc/ghi đúng thư mục `AKI_Reader_Cloud/` do ứng dụng tạo ra, hoàn toàn không động vào các dữ liệu khác trong Drive).

Mỗi chương được đóng gói thành **1 tệp duy nhất `ch_<N>.akichap`** (`ZIP_STORED` ~15–24 MB) gồm:
- `chapter.json` (văn bản đầy đủ + mốc thời gian từng câu thoại karaoke)
- `panels/*.webp` (bộ tranh WebP sắc nét)
- **`audio.m4a` (`AAC 64 kbps +faststart`)** — phát và tua 100% mượt trên **Chrome iPhone (WebKit)**, **Chrome Tablet Android** và **PC**.

---

## Bước 1 (2 phút): Tạo OAuth Client ID miễn phí (`scope: drive.file`)
1. Mở [Google Cloud Console](https://console.cloud.google.com/) -> tạo 1 project mới (ví dụ `AKI-Reader-Personal`).
2. Vào **APIs & Services -> Library** -> bật **Google Drive API**.
3. Vào **OAuth consent screen** -> chọn **External** -> điền tên app `AKI Reader Personal` -> thêm đúng **1 scope**:
   `https://www.googleapis.com/auth/drive.file`
   -> thêm chính email Google của bạn vào mục **Test users**.
4. Vào **Credentials -> Create Credentials -> OAuth client ID**:
   - Tạo **1 Client ID loại Web application** (cho Web PWA): thêm URL GitHub Pages / Cloudflare Pages của bạn vào *Authorized JavaScript origins*.
   - Tạo **1 Client ID loại Desktop app** (cho script `aki_drive_sync.py` trên PC): tải tệp JSON về lưu vào:
     `D:\AI\Aki Reader\data\.private_drive_oauth\client_secret.json`
     *(Thư mục này nằm ngoài mã nguồn & không bao giờ bị đóng gói vào git hay evidence).*

---

## Bước 2 (1 phút): Đóng gói `.akichap` & Đồng bộ lên Drive 5TB từ PC
**Cách nhanh nhất (1-click):** Bấm đúp `D:\AI\Aki Reader\QA\r20a2-work\Sync-Drive-5TB.bat` — tự mở trình duyệt đăng nhập Google Drive (`scope: drive.file`, lưu token riêng tư có tự gia hạn `refresh_token`), kiểm tra đủ `31` chương `Ch.2470..2500` và đồng bộ lên `AKI_Reader_Cloud/`!

Hoặc chạy tay trong PowerShell trên Admin-PC:

```powershell
# 1. Xác thực OAuth PKCE lần đầu (tự mở trình duyệt, lưu vào data\.private_drive_oauth\token.json):
& "D:\voiceagency\.venv\Scripts\python.exe" "D:\AI\Aki Reader\tools\aki_drive_sync.py" auth

# 2. Đóng gói nhanh toàn bộ 31 chương đã hoàn tất Ch.2470..Ch.2500 (4 luồng CPU, bỏ qua chương đã đóng gói):
& "D:\voiceagency\.venv\Scripts\python.exe" "D:\AI\Aki Reader\tools\aki_drive_sync.py" pack --all-done --workers 4 --skip-existing

# 3. Đồng bộ lên AKI_Reader_Cloud/ trên Google Drive 5TB (tự chống trùng lặp bằng SHA-256):
& "D:\voiceagency\.venv\Scripts\python.exe" "D:\AI\Aki Reader\tools\aki_drive_sync.py" sync
```

> Lưu ý: Bạn cũng có thể bấm trực tiếp **📦 Đóng gói đủ 31 chương Ch.2470..2500** và **☁ Đồng bộ Drive** ngay trong ngăn kéo `Cinema -> ⚙ Công cụ -> LAN & Drive` của AKI Reader V38 trên PC. Ngoài ra, Web PWA cũng có nút **📂 Mở tệp .akichap** để mở trực tiếp tệp đã chép/AirDrop vào iPhone/Tablet mà không cần mạng!

---

## Bước 3 (1 phút): Đẩy thư mục `cloud-web-pwa\` lên Hosting Tĩnh $0
Chọn 1 trong 2 cách miễn phí vĩnh viễn:
- **Cloudflare Pages (Khuyến nghị):** Mở [dash.cloudflare.com](https://dash.cloudflare.com/) -> *Workers & Pages -> Create -> Pages -> Direct Upload* -> kéo thả toàn bộ thư mục `D:\AI\Aki Reader\cloud-web-pwa\` -> nhận ngay URL HTTPS (`https://aki-reader-xxx.pages.dev`).
- **GitHub Pages:** Đẩy nội dung `cloud-web-pwa\` lên 1 repo GitHub -> bật *Settings -> Pages -> Branch: main*.

---

## Bước 4 (1 phút): Cài lên Chrome iPhone & Tablet Android
1. Mở URL HTTPS vừa tạo bằng **Chrome trên iPhone** hoặc **Chrome trên Tablet Android**.
2. Vào tab **☁ Drive** -> đặt tên thiết bị (`iPhone-Chrome` / `Android-Tablet`), dán **Web OAuth Client ID** -> bấm **Lưu cấu hình**.
3. Quay lại **Thư viện** -> bấm **☁ Kết nối Google Drive** -> chọn chương muốn nghe.
4. Bấm **⬇ Lưu offline chương này (~20 MB)** để lưu trọn chương vào `CacheStorage`: từ lúc này **tắt PC và tắt cả 4G/Wi-Fi vẫn đọc–nghe–xem Cinema mượt 100%**.
5. Cài ra màn hình chính:
   - **Chrome iPhone:** Bấm nút **Chia sẻ (Share)** -> **Thêm vào Màn hình chính (Add to Home Screen)**.
   - **Chrome Tablet Android:** Bấm dấu **⋮** -> **Cài đặt ứng dụng / Thêm vào màn hình chính**.

---

## Tùy chọn 0 đồng: Đồng bộ tiến độ vĩnh viễn qua Google Apps Script Relay
Vì OAuth app ở chế độ *Testing* hết hạn refresh token sau 7 ngày, nếu bạn muốn phần đồng bộ tiến độ 3 thiết bị chạy vĩnh viễn không cần đăng nhập lại:
1. Mở [script.google.com](https://script.google.com) -> tạo dự án mới -> dán nội dung tệp `cloud-web-pwa\optional_apps_script_progress_relay.gs`.
2. Trong *Project Settings -> Script Properties*, thêm `AKI_RELAY_SECRET` = mật khẩu riêng của bạn.
3. Bấm **Deploy -> New deployment -> Web app** (*Execute as: Me*, *Who has access: Anyone*) -> dán URL và mật khẩu vào mục **Apps Script Relay** trong tab **☁ Drive** của PWA.
