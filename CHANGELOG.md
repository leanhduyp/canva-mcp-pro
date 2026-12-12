# Changelog

All notable changes to `canva-mcp-pro` are documented in this file.

## [4.0.0] — 2026-12-12

### Critical Bug Fixes (P0)
- **Modularized Python Presentation Engine (`python/canva_mcp_engine/`):** Eliminated TypeScript string interpolation and fixed `NameError: name 'os' is not defined` across slide builders (`buildKpiDashboard`, `buildComparisonMatrix`, `buildSplitArchitecture`, `buildPipelineSlide`, `buildConfusionMatrix`, `buildNativeChart`, `buildProcessTimeline`, `buildSwotMatrix`, `buildTeamGrid`, `buildCoverSlide`). All payloads now pass as validated JSON via `stdin`.
- **Data Integrity & Non-Fabrication:** Replaced falsy `||` operators with strict nullish/presence checks so `0`, `false`, and negative metrics are never replaced with `"100.0%"` or `"N/A"`. Removed auto-injected ML metrics, hardcoded personal identity strings (`Lê Anh Duy`, local workspace paths), sample Canva IDs, and clinical statements. Confusion Matrix automatically computes exact total sample count (`TP + TN + FP + FN`).
- **Real `preview_mode`:** `preview_mode: true` clones target files into isolated temporary session storage, skips Canva Cloud writes, and returns before/after SHA-256 checksums proving original files remain unmodified.
- **File Safety:** Added advisory deck locking (`.lock`), SHA-256 backups (`.canva-mcp-backups/`), atomic temp-file writes with rollback, and targeted declarative mutations (`add_textbox` etc.) that preserve sibling shapes and unrelated slides.

### Added
- **Real Canva Connect REST API v1 Client (`src/canva/`):**
  - OAuth 2.0 Authorization Code flow with PKCE (`S256`), CSRF `state`, refresh token rotation mutex, AES-256-GCM encrypted token store (`0600`), token revocation, and scope checks.
  - Separated `LiveCanvaClient` vs test-only `MockCanvaClient`; unauthenticated cloud tool calls strictly return `AUTH_REQUIRED`.
  - Official endpoints implemented against Canva `api.yml` with pagination, `429 Retry-After` backoff, `AbortSignal` cancellation, dedup, and explicit `UNSUPPORTED_CAPABILITY` for `/v1/brand-kits`, listing all threads without `thread_id`, and bidirectional slide editing.
- **25-Layout Presentation Rendering & Geometry Engine:** Grid-based positioning (`Rect`, `grid_columns`, `grid_rows`, `grid_matrix`), Unicode/PIL text measurement & wrapping, dynamic role-based typography sizing, content-aware pagination, and 8-stage pipeline (`pipeline.py`).
- **Design System (`src/design/`):** Audited all 57 v3 palettes (removed 14 WCAG contrast failures and 1 duplicate, added 3 accessible palettes = 45 active palettes + backward-compatible `DEPRECATED_PALETTE_ALIASES`), added 13 Design Styles, centralized Design Tokens, Vietnamese cross-platform font checks, and Vietnamese/English anti-slop rules.
- **Data Science Engine (`python/canva_mcp_engine/datascience/`):** Read-only ingestion of CSV, JSON, XLSX, Parquet, Markdown, and statistical JSON (with SHA-256 verification and Vietnamese comma-decimal parsing), exact statistical calculations, 200-DPI Matplotlib plots, and multi-slide deck generation without metric fabrication.
- **Visual Feedback Loop (`python/canva_mcp_engine/render/`):** Cross-platform PPTX -> PDF -> PNG export (`render_slide_to_png`, `render_all_slides` + contact sheet), 10 post-render visual QA checks, and up-to-3-round automatic repair loop (`render_and_verify_with_feedback`).
- **MCP `2026-07-28` Architecture:** Standardized all 37 tools (21 `canva_*` + 16 new `presentation_*` OOXML lifecycle tools) with `outputSchema`, `structuredContent`, annotations, progress notifications, cancellation, 4 MCP resources, and 2 MCP prompts.
- **10 Agent Skills (`skills/`):** Upgraded 4 existing skills and added 6 new v4.0.0 skills, validated against registered MCP tool names.
- **3 Verified Demo Presentations (`demos/`):** ML classification (15 slides), clearly labeled synthetic business KPIs (10 slides), and Vietnamese academic research (20 slides).

### Security
- Disabled arbitrary script execution by default (`CANVA_MCP_EXECUTION_MODE=declarative_json_only`) without treating regex filters as an OS sandbox.
- Enforced `CANVA_MCP_ALLOWED_WORKSPACES` symlink-aware containment, 50 MB file size cap, sanitized child env variables, `finally` temp cleanup, and strict blocking of auto-execution on untrusted remote Canva comments (`REMOTE_COMMENT_UNTRUSTED_EXECUTION_BLOCKED`).
- Published STRIDE threat model and honest non-claims in `SECURITY.md`.

### Performance
- Replaced eager `matplotlib.font_manager` scans (`1,742.6 ms`) with `os.scandir` + `@lru_cache` (`37.86 ms`, 46x faster).
- Added single-open `build_batch` generation (`571.9 ms` for 10 slides vs `34,128.0 ms` pre-optimization naive multi-process builds).

### Removed
- Removed fake auto-passing evaluation harness (`scripts/run_evals.js`) and replaced with Vitest (`31/31`, `86.34%` lines) + Pytest (`25/25`, `87.7%` statements).
- Removed unverified marketing claims (`Zero-RCE`, `Enterprise 10/10`, `pixel-perfect`, `Two-Way Sync`, `GDPR compliance`, `>= 24pt` mandatory floor).

---

## [3.2.0] — Prior Baseline (Tag on `main`)
- Legacy 21-tool MCP server using TypeScript string-interpolated `python-pptx` calls and mocked cloud operations. Audited in `docs/AUDIT.md`.
