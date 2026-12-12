---
name: canva-brand-auditor
description: Audit presentation copy, typography hierarchy, WCAG palette contrast, geometric overflow/overlaps, and rendered PNG quality without mutating original files unless explicitly confirmed.
---

# Canva Brand & Taste Auditor (`canva-brand-auditor`)

## 1. Mục đích (Purpose)
Kiểm toán toàn diện bài thuyết trình `.pptx` cả ở cấp độ OOXML (chính tả AI slop, cỡ chữ theo vai trò nội dung, tương phản WCAG AA, đè hình, tràn khung) và cấp độ điểm ảnh thực tế sau render, đồng thời bảo vệ dữ liệu gốc bằng `preview_mode`.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Kiểm tra lỗi bố cục / tràn chữ / độ tương phản của slide..."*
- *"Audit toàn bộ file .pptx này giúp tôi..."*
- *"Review deck quality before presenting."*

## 3. Input Requirements
- **Bắt buộc:** Đường dẫn tệp `presentation_path` (`.pptx`) hoặc mảng văn bản `texts[]` (nếu chỉ kiểm định văn phong).
- **Tùy chọn:** `expected_presenter`, `require_presenter` (mặc định `false`), `min_body_font_pt`, `slide_number` để soi ảnh từng trang, `palette_id` mục tiêu.

## 4. Workflow
1. **Kiểm định cấp độ cấu trúc & nội dung:** Chạy `canva_audit_entire_deck` (và `presentation_validate`) để lấy báo cáo điểm Taste Score, cỡ chữ nhỏ bất thường, mật độ từ, danh sách từ ngữ AI slop Anh/Việt, kiểm tra `overflowCount` và `overlapCount`.
2. **Kiểm tra chi tiết slide nghi ngờ:** Với slide có cảnh báo, gọi `presentation_get_slide` (`detail_level: "detailed"`) để xác định chính xác `shapeName` / `shapeId` và tọa độ bị tràn hoặc thiếu tương phản.
3. **Kiểm định trực quan PNG:** Chạy `presentation_render_preview` hoặc `canva_export_slide_thumbnail` (`visual_qa_loop: false` khi chỉ đọc/kiểm tra) để quan sát ảnh thực tế xem có vùng trắng bất thường hay cắt chữ không.
4. **Đề xuất & áp dụng sửa đổi an toàn:** Nếu được yêu cầu sửa tự động theo phản hồi, luôn chạy `canva_auto_fix_from_comment` hoặc `canva_execute_layout_script` với `preview_mode: true` trước, kiểm chứng `originalSha256Before === originalSha256After`, rồi mới áp dụng sau khi người dùng xác nhận (và dùng `presentation_apply_theme` để đồng bộ bảng màu/font chuẩn).

## 5. Tool Selection
- **Kiểm toán toàn deck:** `canva_audit_entire_deck`, `presentation_validate`.
- **Kiểm tra văn bản đơn lẻ:** `canva_validate_slide_copy`.
- **Soi bảng màu đạt chuẩn WCAG AA:** `canva_list_taste_palettes`.
- **Kiểm tra shape chi tiết & ảnh render:** `presentation_get_slide`, `presentation_render_preview`, `canva_export_slide_thumbnail`.
- **Sửa lỗi an toàn có preview & backup:** `canva_auto_fix_from_comment`, `canva_execute_layout_script`, `presentation_apply_theme`, `presentation_backup`.

## 6. Validation
- Xác nhận công cụ audit không thay đổi SHA-256 của tệp `.pptx` gốc (read-only).
- Khi chạy sửa thử (`preview_mode: true`), kiểm tra trường `originalModified === false`.
- Không tự ý đánh dấu đạt chuẩn nếu `geometryFailuresCount > 0` hoặc `visualQa` báo lỗi chưa khắc phục.

## 7. Error Recovery
- **Tệp không tồn tại (`FILE_NOT_FOUND`):** Kiểm tra lại đường dẫn tuyệt đối hoặc biến môi trường `CANVA_MCP_ALLOWED_WORKSPACES`.
- **Slide quá dài (>120 từ) hoặc cỡ chữ bị ép quá nhỏ:** Đề xuất chia nhỏ bằng `presentation_duplicate_slide` + `presentation_update_element`, thay vì ép tăng cỡ chữ gây tràn khung.
- **Thiếu LibreOffice khi render PNG:** Báo rõ thiếu dependency `soffice` thay vì trả về ảnh trống hoặc giả lập kết quả visual QA pass.

## 8. Output Format
Báo cáo Markdown ngắn gọn theo cấu trúc:
- Tổng quan deck (`slideCount`, `overallStatus`, `tasteScore`, số lỗi hình học).
- Danh sách lỗi theo từng slide (`Slide N`: `shapeName`, loại lỗi `overflow`/`overlap`/`contrast`/`slop`, mức độ nghiêm trọng).
- Đề xuất thao tác sửa cụ thể hoặc đường dẫn bản xem trước (preview).

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_validate",
  "arguments": {
    "presentation_path": "./decks/quarterly_review.pptx",
    "min_body_font_pt": 11,
    "min_dense_font_pt": 9.5
  }
}
```
Sau đó gọi `canva_validate_slide_copy` cho nội dung mới trước khi chèn vào slide.
