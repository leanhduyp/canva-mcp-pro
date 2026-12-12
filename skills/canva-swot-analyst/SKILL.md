---
name: canva-swot-analyst
description: Structure strategic SWOT (Strengths, Weaknesses, Opportunities, Threats) data into a clean 2x2 vector matrix slide with adaptive bullet sizing and clear strategic takeaway.
---

# Canva SWOT Strategic Analyst (`canva-swot-analyst`)

## 1. Mục đích (Purpose)
Tổ chức thông tin phân tích chiến lược thành ma trận SWOT 2x2 cân xứng bằng các khối vector và hệ màu ngữ nghĩa rõ ràng (tối đa 4 ý mỗi góc, tự động điều chỉnh cỡ chữ tránh tràn hộp), kèm thông điệp hành động ở chân slide.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Phân tích SWOT cho dự án / sản phẩm / kế hoạch này..."*
- *"Tạo slide ma trận điểm mạnh, điểm yếu, cơ hội, thách thức..."*
- *"Chuyển bảng CSV/JSON SWOT thành slide PPTX."*

## 3. Input Requirements
- **Bắt buộc:** Dữ liệu cho đủ 4 nhóm `strengths`, `weaknesses`, `opportunities`, `threats` (mỗi nhóm 1–4 ý ngắn gọn, súc tích), hoặc tệp/chuỗi CSV/JSON có cột phân loại SWOT.
- **Tùy chọn:** `title`, `subtitle_context`, `bottom_takeaway`, `palette_id`, `slide_number`, `presentation_path`, `presenter`.

## 4. Workflow
1. **Cô đọng nội dung từng góc SWOT:** Mỗi mục giữ trong 8–18 từ, ưu tiên nêu sự kiện/số liệu cụ thể thay vì nhận định mơ hồ hoặc từ khóa AI slop.
2. **Kiểm tra văn phong:** Chạy `canva_validate_slide_copy` để loại bỏ sáo ngữ và giữ tổng số từ trên slide trong ngưỡng dễ đọc.
3. **Dựng ma trận 2x2:**
   - Dùng `canva_generate_deck_from_data` (`layout_preference: "swot_matrix"`) nếu đầu vào là CSV hoặc JSON thô.
   - Dùng `canva_add_swot_matrix` (hoặc `presentation_generate_from_outline` với `layoutType: "swot_matrix"`) khi đã có 4 mảng nội dung rõ ràng.
4. **Kiểm tra hình học & render xem trước:** Gọi `presentation_validate` và `presentation_render_preview` để xác nhận không có bullet nào tràn viền hoặc bị cắt chữ.

## 5. Tool Selection
- **Tạo slide SWOT trực tiếp:** `canva_add_swot_matrix`.
- **Parse CSV/JSON SWOT:** `canva_generate_deck_from_data` (`layout_preference: "swot_matrix"`).
- **Kiểm tra văn phong & trực quan:** `canva_validate_slide_copy`, `presentation_validate`, `presentation_render_preview`.

## 6. Validation
- Xác nhận cả 4 góc (`S`, `W`, `O`, `T`) đều có ít nhất 1 mục hợp lệ và không vượt quá 4 mục mỗi góc.
- Kiểm tra `geometryFailuresCount === 0` từ `presentation_validate`.
- Đảm bảo hỗ trợ dấu tiếng Việt đầy đủ khi render qua font stack cross-platform (`Be Vietnam Pro` / `Noto Sans` / `DejaVu Sans`).

## 7. Error Recovery
- **Danh sách quá 4 ý / góc hoặc câu quá dài:** Rút gọn thành 3–4 ý chính xác hoặc tách chi tiết sang slide tiếp theo bằng `split_architecture`.
- **CSV sai tên cột nên không tự nhận diện SWOT:** Truyền rõ `layout_preference: "swot_matrix"` và dùng cột chuẩn `Category,Item`.
- **Lỗi tràn chữ trên PNG render:** Rút ngắn ý và chạy lại `canva_export_slide_thumbnail` với `visual_qa_loop: true`.

## 8. Output Format
JSON phản hồi xác nhận `layoutType: "swot_matrix"`, `tasteScore`, `presentationPath` (`file:///`) và ảnh xem trước `.png` (nếu bật `export_thumbnail`).

## 9. Ví dụ thực tế
```json
{
  "tool": "canva_add_swot_matrix",
  "arguments": {
    "presentation_path": "./strategy/cloud_migration_swot.pptx",
    "slide_number": 3,
    "title": "Cloud Platform Migration — SWOT Matrix",
    "palette_id": "cool-white-slate",
    "strengths": [
      "Modular stateless services already containerized",
      "Automated test suite covers 86% of core API handlers"
    ],
    "weaknesses": [
      "Legacy batch reporting depends on local file locks",
      "Only 2 engineers trained on Kubernetes observability"
    ],
    "opportunities": [
      "Managed Postgres cuts weekly maintenance by ~6 hours",
      "Multi-region failover unblocks enterprise SLA contracts"
    ],
    "threats": [
      "Egress fees spike if uncompressed exports double",
      "Third-party OAuth rate limits during batch syncs"
    ],
    "bottom_takeaway": "Prioritize stateless API migration first while refactoring local lock dependencies.",
    "export_thumbnail": true
  }
}
```
