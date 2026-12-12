# Engineering Task Checklist (`TASKS.md`)

## Phase 0 — Audit (Completed)
- [x] Inspect entire repo structure & GitHub tags/releases (`v3.2.0` tag on `main`, `v3.1.0` latest GitHub release)
- [x] Run baseline diagnostics (`--test`) and baseline `run_evals.js`
- [x] Reproduce SlideEngine `NameError: name 'os' is not defined` across 8/10 methods
- [x] Reproduce `declarative_json` no-op, `preview_mode` lack of guard, falsy `0`, CSV comma split, mock cloud success
- [x] Read official Canva REST API v1 OpenAPI spec (`api.yml`) & OAuth/Scopes docs
- [x] Read official MCP `2026-07-28` specification & inspect `@modelcontextprotocol/server@2.4.0`
- [x] Create `upgrade/v4.0.0` branch and write `docs/AUDIT.md`, `docs/ARCHITECTURE.md`, `docs/UPGRADE_PLAN.md`, `docs/TEST_MATRIX.md`

## Phase 1 — Critical Bug Fixes [P0] (Completed)
- [x] Build modular Python engine `python/canva_mcp_engine/` receiving JSON via stdin/temp file (no code interpolation)
- [x] Fix all 10 existing `SlideEngine` builders (`buildKpiDashboard`, `buildComparisonMatrix`, `buildSplitArchitecture`, `buildPipelineSlide`, `buildConfusionMatrix`, `buildNativeChart`, `buildProcessTimeline`, `buildSwotMatrix`, `buildTeamGrid`, `buildCoverSlide`)
- [x] Fix data integrity: preserve `0`, `false`, negative numbers; distinguish `null`/`undefined`/`""`; remove auto-added ML metrics/clinical claims/Decision Tree fallback/`TEST SET - 10,000 MẪU`; compute Confusion Matrix total from TP+TN+FP+FN when numeric
- [x] Remove all hardcoded personal name (`Lê Anh Duy`), local paths (`C:/Users/mrduy/...`), demo Canva IDs (`DAHaKPDSZSI`), default slides 16/18, clinical/AI content, personal email, Antigravity brain path; isolate optional demo presets
- [x] Implement real `preview_mode` (write only to temp preview, zero original mutations, zero Canva writes, return diff/plan)
- [x] Implement atomic write, backup-before-overwrite, transaction rollback, per-deck file lock, targeted shape updates
- [x] Add Phase 1 real tests (Vitest 9/9 + Pytest 7/7) and commit Phase 1

## Phase 2 — Real Canva API Integration [P0] (Completed)
- [x] OAuth 2.0 Authorization Code + PKCE (`S256`), `state`, refresh rotation, expiry, secure token store, revocation, scope checks
- [x] Split `LiveCanvaClient` vs `MockCanvaClient`; return `AUTH_REQUIRED` without token
- [x] Implement real Canva REST API v1 endpoints + async polling + pagination + `429 Retry-After` + backoff + timeout + cancellation + dedup
- [x] Upgrade `canva_sync_to_cloud` using Design Import (`POST /v1/imports`) + explicit `UNSUPPORTED_CAPABILITY` for two-way edit / nonexistent endpoints
- [x] Contract & error handling tests in Vitest (`tests/phase2-canva.test.ts` 5/5 passed)

## Phase 3 — Presentation Rendering Engine (Completed)
- [x] Build `GeometryEngine` (`grid_columns`, `grid_rows`, `grid_matrix`, text wrapping/measurement, `fit_font_size`, collision/overflow/OOB/alignment `LayoutRectTracker`, `plan_paginated_chunks`, `validate_rendered_slide_shapes`)
- [x] Implement 8-stage pipeline (`pipeline.py`: Content -> Validation -> Planner -> Geometry -> Style -> PPTX -> Validator -> Export)
- [x] Implement all 25 distinct geometric layouts (`01`..`25` + native tables/charts/connectors/aspect-fitted pictures)
- [x] Verify all 14 `declarative_ops` and expose all 25 layouts in `canva_add_tasteful_slide` (`tests/python/test_phase3_engine.py` 4/4 passed, `tests/phase3-layouts.test.ts` 2/2 passed)

## Phase 4 — Professional Design System (Completed)
- [x] Audit all 57 palettes; remove 14 low-contrast + 1 near-duplicate palette; verify 100% WCAG AA pass across all remaining palettes (`45` total) with deprecated alias resolution
- [x] Implement 13 Design Styles & centralized Design Tokens (`src/design/tokens.ts`, `src/design/styles.ts`) + cross-platform Vietnamese fallback verification (`check_vietnamese_font_support`)
- [x] Implement Anti-generic Design checker & Vietnamese + English AI slop/emoji validation (`src/design/anti-generic.ts`, `src/taste/taste-rules.ts`)
- [x] Verified via Vitest (`tests/phase4-design.test.ts` 4/4) & Pytest (`tests/python/test_phase4_typography.py` 1/1)

