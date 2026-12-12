---
name: canva-kpi-dashboard
description: Build executive KPI & performance dashboard slides preserving exact numeric values (0, false, negatives, N/A), clean visual hierarchy, and optional diagnostic analysis boxes.
---

# Canva KPI & Metrics Dashboard (`canva-kpi-dashboard`)

## 1. Mục đích (Purpose)
Biến đổi các chỉ số đo lường kinh doanh, vận hành hoặc kỹ thuật thành slide Dashboard trực quan (2–4 thẻ chỉ số lớn + 0–2 hộp phân tích ngữ cảnh), bảo toàn tuyệt đối tính toàn vẹn số liệu (`0`, `false`, số âm, `null` -> `N/A`).

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Tạo slide KPI dashboard từ các chỉ số sau..."*
- *"Hiển thị số liệu doanh thu, lỗi hệ thống, SLA, latency..."*
- *"Chuyển bảng CSV chỉ số 1 trang thành slide KPI."*

## 3. Input Requirements
- **Bắt buộc:** `title` và danh sách 2–4 `kpi_metrics` (mỗi phần tử gồm `label`, `value` là số hoặc chuỗi chính xác, `subtext`, `status`: `"normal" | "success" | "warning" | "danger"`), hoặc chuỗi/tệp dữ liệu CSV/JSON cho `canva_generate_deck_from_data`.
- **Tùy chọn:** `diagnostic_boxes` (tối đa 2 hộp, dựa hoàn toàn trên nhận định có căn cứ từ dữ liệu đầu vào), `subtitle_context`, `bottom_takeaway`, `palette_id` (`corporate-navy`, `white-link-blue`, `emerald-executive`, `midnight-cyan-tech`), `presenter`.

## 4. Workflow
1. **Kiểm tra toàn vẹn dữ liệu đầu vào:** Xác nhận mọi trường số (`0`, `-12.5`, `false`) được truyền nguyên bản dưới dạng số/chuỗi, trường thiếu được gắn `"N/A"` rõ ràng thay vì bị điền số mặc định. Không tự bịa thêm độ chính xác hay kết luận không có trong nguồn dữ liệu.
2. **Chọn bảng màu phù hợp:** Dùng `canva_list_taste_palettes` nếu cần chọn palette sáng (cho in ấn/báo cáo) hoặc tối (cho trình chiếu).
3. **Dựng slide:**
   - Nếu có dữ liệu JSON/CSV có cấu trúc sẵn KPI -> gọi `canva_generate_deck_from_data` với `layout_preference: "kpi_dashboard"` (có thể thử với `preview_mode: true` trước).
   - Nếu đã chuẩn hóa mảng `kpi_metrics` -> gọi trực tiếp `canva_add_kpi_dashboard` (hoặc `canva_add_tasteful_slide` với `layout_type: "kpi_dashboard"`).
4. **Kiểm định & xem trước:** Gọi `presentation_render_preview` hoặc bật `export_thumbnail: true` để kiểm tra không tràn số liệu dài trong thẻ KPI.

## 5. Tool Selection
- **Sinh trực tiếp từ schema KPI:** `canva_add_kpi_dashboard`.
- **Sinh từ CSV/JSON 1 slide:** `canva_generate_deck_from_data` (`layout_preference: "kpi_dashboard"`).
- **Nhúng trong deck nhiều slide:** `presentation_generate_from_outline` (`layoutType: "kpi_dashboard"`).
- **Chỉnh sửa một thẻ số liệu về sau:** `presentation_update_element` hoặc `canva_execute_layout_script`.

## 6. Validation
- Khẳng định giá trị `0` vẫn hiển thị là `"0"` (không bị falsy-fallback thành `"100.0%"` hay trống).
- Mọi nhãn đơn vị (`ms`, `%`, `VND`, `USD`) đi kèm số liệu phải thống nhất với nguồn dữ liệu.
- Chạy `presentation_validate` xác nhận `overflowCount === 0` và `overlapCount === 0`.

## 7. Error Recovery
- **Thiếu chỉ số hoặc số lượng < 2 hoặc > 4:** Nhóm bớt chỉ số phụ vào `diagnostic_boxes`, hoặc tách sang slide thứ 2 bằng `canva_add_kpi_dashboard`.
- **Chuỗi giá trị KPI quá dài bị xuống dòng xấu:** Viết ngắn giá trị chính trong `value` (vd: `"1.24M"` hoặc `"0"`) và đặt giải thích/đơn vị đầy đủ ở `subtext`.
- **Sửa đè nhầm tệp:** Phục hồi từ bản sao lưu tự động bằng `presentation_restore`.

## 8. Output Format
JSON kết quả từ tool kèm `slideNumber`, `paletteApplied`, `copyAudit`, `sha256` (nếu qua `preview_mode`) và liên kết `file:///` tới `.pptx` + ảnh preview `.png`.

## 9. Ví dụ thực tế
```json
{
  "tool": "canva_add_kpi_dashboard",
  "arguments": {
    "presentation_path": "./reports/ops_q4.pptx",
    "slide_number": 2,
    "title": "Q4 System Reliability Summary",
    "subtitle_context": "Production API gateway telemetry (Oct–Dec)",
    "palette_id": "corporate-navy",
    "kpi_metrics": [
      { "label": "UPTIME SLA", "value": "99.96%", "subtext": "Target >= 99.90%", "status": "success" },
      { "label": "SEV-1 OUTAGES", "value": 0, "subtext": "Zero critical downtime events", "status": "success" },
      { "label": "ERROR BUDGET BURN", "value": "-4.2%", "subtext": "Improved vs Q3 baseline", "status": "normal" },
      { "label": "OPEN P1 BUGS", "value": "N/A", "subtext": "Pending final security triage", "status": "warning" }
    ],
    "export_thumbnail": true
  }
}
```
