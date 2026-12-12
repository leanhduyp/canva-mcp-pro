# API Reference (`canva-mcp-pro` v4.0.0)

`canva-mcp-pro` exposes **37 MCP Tools**, **4 MCP Resources**, and **2 MCP Prompts** adhering to MCP Specification `2026-07-28` (`inputSchema`, `outputSchema`, `structuredContent`, tool annotations, `notifications/progress`, and `AbortSignal` cancellation).

---

## 1. Tool Maturity & Categories Overview

### Group A — Presentation Lifecycle Tools (`presentation_*`, 16 Tools — **Stable**)
Preferred OOXML-first API with structured `outputSchema`, pagination, atomic locks, and backups.

| Tool | Read-Only | Purpose |
| :--- | :---: | :--- |
| `presentation_create` | No | Create a new `.pptx` file atomically (fails unless `overwrite: true` if file exists) |
| `presentation_open` | Yes | Read slide count, dimensions, file size, SHA-256 checksum, and slide titles |
| `presentation_list_slides` | Yes | Paginated listing (`offset`, `limit`, `detail_level`: `summary`/`standard`/`detailed`) |
| `presentation_get_slide` | Yes | Inspect shapes, text bounds, tables, charts, and geometry violations on slide `N` |
| `presentation_duplicate_slide` | No | Deep-clone a slide (preserving embedded image blobs cleanly) |
| `presentation_move_slide` | No | Reorder slides deterministically inside `_sldIdLst` |
| `presentation_delete_slide` | No | Remove a slide cleanly (guards against deleting the last slide unless `allow_empty: true`) |
| `presentation_update_element` | No | Targeted update of one shape (`x`, `y`, `w`, `h`, `text`, font) without removing siblings |
| `presentation_apply_theme` | No | Apply one of 13 Design Styles, 45 WCAG palettes, and Vietnamese font stack to target slides |
| `presentation_generate_from_outline` | No | Build multi-slide deck across any of the 25 layouts in one atomic batch transaction |
| `presentation_generate_from_dataset` | No | Build verified multi-slide Data Science deck from CSV/JSON/XLSX/Parquet/Markdown |
| `presentation_render_preview` | Yes | Render slide `N` to PNG via LibreOffice/PowerPoint COM (`include_base64: false` by default) |
| `presentation_validate` | Yes | Audit copy, typography, geometry overflows/collisions/OOB without mutating files |
| `presentation_export` | No | Export full deck as `.pptx`, `.pdf`, or `png_all` + optional contact sheet |
| `presentation_backup` | No | Create timestamped + SHA-256 verified snapshot in `.canva-mcp-backups/` or custom path |
| `presentation_restore` | No | Restore deck atomically from a verified `.pptx` backup |

### Group B — Legacy Slide & Taste Tools (`canva_*`, 13 Local Tools — **Stable** / Visual QA **Beta**)
Retained for backward compatibility alongside v4.0 upgrades:

| Tool | Purpose | Key Options |
| :--- | :--- | :--- |
| `canva_add_kpi_dashboard` | 2–4 KPI hero cards + up to 2 diagnostic boxes | Preserves `0`, negatives, `null -> N/A` |
| `canva_add_card_comparison` | Multi-column scenario/model comparison | Optional `is_hero` highlight |
| `canva_add_split_architecture` | Two-column architectural comparison + banner | Explicit `left_panel` & `right_panel` |
| `canva_generate_deck_from_data` | Single-slide parser OR multi-slide Data Science deck | Supports `preview_mode`, `locale: "vi"`, SHA-256 read guard |
| `canva_execute_layout_script` | Execute any of 14 targeted declarative operations (`add_textbox`, `add_shape`, `add_card`, `add_metric`, `add_chart`, `add_table`, `add_image`, `add_connector`, `set_palette`, `set_font`, `move_element`, `resize_element`, `update_text`, `delete_element`) | Arbitrary `python`/`javascript` disabled by default (`ARBITRARY_CODE_EXECUTION_DISABLED`) |
| `canva_list_taste_palettes` | Query 45 WCAG-checked palettes (`tag_filter`, `limit`) | Resolves deprecated palette aliases safely |
| `canva_validate_slide_copy` | Audit English & Vietnamese AI slop, emojis, hard facts, word budget | Read-only text check |
| `canva_export_slide_thumbnail` | Render slide PNG + run 10-check Visual QA (**Beta**) | Optional `visual_qa_loop` (up to 3 auto-repair rounds) |
| `canva_audit_entire_deck` | Audit `.pptx` slide text, fonts, and structural consistency | Read-only |
| `canva_add_tasteful_slide` | Unified dispatcher supporting all **25 geometric layouts** | Preserves explicit metrics and presenter opt-in |
| `canva_add_process_timeline` | Horizontal 2–6 step timeline with vector connectors | Dynamic spacing |
| `canva_add_swot_matrix` | 2x2 semantic SWOT grid (`strengths`, `weaknesses`, `opportunities`, `threats`) | Adaptive bullet sizing |
| `canva_add_team_grid` | 1–6 member grid with circular initials badges | Supports offline initials rendering |

