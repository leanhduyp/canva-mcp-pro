# Upgrade Progress (`PROGRESS.md`)

- **Branch:** `upgrade/v4.0.0` (branched from `main` @ `d39acd3`)
- **Current Version:** `3.2.0` -> **Target Version:** `4.0.0-alpha.1` (final target `4.0.0`)
- **Last Updated:** 2026-12-12

## Phase Status

| Phase | Name | Status | Verification Evidence |
| :---: | :--- | :---: | :--- |
| 0 | Full Codebase Audit | `DONE` | Audited all files, Canva `api.yml`, MCP `2026-07-28`; reproduced v3.2.0 bugs (`51d65c4`). |
| 1 | Critical Bug Fixes [P0] | `DONE` | Extracted `python/canva_mcp_engine/` (JSON stdin, zero interpolation); fixed `os` `NameError` across all 10 builders; preserved `0`/`false`/negatives; RFC-4180 quoted CSV parser; dynamic Confusion Matrix sample total; removed all hardcoded personal/clinical strings; real `preview_mode` with SHA-256 guard; atomic write + backup + lock + rollback + targeted `declarative_ops`; real LibreOffice/PyMuPDF rendering. Verified with `tsc --noEmit`, `npm test` (9/9), `pytest` (7/7), `--test` diagnostics. |
| 2 | Real Canva API Integration [P0] | `DONE` | Built `CanvaOAuthManager` (PKCE S256, timing-safe `state`, single-use refresh rotation mutex, AES-256-GCM encrypted store, `/v1/oauth/revoke` logout, scope validation), split `LiveCanvaClient` vs `MockCanvaClient`, implemented official `api.yml` endpoints (designs, pages, imports/exports + polling, binary/URL assets, folders CRUD/move, brand templates/autofills, comments/replies, `429 Retry-After`, backoff, cancellation, dedup, optimistic conflict check), upgraded `canva_sync_to_cloud` with strict `AUTH_REQUIRED` and explicit `UNSUPPORTED_CAPABILITY` for `/brand-kits`, list-all-threads, and bidirectional sync. Verified via `tsc`, `vitest` (14/14 including 5 new Phase 2 contract tests), `pytest` (7/7). |
| 3 | Presentation Rendering Engine | `DONE` | Built `core/geometry.py` (Rect grid subdivision, PIL/Unicode text measurement, automatic wrapping, dynamic role-based typography shrinking cleanly below 24pt when dense, collision/overflow/out-of-bounds/alignment tracker, content-aware pagination, rendered OOXML shape validation), `layouts/extended_layouts.py` + `phase1_layouts.py` (all 25 distinct geometric layouts with native tables, charts, pictures, and connectors), `pipeline.py` (8-stage pipeline), expanded `canva_add_tasteful_slide` + `SlideEngine`, and verified all 14 declarative operations. Verified via `tsc --noEmit`, `tsc`, `vitest` (16/16), `pytest` (11/11). |
| 4 | Professional Design System | `DONE` | Audited all 57 palettes: removed 14 failing WCAG contrast (`<3.0` accent/surface) and 1 near-duplicate (`blue-red-black`), added 3 curated palettes (`academic-ivory`, `japanese-washi`, `midnight-cyan-tech`) plus `DEPRECATED_PALETTE_ALIASES` compatibility mapping (100% of remaining 45 active palettes pass WCAG AA checks). Created `src/design/` with all 13 structured Design Styles, centralized Design Tokens (color, typography + Windows/Linux/macOS Vietnamese fallback matrix, spacing, border radius, shadow, 12-col grid, icon style, colorblind-safe chart colors, flat background, hierarchy rules), and Anti-generic Design audit + Vietnamese slop/emoji checks. Verified via `tsc`, `vitest` (20/20), `pytest` (12/12). |
| 5 | Data Science Presentation Engine | `DONE` | Built `python/canva_mcp_engine/datascience/` (`loader.py` read-only CSV/JSON/XLSX/Parquet/Markdown + Vietnamese comma-decimal support + SHA-256 verification; `analyzer.py` exact mean/SD/Pearson r/OLS linregress/confusion-matrix/ROC/PR/time-series with strict non-fabrication guards refusing fake ROC/p-values/models; `charts.py` high-DPI Matplotlib scientific plots; `deck_planner.py` end-to-end multi-slide deck generation). Upgraded `canva_generate_deck_from_data` + `SlideEngine.generateDataScienceDeck`. Verified via `tsc`, `vitest` (21/21), `pytest` (15/15). |
| 6 | Visual Feedback Loop | `DONE` | Built cross-platform PPTX -> PDF -> PNG renderer (`render/renderer.py`: Windows PowerPoint COM optional + LibreOffice headless fallback, PyMuPDF/pdftoppm, single-pass `render_all_slides` + labeled contact sheet), 10-point visual QA (`render/visual_qa.py`: file existence, PNG integrity, dimensions, blank slide pixel-std check, text overflow, shape overlap, out-of-bounds, WCAG contrast, missing fonts, quality report), and max-3-round automatic geometric/contrast/font repair loop (`render_and_verify_with_feedback`). Wired into `canva_export_slide_thumbnail` + `SlideEngine`. Verified via `tsc`, `vitest` (21/21), `pytest` (18/18, 0 warnings). |
| 7 | MCP Architecture | `IN_PROGRESS` | |
| 8 | Security and Privacy | `PENDING` | |
| 9 | Real Automated Testing | `PENDING` | |
| 10 | Performance and Scalability | `PENDING` | |
| 11 | Packaging and Deployment | `PENDING` | |
| 12 | Agent Skills | `PENDING` | |
| 13 | Real Demonstration | `PENDING` | |
| 14 | Documentation | `PENDING` | |
