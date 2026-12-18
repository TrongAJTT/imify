# Imify Roadmap & Future TODOs

Tài liệu ghi nhận các hạng mục kiến trúc và nâng cấp tính năng dự kiến triển khai trong các giai đoạn tiếp theo.

---

## 1. Phân tách tính năng theo nền tảng (Tiered Shells)

Giữ chung nhân logic & UI trong `packages/*`, nhưng phân định rõ vai trò của từng shell thay vì ép cả 3 nền tảng chạy y hệt nhau:

- [ ] **Extension (`apps/extension`) — Gọn nhẹ, ngữ cảnh trình duyệt**
  - Cắt bỏ các tính năng AI nặng (`background-remover`, `upscaler`) khỏi bản extension để giảm dung lượng gói MV3, tránh giới hạn CSP / RAM / Service Worker.
  - Tập trung vào các công cụ thao tác nhanh: Convert, Resize, Compress, Inspector, QR, Splicing/Splitting nhanh và Context Menu.
- [ ] **Web / PWA (`apps/web`) — Đa dụng + Mở rộng AI qua API**
  - Duy trì kiến trúc Pure Static Export cho các tác vụ xử lý ảnh client-side.
  - Nghiên cứu bổ sung chế độ **AI qua Cloud API (BYOK - Bring Your Own Key)** cho các tác vụ nặng (`background-remover`, `upscaler`, v.v.) để không làm phình bộ nhớ tab trình duyệt.
  - Gắn nhãn minh bạch `Local` vs `Cloud API` và hiển thị xác nhận rõ ràng trước khi gửi ảnh ra ngoài để giữ cam kết privacy-first.
- [ ] **Desktop (`apps/desktop` - Wails v3) — Bản đầy đủ nhất & Local AI**
  - Định vị là phiên bản mạnh nhất: đầy đủ toàn bộ công cụ, xử lý batch lớn và chạy **Local AI 100% offline**.

---

## 2. Chuẩn hóa Monorepo cho mô hình đa Engine

- [ ] **Platform Feature Registry / Capability Config**
  - Định nghĩa cấu hình khả năng theo nền tảng trong `packages/core` để mỗi app khai báo danh sách tool được bật.
  - Tự động ẩn/hiện tool tương ứng ở Sidebar, Settings, Keyboard Shortcuts và SEO/routes mà không cần sao chép code UI.
- [ ] **Tách Engine Driver Interface cho AI (`background-removal`, `upscaler`)**
  - Tách phần UI workspace trong `packages/features` khỏi worker `@huggingface/transformers` hiện tại thông qua interface trừu tượng (Driver / Adapter Pattern).
  - Mỗi nền tảng tự inject implementation phù hợp:
    - `apps/desktop`: Go Native / Local AI bridge.
    - `apps/web`: Web Worker nhẹ hoặc Cloud API (BYOK) adapter.
    - `apps/extension`: Không bundle AI engine.

---

## 3. Đưa Local AI & Xử lý nặng xuống Native (Desktop)

- [ ] **Native Inference Pipeline trên Go (Wails v3)**
  - Di chuyển suy luận của `upscaler` và `background-remover` xuống tầng native (ví dụ ONNX Runtime / NCNN / native worker) để tận dụng tối đa RAM, CPU/GPU và tránh trần bộ nhớ WebView.
- [ ] **Quản lý Model kiểu Hybrid (Managed Download + Custom Local Model)**
  - **Giữ bộ tải 1-click có sẵn**: Chuyển việc tải và lưu file `.onnx` từ cache trình duyệt sang Go backend (lưu ở thư mục `models/` cạnh bản portable, hỗ trợ checksum và xóa/dọn dẹp dung lượng thật trên ổ đĩa).
  - **Tinh gọn lựa chọn**: Chỉ giữ 1–2 preset chuẩn (ví dụ *Fast / Standard* và *High Quality*), giảm bớt các biến thể kỹ thuật khó hiểu.
  - **Hỗ trợ tự nạp Local Model (Power User)**: Thêm tùy chọn cho phép người dùng trỏ tới file `.onnx` hoặc thư mục model có sẵn trên máy.
- [ ] **Bảo toàn triết lý Portable-First**
  - Không nhúng cứng model AI vào file thực thi desktop; giữ binary gọn nhẹ và tải model/runtime theo nhu cầu (on-demand).
