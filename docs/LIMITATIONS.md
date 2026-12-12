# Known Limitations & Scope Boundaries (`canva-mcp-pro` v4.0.0)

This document records technical boundaries observed in `canva-mcp-pro` v4.0.0 so integrators know what is supported, what requires external tooling, and what cannot be guaranteed.

---

## 1. Canva Connect API v1 Limitations
- **No In-Place Cloud Slide Editing / Bidirectional Sync:** The official Canva Connect REST API v1 (`api.yml`) supports creating new designs via `POST /v1/imports` (e.g., uploading a `.pptx`), reading metadata (`GET /v1/designs/{id}`), reading pages (`GET /v1/designs/{id}/pages`), and exporting (`POST /v1/exports`). It does **not** expose endpoints to edit textboxes, shapes, or charts inside an existing Canva Cloud design or pull canvas edits back into lossless `.pptx` shapes (`update_existing` and `two_way_sync` return `UNSUPPORTED_CAPABILITY`).
- **No `/v1/brand-kits` Endpoint:** Canva REST API v1 does not provide a public `/v1/brand-kits` read endpoint; `canva_sync_brand_kit` returns `UNSUPPORTED_CAPABILITY`.
- **No List-All-Comments Without `thread_id`:** `GET /v1/designs/{designId}/comments/{threadId}` requires a known thread ID.
- **Brand Templates & Autofill Plan Gate:** `/v1/brand-templates` and `/v1/autofills` require Canva Enterprise/Teams eligibility per Canva documentation.
- **Unverified Against Live Production Canva Account:** All Canva client behaviors were tested against official OpenAPI schema HTTP contracts via mocks; live network execution against `api.canva.com` awaits user OAuth credentials.

---

## 2. Slide Rendering & Visual Fidelity
- **Cross-Engine Kerning & Font Differences:** Local visual rendering uses **LibreOffice Impress** headless (or optional PowerPoint COM on Windows) -> PDF -> PyMuPDF/Poppler. Minor line-wrapping, shadow intensity, and chart tick spacing differences can still appear when opening the same `.pptx` in Microsoft PowerPoint desktop vs LibreOffice.
- **Not "Pixel-Perfect":** Geometry validation (`GeometryEngine` + 10-check `visual_qa.py`) eliminates measurable box overlaps, out-of-bounds shapes, empty slides, and heuristic wrap overflows, rather than claiming pixel-identical rendering across PowerPoint, Keynote, Google Slides, and Canva web editor.
- **Visual Auto-Repair Loop Cap:** Automatic layout adjustment executes at most **3 iterations**; extremely dense user text (>150 words inside a compact zone) still requires manual splitting or `presentation_duplicate_slide`.

---

## 3. Data Science & Statistical Computation Boundaries
- **Intentional Non-Fabrication:** If input lacks continuous prediction probabilities (`y_score`), ROC and Precision-Recall curves are skipped with explicit warnings. Single-class subsets or zero-variance columns refuse correlation and OLS regression p-values.
- **Descriptive Scope Only:** Automated correlation matrices (`Pearson r`) and OLS linear fits describe sample statistics without implying causal inference or clinical validity.

---

## 4. Security & Sandboxing Boundaries
- **Not an OS Micro-VM:** `CANVA_MCP_EXECUTION_MODE=declarative_json_only` disables arbitrary Python/JavaScript script execution by default. If a developer explicitly enables `unsafe_dev_script`, `execFile` runs under Node/Python host privileges with a 500ms timeout (not hardware virtualization).
- **Regex PII Masking Limits:** Default PII/credential masking handles structured tokens, emails, IPv4s, DB URIs, phone numbers, CCCD, and MST patterns, but cannot exhaustively detect arbitrary unstructured personal names in free-form prose.

---

## 5. Host Verification Gaps in Current Environment
- **Docker Build/Run:** `Dockerfile`, `.dockerignore`, and `docker-compose.prod.yml` pass `docker compose config --quiet` syntax validation, but `docker build` / container execution was not run locally because the Windows Docker Desktop daemon was inactive during verification.
- **macOS Execution:** Cross-platform path/font logic handles macOS (`Darwin`) paths and fallbacks, but automated tests in this release ran on `Windows x64`; macOS/Linux hosts remain target CI environments (`ubuntu-latest` workflow configured in `.github/workflows/ci.yml`).
