---
name: presentation-visual-review
description: Render PPTX slides via PowerPoint COM or LibreOffice + PyMuPDF, run the 10-point Visual QA check, apply up to 3 automatic repair rounds, and flag unresolved issues accurately.
---

# Presentation Visual Review & QA Loop (`presentation-visual-review`)

## 1. Mục đích (Purpose)
Thực thi kiểm tra trực quan dựa trên hình ảnh render thực tế của từng slide (tồn tại tệp, chuẩn PNG, độ phân giải, slide trống, tràn chữ, đè hình, vượt lề slide, độ tương phản WCAG, thiếu font, báo cáo chất lượng 10 điểm) và chạy vòng tự sửa bố cục tối đa 3 lần khi cần thiết.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Xuất ảnh các slide và kiểm tra xem có bị tràn chữ hay đè hình không..."*
- *"Chạy visual QA và tự sửa lỗi căn lề trên deck này..."*
- *"Render PNG contact sheet and inspect slide layout quality."*

## 3. Input Requirements
- **Bắt buộc:** `presentation_path` (`.pptx` tồn tại trên đĩa).
- **Tùy chọn:** `slide_number` (nếu kiểm tra 1 slide cụ thể), `output_dir` / `contact_sheet_path`, `width` / `height` (mặc định `1920x1080` hoặc `1280x720` để tiết kiệm thời gian), `visual_qa_loop` (`true` để cho phép sửa tự động; `false` để chỉ đọc/kiểm tra), `include_base64` (mặc định `false` để tiết kiệm token).

## 4. Workflow
1. **Sao lưu an toàn trước khi sửa (nếu bật auto-repair):** Nếu `visual_qa_loop: true`, gọi `presentation_backup` trước để lưu bản chụp SHA-256 gốc.
2. **Render & chạy 10-check QA theo slide hoặc toàn deck:**
   - Khi kiểm tra toàn bộ deck: gọi `presentation_export` (`format: "png_all"`, kèm `contact_sheet_path`) để xuất tất cả slide chỉ trong **1 lần khởi động LibreOffice**.
   - Khi kiểm tra/sửa sâu từng trang có lỗi: gọi `canva_export_slide_thumbnail` với `visual_qa_loop: true` (hoặc `presentation_render_preview` ở chế độ xem trước không ghi đè file).
3. **Đọc ảnh & báo cáo QA:** Kiểm tra trực tiếp file `.png` / `contact_sheet.png` kết hợp với JSON `checks` (`fileExists`, `validImage`, `dimensions`, `blankSlide`, `textOverflow`, `shapeOverlap`, `outOfBounds`, `contrast`, `missingFont`, `qualityReport`).
4. **Sửa nốt lỗi tồn đọng (nếu sau 3 vòng vẫn còn cảnh báo):** Sử dụng `presentation_get_slide` (`detail_level: "detailed"`) để lấy `shapeName` bị lệch, rồi gọi `presentation_update_element` hoặc `canva_execute_layout_script` điều chỉnh tọa độ/kích thước hoặc rút gọn text; sau đó render lại để xác minh lần cuối.

## 5. Tool Selection
- **Sao lưu trước khi chạy auto-repair:** `presentation_backup` / `presentation_restore`.
- **Render nhanh 1 trang để xem (read-only):** `presentation_render_preview` (`include_base64: false`).
- **Render + 10-check QA + tối đa 3 vòng tự sửa:** `canva_export_slide_thumbnail` (`visual_qa_loop: true`).
- **Render toàn deck + tạo contact sheet 1 lượt:** `presentation_export` (`format: "png_all"`).
- **Can thiệp chỉnh xác vị trí/kích thước từng shape:** `presentation_get_slide`, `presentation_update_element`, `canva_execute_layout_script`.

## 6. Validation
- Tuyệt đối không dùng ảnh placeholder hoặc giả báo đạt khi không tìm thấy LibreOffice / PowerPoint.
- Xác nhận mọi tiêu chí đều đạt hoặc báo rõ danh sách `warnings[]` nếu sau 3 vòng tự sửa vẫn còn vấn đề vượt ngưỡng.
- Kiểm tra file `contact_sheet.png` và các slide có mật độ chữ/bảng cao bằng mắt (hoặc `validImage` + `blankSlide: passed`).

## 7. Error Recovery
- **Thiếu `soffice` (LibreOffice) hoặc PyMuPDF/Poppler:** Trả lỗi cấu hình rõ ràng và gợi ý chạy `npm run diagnose` để kiểm tra môi trường render.
- **Vòng tự sửa giảm font nhưng nội dung vẫn tràn lề:** Tách slide quá tải bằng `presentation_duplicate_slide` + `presentation_delete_slide` phần thừa hoặc rút gọn câu.
- **Auto-repair thay đổi giao diện ngoài ý muốn:** Khôi phục ngay bản gốc với `presentation_restore`.

## 8. Output Format
Báo cáo rõ ràng theo từng slide gồm trạng thái 10 phép kiểm tra, số vòng tự sửa đã chạy (`roundsExecuted`), liên kết tới `slide_*.png` / `contact_sheet.png`, và danh sách lỗi còn lại (nếu có).

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_export",
  "arguments": {
    "presentation_path": "./demos/demo1.pptx",
    "format": "png_all",
    "output_path": "./demos/demo1_pngs",
    "contact_sheet_path": "./demos/demo1_contact_sheet.png",
    "width": 1280,
    "height": 720
  }
}
```
Với slide có cảnh báo sau khi xem `contact_sheet.png`, gọi `canva_export_slide_thumbnail` với `slide_number` và `visual_qa_loop: true`.