### Group C — Canva Connect Cloud Tools (`canva_*`, 8 Cloud Tools)

| Tool | Auth / API Status | Official Endpoint & Behavior |
| :--- | :---: | :--- |
| `canva_get_design_info` | **Requires Canva Auth** | `GET /v1/designs/{id}` (+ optional `/pages`) |
| `canva_list_workspace_designs` | **Requires Canva Auth** | `GET /v1/designs` with pagination (`continuation`) |
| `canva_export_presentation_deck` | **Requires Canva Auth** | `POST /v1/exports` + polling `GET /v1/exports/{id}` |
| `canva_sync_to_cloud` | **Requires Canva Auth** | `read_metadata` (`GET`), `import_new` (`POST /v1/imports`), `export`; returns `UNSUPPORTED_CAPABILITY` for `update_existing` / `two_way_sync` |
| `canva_upload_asset` | **Requires Canva Auth** | `POST /v1/asset-uploads` or `POST /v1/url-asset-uploads` + polling |
| `canva_sync_brand_kit` | **Not Supported** | Returns `UNSUPPORTED_CAPABILITY` (`AUTH_REQUIRED` if unauthenticated); `/v1/brand-kits` does not exist in Canva REST API v1 |
| `canva_read_design_comments` | **Requires Canva Auth** | Requires explicit `thread_id` (`GET /v1/designs/{id}/comments/{threadId}` & `/replies`); omits `thread_id` -> `UNSUPPORTED_CAPABILITY` |
| `canva_auto_fix_from_comment` | **Local Preview Safe / Auth for Reply** | Remote `thread_id` comments blocked from auto-mutation (`REMOTE_COMMENT_UNTRUSTED_EXECUTION_BLOCKED`); local comment directives default to `preview_mode: true` |

---

## 2. MCP Resources & Prompts

- **Resources:**
  - `canva-mcp://palettes` — Active 45 WCAG-checked color palettes + alias map
  - `canva-mcp://design-styles` — 13 structured Design Styles
  - `canva-mcp://layouts` — Catalog of all 25 presentation layouts
  - `canva-mcp://capabilities` — Accurate runtime capabilities and API boundaries
- **Prompts:**
  - `create_presentation_from_data` — Guided Data Science presentation workflow
  - `audit_and_fix_deck` — Safe preview-first deck QA workflow

---

## 3. Standard Error Codes

- `AUTH_REQUIRED` — Missing or expired Canva OAuth access token for a cloud operation.
- `UNSUPPORTED_CAPABILITY` — Requested action is not supported by Canva Connect REST API v1.
- `ARBITRARY_CODE_EXECUTION_DISABLED` — Attempted `python`/`javascript` script execution while `CANVA_MCP_EXECUTION_MODE=declarative_json_only`.
- `REMOTE_COMMENT_UNTRUSTED_EXECUTION_BLOCKED` — Attempted automatic mutation from an untrusted remote Canva comment thread.
- `PATH_ACCESS_DENIED` / `FILE_SIZE_LIMIT_EXCEEDED` — Workspace allowlist traversal block or file > `CANVA_MCP_MAX_WORKSPACE_MB`.
- `FILE_NOT_FOUND` / `VALIDATION_ERROR` / `CANCELLED` — Deterministic input/abort errors.
