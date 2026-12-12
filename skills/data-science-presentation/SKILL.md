---
name: data-science-presentation
description: Convert CSV, JSON, XLSX, Parquet, Markdown, or statistical results into verified multi-slide Data Science decks with exact formulas, 200-DPI scientific charts, and strict non-fabrication guards.
---

# Data Science Presentation Engine (`data-science-presentation`)

## 1. Mục đích (Purpose)
Chuyển đổi tự động dữ liệu bảng hoặc kết quả huấn luyện có cấu trúc thành bộ thuyết trình Khoa học Dữ liệu hoàn chỉnh (Dataset Overview, Thống kê mô tả, Missing Values, Tương quan, Phân phối, Hồi quy OLS, Confusion Matrix, ROC/PR curve khi đủ dữ liệu, Feature Importance, So sánh mô hình, Chuỗi thời gian) mà không làm biến đổi tệp nguồn hay tự bịa số liệu.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Phân tích tệp CSV / Excel / Parquet / JSON này thành bộ slide báo cáo..."*
- *"Tạo presentation cho kết quả phân loại / hồi quy / EDA..."*
- *"Generate a multi-slide Data Science deck from dataset..."*

## 3. Input Requirements
- **Bắt buộc:** Đường dẫn tệp dữ liệu (`.csv`, `.tsv`, `.json`, `.xlsx`, `.parquet`, `.md`) hoặc chuỗi dữ liệu hợp lệ + `presentation_path`.
- **Tùy chọn:** `target_column`, `prediction_column`, `score_column` (xác suất liên tục để vẽ ROC/PR), `date_column`, `x_column`, `y_column`, `sheet_name` (cho Excel), `locale` (`"en"` hoặc `"vi"` cho dấu phẩy thập phân), `source_label`, `units` (bản đồ đơn vị đo theo cột), `analyses[]`, `max_slides`.

## 4. Workflow
1. **Xác định nguồn & chế độ đọc chỉ đọc (Read-Only):** Cung cấp `source_label` và `units` đầy đủ cho công cụ để giữ nguyên ngữ cảnh đo lường. Hệ thống sẽ tính SHA-256 trước và sau khi đọc để đảm bảo dữ liệu gốc không đổi.
2. **Lập kế hoạch các phân tích hợp lệ:** Truyền rõ `target_column` / `prediction_column` / `score_column` / `date_column` nếu bộ dữ liệu có; nếu chỉ có nhãn cứng 0/1 mà không có xác suất liên tục, chấp nhận cảnh báo bỏ qua ROC curve (không ép vẽ ROC giả).
3. **Sinh bộ slide Khoa học Dữ liệu:** Gọi `presentation_generate_from_dataset` (hoặc `canva_generate_deck_from_data` với `multi_slide: true`). Hệ thống tự sinh biểu đồ Matplotlib sắc nét và nhúng vào các layout chuẩn khoa học.
4. **Kiểm tra cảnh báo dữ liệu & hình học:** Đọc trường `warnings[]` và `datascience` trong kết quả JSON; chạy `presentation_validate` và `presentation_export` (`format: "png_all"`, kèm `contact_sheet_path`) để kiểm tra mọi đồ thị và bảng số liệu.

## 5. Tool Selection
- **Công cụ chính cho toàn bộ deck Khoa học Dữ liệu:** `presentation_generate_from_dataset` (có `progressToken`, `style_id`, `max_slides`).
- **Biến thể 1-slide hoặc multi-slide tương thích cũ:** `canva_generate_deck_from_data`.
- **Bổ sung / chỉnh sửa từng trang biểu đồ hoặc Confusion Matrix riêng:** `canva_add_tasteful_slide` (`layout_type: "confusion_matrix"`, `"native_chart"`, `"feature_importance"`, `"model_comparison"`).
- **Kiểm tra & xuất xem trước:** `presentation_validate`, `presentation_export`, `presentation_render_preview`.

## 6. Validation
- Xác nhận giá trị `0`, `false`, số âm và giá trị khuyết (`missing count`) được bảo toàn nguyên vẹn.
- Mọi chỉ số (tổng mẫu Confusion Matrix, mean, SD, Pearson $r$, hồi quy OLS, ROC AUC) phải khớp công thức trên tập dữ liệu thực.
- Xác minh không tự thêm p-value khi cột bất biến hoặc thiếu giả định; mọi cảnh báo thiếu dữ liệu phải được truyền nguyên văn cho người dùng.

## 7. Error Recovery
- **Định dạng số tiếng Việt (vd `"1.234,56"`) bị hiểu nhầm thành chuỗi:** Truyền `locale: "vi"` để kích hoạt parser số thập phân dấu phẩy.
- **CSV chứa dấu phẩy trong ngoặc kép hoặc file Excel nhiều sheet:** Chỉ định rõ `sheet_name` (cho `.xlsx`) và kiểm tra tính hợp lệ RFC-4180; không cắt tách thủ công bằng `split(",")`.
- **Dữ liệu quá ít nên không vẽ được ROC/Correlation:** Báo cáo trung thực nội dung `warnings[]` và chỉ giữ các slide có đủ cơ sở dữ liệu.

## 8. Output Format
Trả về JSON tổng hợp `plannedSlideCount`, `datascience` (thống kê đã tính, tên biểu đồ đã sinh, `sourceSha256Before`), `warnings[]`, đường dẫn tệp `.pptx` và ảnh contact sheet `.png`.

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_generate_from_dataset",
  "arguments": {
    "presentation_path": "./reports/credit_risk_eda.pptx",
    "data_source": "./data/validation_predictions.csv",
    "source_format": "csv",
    "source_label": "Holdout Validation Split (CSV)",
    "units": { "income": "VND/month", "debt_ratio": "ratio" },
    "target_column": "actual_default",
    "prediction_column": "pred_default",
    "score_column": "pred_probability",
    "style_id": "scientific",
    "palette_id": "data-viz-slate",
    "max_slides": 15
  }
}
```
