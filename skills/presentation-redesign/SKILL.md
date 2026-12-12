---
name: presentation-redesign
description: Audit, modernize, and safely refactor an existing PPTX deck (theme, typography, WCAG palette, targeted layout fixes) with backups, preview diffs, and zero accidental data loss.
---

# Presentation Redesign & Refactoring (`presentation-redesign`)

## 1. Mục đích (Purpose)
Cải tạo và nâng cấp giao diện một tệp `.pptx` có sẵn (đồng bộ bảng màu đạt chuẩn tương phản WCAG, đổi bộ font hỗ trợ đa nền tảng, sửa từng thành phần bị lệch/tràn, thay bố cục cho các trang rối chữ) mà vẫn giữ nguyên 100% nội dung gốc trên các slide không sửa và có khả năng rollback tức thì.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Làm đẹp lại bộ slide cũ này giúp tôi (đổi màu, font, chỉnh slide bị lệch)..."*
- *"Redesign this existing PPTX file to dark theme / corporate minimal without losing data."*
- *"Refactor slide 4 & 7 typography and colors safely."*

## 3. Input Requirements
- **Bắt buộc:** Đường dẫn tệp `.pptx` hiện có (`presentation_path`) và mục tiêu cải tạo (đổi style/palette, sửa slide nào, giữ gì).
- **Tùy chọn:** `style_id` / `palette_id` đích, `font_name`, danh sách `slide_numbers[]`, `preview_mode` (khuyên dùng cho vòng thử nghiệm đầu).

## 4. Workflow
1. **Chụp ảnh hiện trạng & Sao lưu bắt buộc:**
   - Gọi `presentation_open` và `presentation_list_slides` (`detail_level: "standard"`) để kiểm kê số slide, tiêu đề và các thành phần có biểu đồ/bảng/ảnh.
   - Gọi `presentation_backup` để lưu ảnh chụp bản gốc (có SHA-256).
2. **Đánh giá hiện trạng:** Chạy `presentation_validate` / `canva_audit_entire_deck` để phát hiện slide vi phạm độ tương phản, thiếu font hoặc tràn khung.
3. **Thử nghiệm an toàn (Preview First) & Áp dụng từng bước:**
   - Áp dụng bảng màu & font đồng bộ bằng `presentation_apply_theme` (chỉ lên `slide_numbers[]` được yêu cầu, hoặc toàn deck).
   - Chỉnh sửa chính xác từng phần tử bằng `presentation_update_element` hoặc `canva_execute_layout_script` (thử với `preview_mode: true` để kiểm tra ảnh render trước khi đụng file chính, đảm bảo không xóa nhầm các shape khác trên slide).
   - Với slide bố cục quá cũ/rối không có biểu đồ phức tạp, có thể dựng lại bằng `canva_add_tasteful_slide` trên số trang mục tiêu.
4. **Đối chiếu trước & sau:** Xuất ảnh bằng `presentation_render_preview` hoặc `presentation_export` (`format: "png_all"`) và chạy `presentation_validate` xác nhận không phát sinh lỗi tràn mới.

## 5. Tool Selection
- **Kiểm kê & sao lưu gốc:** `presentation_open`, `presentation_list_slides`, `presentation_get_slide`, `presentation_backup`, `presentation_restore`.
- **Đánh giá lỗi hiện hữu:** `presentation_validate`, `canva_audit_entire_deck`.
- **Đổi theme / màu / font an toàn:** `presentation_apply_theme`, `canva_list_taste_palettes`.
- **Chỉnh sửa cục bộ không xóa nhầm shape khác:** `presentation_update_element`, `canva_execute_layout_script` (`preview_mode: true` trước, sau đó `false`).
- **Tạo lại riêng từng slide hoặc thêm/xóa trang:** `canva_add_tasteful_slide`, `presentation_duplicate_slide`, `presentation_delete_slide`.

## 6. Validation
- Xác nhận SHA-256 tệp backup khớp hoàn toàn bản gốc trước khi chỉnh sửa.
- Kiểm tra mọi slide không nằm trong phạm vi sửa vẫn giữ nguyên shape và văn bản gốc (`target slide isolation`).
- `presentation_validate` sau cải tạo có điểm số và `geometryFailuresCount` cải thiện hoặc đạt `0` lỗi.

## 7. Error Recovery
- **Màu mới làm mờ chữ hoặc biểu đồ bị chìm nền:** Chạy `presentation_apply_theme` với bảng màu tương phản cao hơn (`academic-ivory` hoặc `premium-dark`) hoặc hoàn tác ngay với `presentation_restore`.
- **Chỉnh tọa độ làm shape che lấp shape khác:** Dùng `presentation_get_slide` xem lại tọa độ `boundsInches` của các shape lân cận và sửa bằng `presentation_update_element`.

## 8. Output Format
Báo cáo cải tạo gồm: đường dẫn tệp backup SHA-256, danh sách thay đổi đã áp dụng theo từng `slideNumber`, kết quả `presentation_validate` sau sửa, và ảnh PNG xem trước các trang đã cải tạo.

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_backup",
  "arguments": {
    "presentation_path": "./client_decks/legacy_report.pptx",
    "backup_path": "./client_decks/legacy_report.backup.pptx"
  }
}
```
Tiếp theo:
```json
{
  "tool": "presentation_apply_theme",
  "arguments": {
    "presentation_path": "./client_decks/legacy_report.pptx",
    "style_id": "modern-minimal",
    "palette_id": "cool-white-slate",
    "font_name": "Segoe UI",
    "slide_numbers": [1, 2, 3, 4]
  }
}
```