## Phase 5 — Data Science Presentation Engine (Completed)
- [x] Multi-format read-only loader (CSV, JSON, XLSX, Parquet, Markdown, Statistical JSON) + Vietnamese number formatting & input SHA-256 verification
- [x] Exact computations (overview, descriptive stats, missing values, correlation, distribution, OLS regression/scatter, confusion matrix, ROC/PR curves, feature importance, model comparison, training history, time series) with strict refusal to fabricate ROC/p-values/metrics
- [x] Upgrade `canva_generate_deck_from_data` to build true multi-slide Data Science decks while preserving backward compatibility (`tests/python/test_phase5_datascience.py` 3/3, `tests/phase5-datascience.test.ts` 1/1)

## Phase 6 — Visual Feedback Loop (Completed)
- [x] Cross-platform real rendering (Windows PowerPoint COM optional + LibreOffice fallback, Linux/macOS LibreOffice + PyMuPDF/Poppler) + single-pass multi-slide PDF/PNG/contact-sheet renderer
- [x] Implement 10 post-render visual QA checks (`fileExists`, `validImage`, `dimensions`, `blankSlide`, `textOverflow`, `shapeOverlap`, `outOfBounds`, `contrast`, `missingFont`, `qualityReport`)
- [x] Implement max-3-round auto-repair + re-render verification loop (`tests/python/test_phase6_visual_qa.py` 3/3 passed with zero warnings)

## Phase 7 — MCP Architecture (Completed)
- [x] Standardize all tools with `inputSchema`, `outputSchema`, `structuredContent`, error codes, annotations, `AbortSignal` cancellation, and `notifications/progress`
- [x] Preserve 21 `canva_*` tools + implement all 16 `presentation_*` tools (`create`, `open`, `list_slides`, `get_slide`, `duplicate_slide`, `move_slide`, `delete_slide`, `update_element`, `apply_theme`, `generate_from_outline`, `generate_from_dataset`, `render_preview`, `validate`, `export`, `backup`, `restore`)
- [x] Add MCP Resources (`palettes`, `design-styles`, `layouts`, `capabilities`) & Prompts + token-saving pagination/verbosity & default path-only previews (`tests/phase7-mcp-protocol.test.ts` via `@modelcontextprotocol/client` 2/2 passed)

## Phase 8 — Security and Privacy (Completed)
- [x] Arbitrary script execution disabled by default (`CANVA_MCP_EXECUTION_MODE=declarative_json_only`) without regex blocklist claims
- [x] Enforce workspace path containment (`CANVA_MCP_ALLOWED_WORKSPACES` + symlink realpath check), size limit, per-session temp isolation, and `finally` cleanup
- [x] Treat external Canva comments (`thread_id`) strictly as untrusted data (zero auto-execution); mask secrets/PII via `sanitizeOutputText`
- [x] Remove unverified GDPR/SOC2/Zero-RCE marketing claims; create `SECURITY.md` with STRIDE threat model (`tests/phase8-security.test.ts` 5/5 passed)

## Phase 9 & Phase 10 — Real Automated Testing & Performance (Completed)
- [x] Phase 3: 25 distinct layouts + Geometry Engine + Native PPTX objects + real 14 declarative layout ops
- [x] Phase 4: 13 Design Styles + Design Tokens + audit/fix 57 palettes + Vietnamese cross-platform font stack
- [x] Phase 5: Data Science Engine (CSV/JSON/XLSX/Parquet/Markdown -> multi-slide decks & scientific charts)
- [x] Phase 6: Visual Feedback Loop (LibreOffice/PyMuPDF/COM + 10 checks + 3-round auto-fix)
- [x] Phase 7: MCP 2026-07-28 standardization (`outputSchema`, `structuredContent`, resources, prompts, 16 `presentation_*` tools)
- [x] Phase 8: Security & Privacy review + `SECURITY.md` + threat model
- [x] Phase 9: Real full test suite (Vitest 31/31 `86.34%` lines, Pytest 25/25 `87.7%` statements; zero fake pass counters)
- [x] Phase 10: Batch single-open optimization, `os.scandir` font scan (`46x` speedup), reproducible `scripts/benchmark.mjs`, and `docs/BENCHMARK.md`
- [x] Phase 11: Build/lint/typecheck/Docker/MCPB/CI + dependency & script packaging
- [x] Phase 12: 10 Agent Skills (`canva-*` 4 upgraded + 6 new v4.0.0 skills + `skills.json` verified)
- [x] Phase 13: 3 real verified demos (15/10/20 slides, PPTX/PDF/PNG/contact sheets/data/scripts/QA reports + visual inspection fixes)
- [x] Phase 14: All 13 documentation files updated honestly without marketing exaggerations
