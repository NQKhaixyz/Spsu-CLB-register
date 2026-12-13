# Nhịp Đội

Website quản lý hoạt động, lịch họp, lịch trực, bài tập và bảng điểm của Đội SPSU.

[Mở Nhịp Đội](https://nhip-spsu-c1.concept-sunjinvn.chatgpt.site/)

## Các mục chính

- **Bảng tin** đăng bài và ghi nhận điểm xác nhận theo tháng.
- **Hoạt động** quản lý lịch họp, lịch trực và đăng ký sự kiện. Thành viên chọn nhiều kíp trong một lần lưu trước khi công bố lịch và có thể gửi yêu cầu đổi kíp chưa diễn ra sau khi công bố.
- **Bài tập** hỗ trợ bài nộp tệp, Form, theo dõi số lần nộp và đăng đáp án.
- **Bảng điểm** hiển thị điểm tháng và học kỳ. BĐH nhập điểm theo tháng, đối chiếu và xuất Excel gồm bảng điểm, số lượt và recap lịch trực.
- **Thành viên** tìm theo tên hoặc MSSV và lọc theo ban hoặc trường, khoa của HUST.
- **Bé Cánh Cụt và Chị Sóc Nâu** là khu trò chơi và nhiệm vụ hằng ngày.

## Cơ sở dữ liệu

[Tải database SQLite mẫu](db/nhip-doi-template.sqlite). Tệp chứa bảng và chỉ mục sau khi áp dụng các migration trong [drizzle](drizzle), với tất cả bảng để trống.

[db/schema.ts](db/schema.ts) khai báo schema Drizzle. Ứng dụng chạy trên Cloudflare D1 và dùng R2 cho tệp đính kèm, minh chứng và bài nộp. Dữ liệu vận hành và tài khoản nằm trong môi trường của website. Với D1 đã có dữ liệu, áp dụng riêng các migration còn thiếu theo thứ tự số.

## Chạy cục bộ

Cần Node.js từ 22.13.0. Dự án dùng React, Vinext/Vite, Cloudflare Workers và ExcelJS.

Cài dependencies, build và khởi tạo D1 local mới bằng PowerShell.

```powershell
npm ci
npm run build
Get-ChildItem drizzle/*.sql | Sort-Object Name | ForEach-Object {
  node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file $_.FullName
  if ($LASTEXITCODE -ne 0) { throw "Migration $($_.Name) thất bại" }
}
```

Đặt `INITIAL_ADMIN_PASSWORD` cho tài khoản `admin` trong `dist/server/.dev.vars`. Chạy `npm start` rồi mở địa chỉ local do Wrangler in ra. Quản trị viên cấp tài khoản cho thành viên trong mục **Thành viên**.

`android/` chứa mã ứng dụng Android. Tệp APK đang được dùng tại liên kết tải xuống trên màn hình đăng nhập.

## Kiểm thử

```powershell
npm test
node node_modules/typescript/bin/tsc --noEmit
```

`node tests/native-flow.mjs` kiểm tra các luồng đăng nhập và phân quyền trên máy chủ loopback với dữ liệu kiểm thử.
