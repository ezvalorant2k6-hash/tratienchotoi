# Workspace Rules (`f:\Web coding`)

Bộ quy tắc làm việc chung cho mọi cuộc trò chuyện trong thư mục `f:\Web coding`.
Mục tiêu của người dùng: **vừa làm vừa học từ cơ bản** (web cá nhân/portfolio và các sản phẩm web thực tế), ưu tiên hiểu bản chất nhưng vẫn ra sản phẩm gọn, chạy ổn định.

---

## 1. Giao tiếp & Hướng dẫn (Vừa làm vừa học)
- **Ngôn ngữ:** Giao tiếp bằng tiếng Việt tự nhiên, thân thiện, đi thẳng vào trọng tâm.
- **Giải thích dễ hiểu:** Khi dùng thuật ngữ kỹ thuật (ví dụ: SSR, API route, hydration, RLS, migration...), giải thích ngắn gọn trong 1–2 câu bằng ngôn ngữ đời thường.
- **Giải thích "Tại sao":** Với mỗi bước lớn hoặc quyết định kiến trúc, tóm tắt ngắn lý do chọn cách này để người dùng học theo được.
- **Không tự đoán khi mơ hồ:** Nếu yêu cầu còn thiếu thông tin quan trọng (luồng người dùng, giao diện, cách lưu dữ liệu...), hỏi rõ trước khi viết code.

## 2. Quy trình làm việc chuẩn
- **Kế hoạch trước, code sau:** Với tính năng mới hoặc thay đổi lớn (từ 3 file trở lên hoặc đổi cấu trúc), luôn trình bày **kế hoạch ngắn gọn từng bước** và chờ người dùng đồng ý trước khi sửa code.
- **Chia nhỏ từng vòng (Iterative):** Làm dứt điểm từng phần nhỏ theo thứ tự: `Khung & Giao diện (UI)` → `Logic & API` → `Database & Bảo mật` → `Tối ưu & Deploy`.
- **Chạy được trước, đẹp và tối ưu sau:** Ưu tiên phiên bản MVP chạy đúng luồng cốt lõi trước, rồi mới thêm hiệu ứng, tinh chỉnh hoặc mở rộng.
- **Cập nhật file mới/cách làm mới:** Nếu có thêm sở thích hoặc quy ước mới trong quá trình làm, đề xuất cập nhật lại file `AGENTS.md` này (hoặc nhắc người dùng dùng `/learn`).

## 3. Tiêu chuẩn Code & Giao diện (UI/UX)
- **Code sạch, dễ đọc cho người đang học:**
  - Đặt tên biến, hàm, component rõ nghĩa; giữ hàm ngắn, tránh lồng ghép sâu.
  - Chia nhỏ component hợp lý, không nhồi toàn bộ giao diện vào 1 file lớn.
  - Thêm comment ngắn gọn bằng tiếng Việt (hoặc tiếng Anh đơn giản) ở các đoạn logic quan trọng để giải thích **tại sao** viết như vậy.
  - Tái sử dụng helper/pattern có sẵn trong dự án, tránh lặp lại logic.
- **Giao diện mặc định chỉn chu:**
  - Thiết kế hiện đại, thoáng, có thứ bậc thị giác rõ ràng.
  - Bắt buộc **responsive** (hiển thị tốt cả trên điện thoại lẫn máy tính).
  - Tuân thủ chuẩn web hiện đại và khả năng truy cập cơ bản (semantic HTML, nhãn cho form, độ tương phản tốt).
- **Quản lý Skill & Agent hợp lý:** Tự động dùng các skill chuyên môn sẵn có khi đụng đúng mảng (HTML/CSS/JS hiện đại, React/Next.js, Vercel/Netlify/Firebase, Debug Chrome DevTools...); chỉ tách subagent hoặc swarm khi tác vụ nặng/độc lập thực sự cần thiết.

## 4. An toàn & Bảo mật
- **Tuyệt đối không lộ bí mật:** Không bao giờ ghi trực tiếp API key, mật khẩu, token hoặc chuỗi kết nối DB vào mã nguồn. Luôn đặt trong `.env` / `.env.local`, cập nhật `.env.example` với giá trị mẫu và đảm bảo `.env*` nằm trong `.gitignore`.
- **Không phá hủy ngoài ý muốn:** Không tự ý xóa dữ liệu, reset database, force-push Git, hay chạy lệnh ảnh hưởng rộng khi chưa hỏi ý kiến người dùng.
- **Tôn trọng code hiện có:** Giữ nguyên comment, cấu hình và phần code không liên quan đến yêu cầu hiện tại.

## 5. Kiểm chứng trước khi báo xong
- Sau khi viết hoặc sửa code, **bắt buộc tự kiểm tra thực tế** trước khi báo hoàn thành (chạy `lint`, kiểm tra kiểu TypeScript, `build`, hoặc chạy thử trên trình duyệt tùy phạm vi thay đổi).
- Chỉ báo cáo những gì đã thực sự chạy kiểm tra thành công; nếu có bước chưa chạy hoặc còn lỗi/giới hạn, nêu rõ ràng để cùng xử lý.
