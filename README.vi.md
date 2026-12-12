# Canva MCP Pro (v4.0.0) — Tài liệu Tiếng Việt

> **English:** See [README.md](README.md).

**Canva MCP Pro** là máy chủ [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) mã nguồn mở kết hợp công cụ **dựng bài thuyết trình `.pptx` & Khoa học Dữ liệu cục bộ (`python-pptx`)** (`25` bố cục hình học, `13` phong cách thiết kế, `45` bảng màu đạt chuẩn tương phản WCAG AA, vòng lặp kiểm định trực quan LibreOffice/PyMuPDF) với **tích hợp Canva Connect REST API v1** (OAuth 2.0 PKCE, import/export, bình luận, quản lý asset).

---

## Bảng Trạng thái Tính năng Thực tế

| Tính năng | Trạng thái | Ghi chú & Giới hạn |
| :--- | :---: | :--- |
| Sinh tệp `.pptx` cục bộ (`25` layout, `14` thao tác khai báo, `16` tool `presentation_*`) | **Stable** | Chạy offline qua `python-pptx`, khóa tệp `.lock`, ghi nguyên tử, sao lưu SHA-256 |
| Dựng đa slide trong 1 giao dịch (`build_batch`) & tự chia trang | **Stable** | Bảo toàn tuyệt đối `0`, `false`, số âm và `null -> N/A` |
| Tự động thuyết trình Khoa học Dữ liệu (`CSV`, `JSON`, `XLSX`, `Parquet`, `Markdown`) | **Stable** | Tính toán công thức chính xác, đồ thị Matplotlib 200 DPI; từ chối bịa ROC/p-value |
| Hệ thống thiết kế (`13` Design Styles, `45` bảng màu, kiểm tra font tiếng Việt) | **Stable** | Hỗ trợ alias cho các palette v3 đã loại bỏ do thiếu tương phản |
| Render LibreOffice -> PDF -> PNG & 10 bước Visual QA (tối đa 3 vòng tự sửa) | **Beta** | Cần LibreOffice (`soffice`) + PyMuPDF hoặc Poppler (`pdftoppm`) |
| Render fallback qua PowerPoint COM trên Windows | **Experimental** | Tùy chọn khi máy Windows có Microsoft PowerPoint + `comtypes`/`pywin32` |
| Canva OAuth 2.0 PKCE (`S256`), Import (`POST /v1/imports`), Export, Assets, Folders, Comments | **Requires Canva Auth** | Cần tài khoản & ứng dụng Canva thực; kiểm thử hợp đồng qua mock dựa trên `api.yml` |
| Brand Templates & Autofill | **Requires Specific Canva Plan** | Yêu cầu gói Canva hỗ trợ Brand Templates API |
| Sửa trực tiếp từng slide trong design Canva có sẵn / Đồng bộ 2 chiều | **Not Supported** | Canva REST API v1 không hỗ trợ sửa slide trực tiếp -> trả về `UNSUPPORTED_CAPABILITY` |
| Lấy Brand Kit (`/v1/brand-kits`) hoặc liệt kê mọi thread comment thiếu `thread_id` | **Not Supported** | Endpoint không tồn tại trong đặc tả Canva REST API v1 -> trả về `UNSUPPORTED_CAPABILITY` |

---

## Hướng dẫn Cài đặt Nhanh

```bash
git clone https://github.com/leanhduyp/canva-mcp-pro.git
cd canva-mcp-pro

npm ci
python -m pip install -r requirements.txt
npm run build
npm run diagnose
```

> **Lưu ý Windows PowerShell:** Nếu PowerShell chặn `npm.ps1`, dùng `npm.cmd` và `npx.cmd`.

Xem cấu hình chi tiết cho **Antigravity**, **Claude Desktop**, **Cursor**, **VS Code** và **Codex** tại [docs/INSTALLATION.md](docs/INSTALLATION.md).

---

## 3 Bộ Thuyết trình Demo Thực tế (`demos/`)

1. [`demos/demo1_ml_classification/`](demos/demo1_ml_classification/): **15 slide** báo cáo phân loại học máy trên dữ liệu chuẩn `sklearn.datasets.load_wine()` (`178` mẫu), đạt `15/15` kiểm định trực quan.
2. [`demos/demo2_business_dashboard/`](demos/demo2_business_dashboard/): **10 slide** KPI dashboard kinh doanh giả lập (ghi nhãn `[SYNTHETIC DEMO DATA]` rõ ràng), chứng minh giữ nguyên số `0`, `-4.1%` và `N/A`, đạt `10/10` kiểm định trực quan.
3. [`demos/demo3_vietnamese_research/`](demos/demo3_vietnamese_research/): **20 slide** báo cáo nghiên cứu khoa học hoàn toàn bằng tiếng Việt, đạt `20/20` kiểm định trực quan.

---

## Tài liệu Tham khảo Liên quan

- [docs/API_REFERENCE.md](docs/API_REFERENCE.md) — Đặc tả 37 tool MCP, 4 resource và 2 prompt
- [docs/CANVA_SETUP.md](docs/CANVA_SETUP.md) — Cấu hình OAuth 2.0 PKCE & quyền hạn API Canva
- [docs/TEST_REPORT.md](docs/TEST_REPORT.md) — Kết quả kiểm thử tự động & độ phủ mã nguồn thực tế
- [docs/BENCHMARK.md](docs/BENCHMARK.md) — Đo đạc hiệu năng trước & sau tối ưu
- [docs/LIMITATIONS.md](docs/LIMITATIONS.md) — Các giới hạn kỹ thuật và tính năng chưa hỗ trợ
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) — Khắc phục sự cố thường gặp
- [SECURITY.md](SECURITY.md) — Mô hình mối đe dọa (STRIDE) & phòng vệ bảo mật
