---
name: presentation-storytelling
description: Architect persuasive, non-repetitive presentation narratives using diverse slide structures, clear section transitions, single-message-per-slide discipline, and executive takeaways.
---

# Presentation Storytelling Architect (`presentation-storytelling`)

## 1. Mục đích (Purpose)
Thiết kế mạch kể chuyện (narrative arc) mạch lạc cho bài thuyết trình kinh doanh, gọi vốn hoặc báo cáo điều hành: tránh tình trạng mọi slide đều dùng chung một mẫu lặp nhàm chán, mỗi slide chỉ truyền đạt một thông điệp hành động rõ ràng (Action Title), không chứa từ ngữ sáo rỗng.

## 2. Điều kiện sử dụng (Triggers)
Kích hoạt khi người dùng yêu cầu:
- *"Xây dựng mạch nội dung thuyết phục cho bài thuyết trình gọi vốn / trình bày ban giám đốc..."*
- *"Chuyển đống ghi chú rời rạc này thành cốt truyện slide hấp dẫn..."*
- *"Structure a compelling narrative deck from these notes."*

## 3. Input Requirements
- **Bắt buộc:** Mục tiêu người nghe (khán giả mục tiêu là ai, quyết định họ cần đưa ra là gì), các luận điểm & số liệu thô có sẵn, và `presentation_path`.
- **Tùy chọn:** Phong cách thiết kế `style_id` (`startup-pitch`, `executive-dashboard`, `modern-minimal`, `editorial`, `japanese-minimalism`), `palette_id`, số slide mong muốn.

## 4. Workflow
1. **Xây dựng khung trần thuật 4 hồi (Situation -> Tension -> Resolution -> Next Step):** Phân bổ mục đích rõ ràng cho từng slide trước khi chọn layout (không nhồi 2 thông điệp vào 1 trang).
2. **Đa dạng hóa nhịp điệu bố cục (Layout Cadence):** Tránh dùng 1 layout lặp liên tiếp; kết hợp tự nhiên giữa `cover`, `section_divider`, `quote`, `kpi_dashboard`, `split_architecture`, `process_timeline`, `card_comparison`, `swot_matrix`, `team_grid`, `conclusion`.
3. **Viết tiêu đề kết luận (Action Titles) & kiểm tra Anti-Slop:** Biến tiêu đề danh từ chung chung (*"Dữ liệu Q3"*) thành tiêu đề kết luận gắn số liệu thật (*"Tỷ lệ chuyển đổi tăng từ 2.1% lên 3.4% sau tối ưu bước thanh toán"*). Chạy `canva_validate_slide_copy` để loại bỏ toàn bộ sáo ngữ và emoji thừa.
4. **Dựng deck & sắp xếp lại thứ tự khi cần:** Sinh bộ slide bằng `presentation_generate_from_outline`; nếu cần đảo nhịp trình bày, dùng `presentation_move_slide` hoặc `presentation_list_slides`.

## 5. Tool Selection
- **Sinh deck hoàn chỉnh theo cấu trúc đa layout:** `presentation_generate_from_outline`.
- **Kiểm tra văn phong & câu chữ (Anti-Slop):** `canva_validate_slide_copy`, `canva_audit_entire_deck`.
- **Sắp xếp lại nhịp trình bày:** `presentation_list_slides`, `presentation_move_slide`, `presentation_duplicate_slide`, `presentation_delete_slide`.
- **Xem trước nhịp hình ảnh toàn bộ bộ slide:** `presentation_export` (`format: "png_all"`, `contact_sheet_path`).

## 6. Validation
- Xác nhận có ít nhất 4 loại layout khác nhau trong deck từ 6 slide trở lên.
- Xác nhận điểm `tasteScore` trung bình cao, không vi phạm lỗi từ sáo rỗng hay lặp cấu trúc quá nhiều slide liên tiếp.
- Kiểm tra `presentation_validate` không có lỗi tràn chữ hay đè hình.

## 7. Error Recovery
- **Slide bị nhồi quá 1 ý chính:** Dùng `presentation_duplicate_slide` + `presentation_update_element` tách thành 2 slide có nhịp thoáng (1 slide `quote` hoặc `kpi_dashboard` nối tiếp 1 slide `split_architecture`).
- **Tiêu đề dài tràn khung trên top bar:** Chuyển phần giải thích phụ vào `subtitleContext` hoặc `bottomTakeaway`, giữ tiêu đề chính <= 10–12 từ.

## 8. Output Format
Cung cấp bảng tóm tắt **Storyboard** (`Slide # | Narrative Role | Layout Type | Key Message`) kèm đường dẫn `.pptx` và `contact_sheet.png`.

## 9. Ví dụ thực tế
```json
{
  "tool": "presentation_generate_from_outline",
  "arguments": {
    "presentation_path": "./decks/board_narrative.pptx",
    "style_id": "startup-pitch",
    "palette_id": "white-signal-red",
    "slides": [
      { "layoutType": "cover", "title": "Onboarding Drop-Off Recovery Plan", "subtitle": "Q1 Product Operations Proposal" },
      { "layoutType": "problem_statement", "title": "62% of Trial Users Stall Before Step 3", "problem": "Account verification takes 4 manual steps.", "impact": "Support queue rises 18% during Monday peaks." },
      { "layoutType": "process_timeline", "title": "Three-Phase Rollout Over 6 Weeks", "steps": [
        { "stepNumber": "W1-2", "label": "Single-Form Sign-Up", "description": "Reduce required fields from 9 to 3" },
        { "stepNumber": "W3-4", "label": "Async Verification", "description": "Allow read-only trial before KYC completes", "isHero": true },
        { "stepNumber": "W5-6", "label": "Cohort Evaluation", "description": "Measure 14-day activation delta vs control" }
      ]},
      { "layoutType": "conclusion", "title": "Requested Decision & Success Guardrail", "takeaways": [
        "Approve 2 backend sprints to ship async verification behind a feature flag.",
        "Halt rollout automatically if error rate exceeds 0.5% over 24 hours."
      ]}
    ]
  }
}
```
