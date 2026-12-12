# Canva MCP Pro v4.0.0 — Upgrade Plan (`docs/UPGRADE_PLAN.md`)

This upgrade plan sequences all 14 phases from P0 correctness/safety to P3 packaging/docs, matching the execution strategy in the engineering brief.

## Priority & Phase Sequence

### P0 — Correctness, Data Integrity, File Safety, Real Testing Foundation
- **Phase 1: Critical Bug Fixes**
  - Extract inline Python strings out of `src/engine/slide-engine.ts` into a modular Python package (`python/canva_mcp_engine/`) invoked via JSON stdin / temp JSON data files (zero string interpolation).
  - Fix `os` NameError across all 10 existing slide builders (`buildKpiDashboard`, `buildComparisonMatrix`, `buildSplitArchitecture`, `buildPipelineSlide`, `buildConfusionMatrix`, `buildNativeChart`, `buildProcessTimeline`, `buildSwotMatrix`, `buildTeamGrid`, `buildCoverSlide`).
  - Eliminate falsy `||` data-corruption bugs (`value: 0`, `false`, negative numbers preserved via `??` and explicit checks).
  - Remove fabricated ML metrics, clinical insights, Decision Tree fallbacks, `"TEST SET - 10,000 MẪU"`, and compute Confusion Matrix totals dynamically when counts are numeric.
  - Remove all personal hardcoded strings (`Lê Anh Duy`, `C:/Users/mrduy/...`, `DAHaKPDSZSI`, `Bao_Cao_Chu_De11.pptx`, `Ke_Hoach_AI_Agent_Enterprise_2026.pptx`, personal email, personal Antigravity path).
  - Implement true `preview_mode` (isolated preview dir, zero original writes, zero Canva mutations, diff/plan returned, verified via SHA-256).
  - Implement atomic PPTX writing, automatic pre-write backup, transaction rollback, per-file locking, and targeted element updates without wiping unrelated slide shapes.

### P1 — Canva Integration, Rendering, Layout Engine
- **Phase 2: Real Canva Connect REST API v1 Integration**
  - Implement full OAuth 2.0 Authorization Code + PKCE (`S256`), `state` CSRF verification, refresh token rotation (single-use lineage safety), token expiry tracking, encrypted/permission-locked local token store (`0600`), scope validation, and `/oauth/revoke` logout.
  - Split `LiveCanvaClient` and `MockCanvaClient` cleanly. Without credentials, local tools work and cloud tools return structured `AUTH_REQUIRED` (no fake IDs, URLs, or success).
  - Align every endpoint to official Canva OpenAPI `api.yml`: Designs + Pages, Exports + polling, Imports + URL Imports + polling, Binary Asset Uploads (`application/octet-stream` + `Asset-Upload-Metadata`) + URL Asset Uploads + polling, Folders, Brand Templates + Dataset + Autofill + polling, Comments (create thread, get thread, list/create replies).
  - Fix `canva_sync_to_cloud` to validate `.pptx` existence/format/size, import via `POST /v1/imports`, poll job, verify created design ID/URL/page count, and explicitly return `UNSUPPORTED_CAPABILITY` for two-way sync or updating existing Canva designs in place.
  - Handle pagination (`continuation`), `429` + `Retry-After`, exponential backoff, timeouts, `AbortSignal` cancellation, HTTP/OAuth error mapping, and idempotency/deduplication.
- **Phase 3: Presentation Rendering Engine**
  - Layered pipeline: `Structured Content -> Data Validation -> Layout Planner -> Geometry Engine -> Style Engine -> PPTX Renderer -> Visual Validator -> Export`.
  - Implement and test all 25 distinct geometric layouts (`01` Cover through `25` Technical Architecture).
  - Build Geometry Engine (grid positioning, dynamic spacing, text wrapping/measurement, bounding boxes, collision & overflow detection, safe margins, role-based typography, content-aware slide splitting).
  - Use native PowerPoint objects (textboxes, shapes, tables, charts, connectors, diagrams).
  - Implement real `canva_execute_layout_script` declarative engine supporting all 14 operations (`add_textbox`, `add_shape`, `add_card`, `add_metric`, `add_chart`, `add_table`, `add_image`, `add_connector`, `set_palette`, `set_font`, `move_element`, `resize_element`, `update_text`, `delete_element`), validated on output `.pptx`.

