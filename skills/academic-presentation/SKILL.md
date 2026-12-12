---
name: academic-presentation
description: Design structured university, thesis, defense, and academic conference decks with formal Vietnamese/English typography, citations, methodology layouts, and strict anti-fabrication rules.
---

# Academic Presentation Architect (`academic-presentation`)

## 1. Mục đích (Purpose)
Xây dựng bài thuyết trình nghiên cứu học thuật, bảo vệ khóa luận, hội thảo khoa học hoặc báo cáo đề tài bằng tiếng Việt hoặc tiếng Anh với cấu trúc chuẩn mực, hệ typography trang nhã (`academic-research`, `academic-ivory`), tách bạch giả thuyết – phương pháp – kết quả – hạn chế – tài liệu tham khảo.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Làm slide bảo vệ khóa luận / luận văn / nghiên cứu khoa học..."*
- *"Tạo bài thuyết trình báo cáo hội nghị học thuật..."*
- *"Build a thesis defense or seminar slide deck."*

## 3. Input Requirements
- **Bắt buộc:** Đề tài nghiên cứu, câu hỏi nghiên cứu / vấn đề đặt ra, phương pháp thực hiện, dữ liệu/kết quả đo thực tế, hạn chế nghiên cứu và danh sách tài liệu tham khảo từ người dùng.
- **Tùy chọn:** Ngôn ngữ (`vi`/`en`), `style_id` (`academic-research`, `editorial`, `swiss-typography`), `palette_id` (`academic-ivory`, `corporate-navy`, `cool-white-slate`), tên tác giả/hội đồng (chỉ điền nếu người dùng cung cấp).

## 4. Workflow
1. **Chuẩn hóa dàn ý học thuật:** Sắp xếp mạch trình bày rõ ràng theo trình tự: `cover` -> `table_of_contents` -> `problem_statement` -> `research_methodology` -> `dataset_overview` -> `model_comparison` / `results_and_discussion` -> `conclusion` (nêu rõ hạn chế nghiên cứu) -> `references`.
2. **Kiểm tra nguồn trích dẫn & dữ liệu:** Bảo toàn tuyệt đối đơn vị đo, kích thước mẫu thực tế, chỉ số thống kê đúng từ nguồn gốc; nghiêm cấm suy diễn p-value hay kết luận ngoài phạm vi dữ liệu.
3. **Kiểm định tiếng Việt & nội dung:** Dùng `canva_validate_slide_copy` để loại bỏ ngôn ngữ tiếp thị sáo rỗng; đặt `style_id: "academic-research"` và bảng màu `academic-ivory` qua `presentation_generate_from_outline`.
4. **Kiểm định hình học & xuất xem trước toàn bộ:** Chạy `presentation_validate` và `presentation_export` (`format: "png_all"`, kèm `contact_sheet_path`) để rà soát lỗi dấu tiếng Việt, cắt chữ hoặc tràn bảng trích dẫn.

## 5. Tool Selection
- **Dựng deck học thuật hoàn chỉnh:** `presentation_generate_from_outline` (hỗ trợ đầy đủ layout `problem_statement`, `research_methodology`, `dataset_overview`, `results_and_discussion`, `conclusion`, `references`).
- **Tích hợp biểu đồ / ma trận nhầm lẫn từ dữ liệu:** `presentation_generate_from_dataset` hoặc `canva_generate_deck_from_data`.
- **Áp dụng theme chuẩn học thuật:** `presentation_apply_theme`.
- **Kiểm định & xuất xem trước:** `canva_validate_slide_copy`, `presentation_validate`, `presentation_export`, `presentation_render_preview`.

## 6. Validation
- Mọi trích dẫn trong slide `references` khớp với các slide nội dung và có đủ năm/tác giả/nguồn.
- `presentation_validate` trả về `geometryFailuresCount === 0` và không cảnh báo thiếu glyph font tiếng Việt.
- Có ít nhất một phần nêu rõ hạn chế hoặc phạm vi áp dụng của kết quả nghiên cứu.

## 7. Error Recovery
- **Danh sách tài liệu tham khảo dài vượt quá 1 slide:** Chia nhỏ danh mục sang slide `references` tiếp theo bằng `canva_add_tasteful_slide` (`layout_type: "references"`).
- **Bảng số liệu mật độ cao bị ép cỡ chữ quá nhỏ:** Chuyển sang `exploratory_data_analysis` hoặc tách thành 2 slide qua `presentation_duplicate_slide` + `presentation_update_element`.
- **Lỗi font tiếng Việt khi render trên Linux:** Gọi `presentation_apply_theme` chuyển sang font hỗ trợ Unicode đầy đủ như `DejaVu Sans` hoặc `Noto Sans`.

## 8. Output Format
Trả về đường dẫn tệp `.pptx`, báo cáo `presentation_validate` (`slideCount`, `geometryFailuresCount`, `audit`), file PDF/PNG xem trước và danh sách các điểm dữ liệu chưa đủ (nếu có).

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_generate_from_outline",
  "arguments": {
    "presentation_path": "./decks/academic_defense_vi.pptx",
    "style_id": "academic-research",
    "palette_id": "academic-ivory",
    "slides": [
      { "layoutType": "cover", "title": "Đánh giá mô hình phân loại văn bản tiếng Việt", "subtitle": "Báo cáo chuyên đề nghiên cứu khoa học" },
      { "layoutType": "problem_statement", "title": "Bài toán & Khoảng trống nghiên cứu", "problem": "Dữ liệu gán nhãn miền hẹp bị mất cân bằng 1:8.", "impact": "F1-score lớp thiểu số giảm mạnh khi triển khai thực tế." },
      { "layoutType": "research_methodology", "title": "Phương pháp thực nghiệm", "steps": [
        { "title": "Tiền xử lý", "desc": "Chuẩn hóa Unicode NFC và tách từ." },
        { "title": "Kiểm chứng chéo", "desc": "5-fold Stratified K-Fold trên cùng tập chia." }
      ]},
      { "layoutType": "references", "title": "Tài liệu tham khảo", "references": [
        "[1] Nguyen et al. (2020). PhoBERT: Pre-trained language models for Vietnamese. Findings of EMNLP.",
        "[2] Pedregosa et al. (2011). Scikit-learn: Machine Learning in Python. JMLR 12."
      ]}
    ]
  }
}
```
