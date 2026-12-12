---
name: canva-deck-builder
description: Build multi-slide presentations cleanly from structured outlines or raw data using the v4.0.0 Geometry Engine, 25 distinct geometric layouts, 13 Design Styles, 45 WCAG-checked palettes, and 10-point Visual QA verification.
---

# Canva Deck Builder (`canva-deck-builder`)

## 1. Mục đích (Purpose)
Điều phối quy trình dựng hoàn chỉnh một bộ thuyết trình `.pptx` chỉnh sửa được (16:9 widescreen, đối tượng OOXML gốc) từ dàn ý hoặc tệp dữ liệu có cấu trúc, đảm bảo cân bằng bố cục, cỡ chữ thích ứng theo vai trò nội dung và đã qua kiểm định trực quan.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Tạo bộ slide thuyết trình hoàn chỉnh..."*
- *"Dựng deck từ dàn ý / đề cương / báo cáo..."*
- *"Build a multi-slide presentation deck for..."*

## 3. Input Requirements
- **Bắt buộc:** Chủ đề / dàn ý các slide (`slides[]` với `layoutType` và dữ liệu tương ứng) hoặc nguồn dữ liệu thô + đường dẫn đích `presentation_path` (nếu không thiết lập `DEFAULT_PRESENTATION_PATH`).
- **Tùy chọn:** `style_id` (13 Design Styles như `corporate`, `academic-research`, `modern-minimal`, `executive-dashboard`), `palette_id` (45 bảng màu WCAG AA), `presenter` (tùy chọn — không tự ý chèn nếu người dùng không yêu cầu), `export_thumbnail` / `visual_qa_loop`.

## 4. Workflow
1. **Khám phá hệ thống thiết kế:** Đọc resource `canva-mcp://design-styles` hoặc gọi `canva_list_taste_palettes` để chọn phong cách và bảng màu có độ tương phản đạt chuẩn cho bối cảnh trình bày.
2. **Kiểm tra trùng lặp / mở tệp an toàn:** Nếu tệp `.pptx` đã tồn tại, sao lưu bằng `presentation_backup` trước khi chỉnh sửa hàng loạt; nếu tạo mới, dùng `presentation_create` hoặc `presentation_generate_from_outline`.
3. **Sinh đa slide trong một transaction (Single-Open Batch):** Dùng `presentation_generate_from_outline` để dựng tuần tự các layout chuyên biệt (Cover, Table of Contents, Section Divider, KPI Dashboard, Card Comparison, Split Architecture, Process Timeline, SWOT Matrix, Team Grid, Quote, Conclusion, References, v.v.). Bổ sung từng slide đặc thù qua `canva_add_tasteful_slide`.
4. **Kiểm tra văn bản & bố cục:** Gọi `canva_validate_slide_copy` cho nội dung chính (chặn từ sáo rỗng AI slop Anh/Việt và emoji thừa) và gọi `presentation_validate` / `canva_audit_entire_deck` để kiểm tra hình học, tràn chữ, đè hình.
5. **Kết xuất & kiểm thử trực quan:** Gọi `presentation_render_preview` hoặc `canva_export_slide_thumbnail` (`visual_qa_loop: true`) để xuất PNG thực tế (LibreOffice/PyMuPDF hoặc PowerPoint COM), tự động sửa tối đa 3 vòng nếu phát hiện tràn khung hoặc lệch tương phản.
6. **Xuất / đồng bộ (nếu yêu cầu):** Xuất PDF/PNG qua `presentation_export`; nếu cần đưa lên Canva Cloud và đã có OAuth token, gọi `canva_sync_to_cloud` với `mode: "import_new"`.

## 5. Tool Selection
- **Dựng deck nhiều slide từ dàn ý:** `presentation_generate_from_outline` (ưu tiên chính, nhanh hơn và giữ tính nhất quán toàn bộ deck).
- **Khởi tạo rỗng / mở / backup:** `presentation_create`, `presentation_open`, `presentation_backup`, `presentation_restore`.
- **Thêm / sửa slide lẻ hoặc thao tác hình khối chi tiết:** `canva_add_tasteful_slide`, `canva_add_kpi_dashboard`, `canva_add_card_comparison`, `canva_add_split_architecture`, `canva_execute_layout_script`, `presentation_update_element`.
- **Áp dụng theme toàn bộ deck:** `presentation_apply_theme`.
- **Kiểm định & xem trước:** `canva_validate_slide_copy`, `canva_audit_entire_deck`, `presentation_validate`, `presentation_render_preview`, `canva_export_slide_thumbnail`, `presentation_export`.

## 6. Validation
- Xác nhận `presentation_validate` trả về `geometryFailuresCount === 0`.
- Kiểm tra mọi giá trị số `0`, `false`, số âm không bị ghi đè thành `"N/A"` hay `"100.0%"`.
- Không tự ý gắn tên người trình bày hay tiêu đề sáo rỗng lên slide.

## 7. Error Recovery
- **Lỗi `FILE_NOT_FOUND`:** Kiểm tra đường dẫn nằm trong `CANVA_MCP_ALLOWED_WORKSPACES` (nếu được đặt), hoặc khởi tạo tệp bằng `presentation_create` trước khi thao tác sửa.
- **Cảnh báo `overflow` hoặc `overlap` sau `presentation_validate`:** Rút gọn nội dung, tách thành 2 slide bằng `canva_add_tasteful_slide`, hoặc chạy `canva_export_slide_thumbnail` với `visual_qa_loop: true` để kích hoạt vòng tự sửa hình học.
- **Lỗi `AUTH_REQUIRED` khi gọi `canva_sync_to_cloud`:** Giữ nguyên kết quả `.pptx`/`.pdf` cục bộ và hướng dẫn người dùng cấu hình `CANVA_ACCESS_TOKEN` trước khi đồng bộ cloud.
- **Lỗi ghi hỏng ngoài ý muốn:** Khôi phục bản gốc bằng `presentation_restore`.

## 8. Output Format
Trả về JSON có cấu trúc gồm:
- Đường dẫn tệp `.pptx` đầu ra và mã SHA-256 (`file:///` clickable link).
- Tổng số slide, danh sách `layoutType` đã dùng và `style_id` / `palette_id`.
- Báo cáo kiểm định `presentation_validate` & danh sách file xem trước PNG/PDF (nếu xuất).

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_generate_from_outline",
  "arguments": {
    "presentation_path": "./output/q3_architecture_review.pptx",
    "style_id": "corporate",
    "palette_id": "corporate-navy",
    "title": "Q3 Platform Architecture Review",
    "slides": [
      { "layoutType": "cover", "title": "Q3 Platform Architecture Review", "subtitle": "Latency, Cost & Reliability Metrics" },
      { "layoutType": "kpi_dashboard", "title": "Production SLO Metrics", "kpiMetrics": [
        { "label": "P99 LATENCY", "value": "42 ms", "subtext": "-18% vs Q2", "status": "success" },
        { "label": "CRITICAL INCIDENTS", "value": 0, "subtext": "Zero severity-1 outages", "status": "success" }
      ]},
      { "layoutType": "split_architecture", "title": "Before vs After Pipeline",
        "leftPanel": { "header": "Legacy Per-Slide IO", "points": [{ "title": "10 CLI Spawns", "desc": "Re-parses PPTX per slide" }] },
        "rightPanel": { "header": "v4.0 Single-Open Batch", "points": [{ "title": "1 Atomic Transaction", "desc": "Advisory lock + SHA-256 backup" }] }
      }
    ]
  }
}
```
