---
name: research-paper-to-slides
description: Distill academic papers, technical RFCs, or research manuscripts into structured presentation decks mapping abstract, gaps, methodology, experiments, limitations, and exact references.
---

# Research Paper to Slides (`research-paper-to-slides`)

## 1. Mục đích (Purpose)
Chuyển thể bài báo khoa học, pre-print, luận văn hoặc báo cáo kỹ thuật dài thành bộ thuyết trình cô đọng 12–20 slide dễ theo dõi tại buổi seminar hoặc hội nghị, luôn giữ tính trung thực với số liệu, giả định và hạn chế được công bố trong bài gốc.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Tóm tắt bài báo khoa học / PDF / markdown này thành slide thuyết trình..."*
- *"Chuyển nội dung nghiên cứu sau thành 15 slide seminar..."*
- *"Turn this research paper into a presentation deck."*

## 3. Input Requirements
- **Bắt buộc:** Toàn văn hoặc tóm tắt có cấu trúc của bài nghiên cứu (bối cảnh, phương pháp, bảng thực nghiệm, hình ảnh/biểu đồ nếu có, kết luận, trích dẫn) + `presentation_path`.
- **Tùy chọn:** Thời lượng trình bày mục tiêu (quy đổi 10–25 slide), ngôn ngữ đầu ra (`vi`/`en`), `style_id` (`academic-research`, `swiss-typography`, `clean-white`), `palette_id`.

## 4. Workflow
1. **Trích xuất cấu trúc luận cứ (Claim Extraction):** Tách bài báo thành 6 cụm cốt lõi: (a) Motivation & Gap, (b) Problem Formulation, (c) Architecture / Methodology, (d) Experimental Setup & Datasets, (e) Quantitative Results & Ablations, (f) Limitations & Conclusion + References. Không tự suy diễn số liệu mà bài gốc không nêu.
2. **Ánh xạ bố cục đa dạng (Anti-Monotony Mapping):** Phối hợp luân phiên giữa `cover`, `table_of_contents`, `problem_statement`, `split_architecture` / `technical_architecture`, `pipeline_flow`, `exploratory_data_analysis` / `dataset_overview`, `model_comparison`, `native_chart`, `results_and_discussion`, `quote` (lời phát biểu/định lý nổi bật), `conclusion`, `references`.
3. **Kiểm tra mật độ văn bản & sinh deck hàng loạt:** Rút gọn mỗi slide xuống <= 90–110 từ cốt lõi bằng `canva_validate_slide_copy`; dựng deck một lần với `presentation_generate_from_outline`.
4. **Kiểm định trực quan & điều chỉnh:** Chạy `presentation_validate` + `presentation_export` (`format: "png_all"`) và `presentation_update_element` nếu cần cân chỉnh kích thước hoặc chữ.

## 5. Tool Selection
- **Tạo toàn deck từ dàn ý bài báo:** `presentation_generate_from_outline`.
- **Nếu có tệp CSV/JSON bảng thực nghiệm từ bài báo:** `presentation_generate_from_dataset` hoặc `canva_add_tasteful_slide` (`model_comparison`, `native_chart`, `confusion_matrix`).
- **Kiểm tra văn phong & tính súc tích:** `canva_validate_slide_copy`.
- **Hậu kỳ & xuất bản:** `presentation_validate`, `presentation_move_slide`, `presentation_update_element`, `presentation_export`.

## 6. Validation
- Mọi bảng so sánh baseline/ablation giữ nguyên đúng giá trị và đơn vị bài gốc (không điền `100.0%` hay số liệu khuyết).
- Không sử dụng cùng 1 bố cục cho >2 slide liên tiếp nếu nội dung thuộc các loại khác nhau.
- `presentation_validate` đạt 0 lỗi tràn chữ (`overflowCount === 0`) và 0 đè hình ngoài chủ đích (`overlapCount === 0`).

## 7. Error Recovery
- **Slide kết quả có quá nhiều dòng so sánh (>5 mô hình):** Tách thành 2 slide `model_comparison` hoặc chuyển thành biểu đồ `native_chart` để dễ nhìn hơn.
- **Công thức hoặc thuật ngữ tiếng Anh dài làm tràn thẻ:** Đặt thuật ngữ ngắn ở tiêu đề thẻ và diễn giải ở phần mô tả chi tiết bên dưới.
- **Cần chèn ảnh sơ đồ từ bài báo gốc:** Dùng layout `image_and_caption` hoặc `full_width_image` qua `canva_add_tasteful_slide` hoặc thao tác `add_image` trong `canva_execute_layout_script`.

## 8. Output Format
Tệp `.pptx` + PDF + liên kết ảnh `contact_sheet.png`, kèm bảng ánh xạ từng phần bài báo -> số slide tương ứng.

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_generate_from_outline",
  "arguments": {
    "presentation_path": "./seminars/rag_eval_summary.pptx",
    "style_id": "academic-research",
    "palette_id": "white-link-blue",
    "slides": [
      { "layoutType": "cover", "title": "Paper Review: Faithfulness in Retrieval-Augmented Generation", "subtitle": "Journal Club Seminar" },
      { "layoutType": "table_of_contents", "title": "Agenda", "items": ["1. Motivation & Claim", "2. Evaluation Protocol", "3. Benchmark Table", "4. Limitations"] },
      { "layoutType": "model_comparison", "title": "Reported Faithfulness Scores Across Tested Settings", "columns": [
        { "badge": "No Retrieval", "valScore": "0.61", "desc": "Baseline from Table 2" },
        { "badge": "Dense + Rerank", "valScore": "0.84", "desc": "Reported best setting", "isHero": true }
      ]},
      { "layoutType": "conclusion", "title": "Key Findings & Paper Limitations", "takeaways": [
        "Reranking improves citation grounding by +0.23 on the evaluated benchmark.",
        "Author-noted limitation: evaluation is restricted to English Wikipedia queries."
      ]}
    ]
  }
}
```
