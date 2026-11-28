# tratienchotoi.vn

Ứng dụng thu tiền quỹ nhóm/lớp tối giản, minh bạch với AI kiểm duyệt ảnh chuyển khoản.

## Tính năng chính
- **Tạo link không cần đăng nhập**: Tải ảnh QR ngân hàng/ví, nhập số tiền/người và số người mục tiêu (có thể dán thêm danh sách thành viên). Hệ thống cấp ngay 1 Link công khai và 1 Link quản trị bí mật.
- **QR hiển thị xuyên suốt kèm nhãn số tiền**: Người nộp luôn thấy mã QR nhỏ gọn (có nút Phóng to & Tải QR) trong suốt quá trình điền form.
- **Form nộp tiền nhiều bước mượt mà**: Bước 1 nhập tên (hoặc chọn nhanh từ danh sách chưa nộp) -> Bước 2 gửi ảnh minh chứng (hỗ trợ kéo thả & dán `Ctrl+V`) -> Bước 3 hoàn tất kèm ghi nhận thời gian nộp kể từ lúc tạo link.
- **AI Vision kiểm duyệt mềm (`@google/genai` + `gemini-4-hydrogen`)**: Tự đọc thông tin người nhận từ QR gốc; bóc số tiền & đối chiếu người nhận trên bill khi người nộp gửi ảnh.
- **Sắp xếp A–Z theo tên cuối tiếng Việt**: Bảng tổng hợp tối ưu sạch sẽ kiểu Notion/Linear để chụp màn hình gửi nhóm, kèm nút Copy danh sách chưa nộp.
- **Bảo vệ quyền riêng tư & Tối ưu chi phí**: Ảnh QR/bill được nén nhẹ ngay trên trình duyệt trước khi gửi, ảnh bill chỉ xem được qua Link quản trị bí mật và tự động xóa sau **7 ngày** kể từ lúc tạo link (vẫn giữ nguyên danh sách tên, số tiền và tiến độ).

## Chạy cục bộ (Local Fallback Mode)

Khi chưa cấu hình Supabase, ứng dụng tự lưu dữ liệu vào `.local-data/` để bạn test ngay trên máy:

```bash
cp .env.example .env.local
# (Tùy chọn) Thêm GEMINI_API_KEY vào .env.local để bật AI đọc QR & duyệt bill
npm install
npm run dev
```

Mở `http://localhost:3000`.

## Deploy Production (Supabase + Vercel + tratienchotoi.vn)

1. Tạo project mới trên **Supabase** và chạy file [`supabase/schema.sql`](./supabase/schema.sql) trong **SQL Editor** (tạo bảng `funds`, `submissions` và 2 storage buckets `qr-codes` + `payment-proofs`).
2. Lấy `NEXT_PUBLIC_SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` trong **Project Settings -> API**.
3. Tạo API key trên Google AI Studio cho `GEMINI_API_KEY`.
4. Deploy repo lên **Vercel**, cấu hình 3 biến môi trường trên và gắn tên miền `tratienchotoi.vn` trong **Project Settings -> Domains**.