### P2 — Design Quality, Data Science, Visual Loop, MCP & Security
- **Phase 4: Professional Design System**
  - 13 structured Design Styles (`Academic Research` through `Premium Dark`).
  - Centralized Design Tokens + audit/fix of all 57 palettes (eliminate duplicates / low-contrast pairs below WCAG thresholds).
  - Cross-platform Vietnamese typography fallback (`Windows`, `Linux`, `macOS`) and anti-generic design rules.
- **Phase 5: Data Science Presentation Engine**
  - Support CSV (RFC 4180 compliant with quoted commas), JSON, XLSX, Parquet, Markdown tables, and structured statistical objects.
  - Generate multi-slide analytical presentations (`dataset overview`, `descriptive stats`, `missing values`, `correlation matrix`, `distribution`, `scatter`, `regression`, `classification report`, `confusion matrix`, `ROC curve`, `PR curve`, `feature importance`, `model comparison`, `training history`, `time series`).
  - Strict scientific honesty: never fabricate training metrics, ROC curves, or p-values; warn when data is insufficient; support Vietnamese number formatting and preserve units/sources.
- **Phase 6: Visual Feedback Loop**
  - Real slide rendering: Windows (PowerPoint COM if available -> LibreOffice headless fallback), Linux/Docker (LibreOffice headless -> PDF -> PyMuPDF/Poppler), macOS (LibreOffice). Zero blank placeholder images.
  - 10 post-render quality checks (existence, image validity, dimensions, blank slide, text overflow, shape overlap, out-of-bounds, contrast, missing fonts, QA report) + up to 3 auto-repair iterations.
- **Phase 7: MCP Architecture Standardization**
  - Conform to MCP Spec `2026-07-28` (and `2025-11-25` compat via SDK 2.4.0): `inputSchema`, `outputSchema`, `structuredContent`, error responses, annotations, cancellation, progress reporting, capability negotiation (`tools`, `resources`, `prompts`).
  - Keep 21 backward-compatible `canva_*` tools + add 16 `presentation_*` tools (`create`, `open`, `list_slides`, `get_slide`, `duplicate_slide`, `move_slide`, `delete_slide`, `update_element`, `apply_theme`, `generate_from_outline`, `generate_from_dataset`, `render_preview`, `validate`, `export`, `backup`, `restore`).
  - Token-efficient responses (pagination, verbosity modes, file URI/path instead of full base64 unless requested).
- **Phase 8: Security & Privacy**
  - Disable arbitrary script execution by default; remove reliance on regex blocklists as a sandbox; enforce workspace path bounds, session isolation, resource quotas, `finally` cleanup, secret-free child env, strict untrusted Canva input/comment handling, configurable PII redaction, and `SECURITY.md` + Threat Model (without unverified compliance claims).
- **Phase 12: Agent Skills**
  - Upgrade existing 4 skills and add 6 new skills (`academic-presentation`, `data-science-presentation`, `research-paper-to-slides`, `presentation-visual-review`, `presentation-storytelling`, `presentation-redesign`), using verified v4.0.0 tool names.

### P3 — Testing, Performance, Demos, Packaging, Documentation
- **Phase 9: Real Automated Testing**
  - Replace fake `scripts/run_evals.js` with `Vitest` (TypeScript) + `Pytest` (Python) + MCP Client SDK integration tests + contract-based Canva HTTP mocks + visual regression tests.
  - Implement all 12 test groups and 16 mandatory regression tests; enforce `>= 85%` core coverage and real non-zero exit codes on failure.
- **Phase 10: Performance & Scalability**
  - Batch slide generation (single-open deck session), process pooling/single Python invocation for multi-slide builds, startup/render/memory/file-size benchmarks before vs after optimization (`docs/BENCHMARK.md`).
- **Phase 13: Real Demonstration**
  - Generate, render, and visually inspect 3 full decks: Demo 1 (ML Classification 15 slides), Demo 2 (Business Performance 10 slides, explicitly labeled synthetic data), Demo 3 (Vietnamese Academic Research 20 slides), complete with PPTX, PDF, per-slide PNGs, contact sheets, input data, scripts, and validation reports.
- **Phase 11 & 14: Packaging, Deployment & Documentation**
  - Finalize `npm` scripts (`lint`, `typecheck`, `build`, `test`, `test:integration`, `test:e2e`, `test:visual`, `benchmark`, `diagnose`, `package:mcpb`), hardened Docker & Compose, `.mcpb` bundle verification, client configs for verified clients, CI workflow, and all 13 documentation files (`README.md`, `README.vi.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/*`).
