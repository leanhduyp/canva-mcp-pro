# Canva MCP Pro v4.0.0 — System Architecture (`docs/ARCHITECTURE.md`)

## 1. Architectural Vision

Canva MCP Pro v4.0.0 separates **local deterministic presentation engineering** from **Canva Connect REST API v1 integration**, eliminating fragile string-interpolated Python code, silent mock successes, and unverified visual outputs.

```
┌───────────────────────────────────────────────────────────────────────────┐
│ MCP Clients (Claude Desktop, VS Code, Cursor, Antigravity, Codex)         │
│ Protocol: MCP 2026-07-28 + Backward Compat (stdio / JSON-RPC 2.0)         │
│ Capabilities: Tools (outputSchema + structuredContent + annotations),     │
│               Resources, Prompts, Progress Notifications, Cancellation    │
└────────────────────────────────────┬──────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼──────────────────────────────────────┐
│ TypeScript MCP Orchestration Layer (src/)                                 │
│  ├─ config/       Env-driven defaults, workspace path policy, no PII      │
│  ├─ security/     Path sandbox, PII redactor, prompt boundary guard,      │
│  │                session isolation, TTL & disk quota manager             │
│  ├─ storage/      File locking, SHA-256 verification, atomic writes,      │
│  │                backups & transaction rollback                          │
│  ├─ design/       13 Design Styles, 45 WCAG AA palettes (+ aliases),    │
│  │                centralized design tokens, anti-slop rules              │
│  ├─ engine/       Layout Planner, Geometry Engine, Data Science Engine,   │
│  │                Visual Feedback Loop (max 3 auto-repair rounds)         │
│  ├─ canva/        OAuth 2.0 PKCE + Token Store + Refresh Rotation,        │
│  │                LiveCanvaClient vs MockCanvaClient, Async Job Poller    │
│  └─ tools/        37 MCP tools (21 canva_* + 16 presentation_*)           │
└──────────────┬───────────────────────────────────────┬────────────────────┘
               │ JSON via stdin / temp data file       │ HTTPS + OAuth 2.0 Bearer
┌──────────────▼──────────────────┐     ┌──────────────▼────────────────────┐
│ Modular Python PPTX & DS Engine │     │ Canva Connect REST API v1         │
│ (python/canva_mcp_engine/)      │     │ (https://api.canva.com/rest/v1)   │
│  ├─ core/ (atomic IO, geometry, │     │  ├─ /v1/oauth/token, /revoke      │
│  │         tokens, typography)  │     │  ├─ /v1/designs, /pages, /exports │
│  ├─ layouts/ (25 distinct       │     │  ├─ /v1/imports, /url-imports     │
│  │            geometric builders│     │  ├─ /v1/asset-uploads, /url-asset │
│  ├─ declarative/ (14 real ops)  │     │  ├─ /v1/brand-templates, /autofills│
│  ├─ datascience/ (CSV/JSON/XLSX/│     │  ├─ /v1/folders, /comments        │
│  │     Parquet/MD -> multi-slide│     │  └─ Explicit UNSUPPORTED_CAPABILITY│
│  └─ render/ (LibreOffice +      │     │     for two-way edit/brand-kits   │
│      PyMuPDF + 10-check QA)     │     └───────────────────────────────────┘
└─────────────────────────────────┘
```

---

## 2. Presentation Rendering Pipeline

```
Structured Content
  │
  ▼
1. Data Validation & Normalization
  │  - Preserve 0, false, negative numbers (nullish coalescing ??)
  │  - Distinguish null / undefined / "" / missing
  │  - Never invent ML metrics, clinical conclusions, or p-values
  │  - Compute derived totals only from verified inputs (e.g., TP+TN+FP+FN)
  ▼
2. Layout Planner
  │  - Maps intent/dataset structure -> appropriate layout among 25 layouts
  │  - Splits dense decks across multiple slides (content-aware pagination)
  ▼
3. Geometry Engine
  │  - 16:9 widescreen coordinate grid (default 13.333"x7.5" or 20"x11.25" compat)
  │  - Safe margins, dynamic spacing, text line-wrap estimation, bounding boxes
  │  - Collision & overflow detection, dynamic font sizing by content role
  ▼
4. Style Engine
  │  - Centralized Design Tokens (palettes, typography scale, spacing, radii)
  │  - WCAG contrast checks (>= 4.5:1 text, >= 3.0:1 UI accents)
  │  - Cross-platform Vietnamese font stack (os.scandir cache + fallbacks)
  ▼
5. PPTX Renderer (python-pptx)
  │  - Reads JSON payload via stdin / secure temp JSON file (zero code interpolation)
  │  - Native editable textboxes, shapes, tables, charts, connectors
  │  - Single-open batch mode for multi-slide decks -> atomic temp write -> rename
  ▼
6. Visual Validator & Render Loop
  │  - Renders slides via LibreOffice headless -> PDF -> PyMuPDF/Poppler PNG
  │    (or PowerPoint COM when available on Windows)
  │  - Runs 10 checks: file exists, valid PNG, dimensions, blank slide, overflow,
  │    unintentional overlap, out-of-bounds, contrast, missing fonts, QA report
  │  - Up to 3 auto-repair layout iterations on detected defects
  ▼
7. Export & Delivery
     - PPTX, PDF, PNG previews, contact sheet, structured JSON report
```

---

## 3. Canva Integration & Capability Boundaries

Based strictly on the official Canva REST API v1 OpenAPI specification (`https://www.canva.dev/sources/connect/api/latest/api.yml`):

| Capability | Official Endpoint(s) | Support Status in v4.0.0 |
| :--- | :--- | :--- |
| OAuth 2.0 PKCE + Refresh + Revoke | `/api/oauth/authorize`, `POST /v1/oauth/token`, `POST /v1/oauth/revoke`, `POST /v1/oauth/introspect` | **Supported** (requires Canva app `client_id` + `client_secret`) |
| Get / List Designs & Pages | `GET /v1/designs/{id}`, `GET /v1/designs`, `GET /v1/designs/{id}/pages` | **Supported** (read metadata/URLs/pages) |
| Import PPTX/PDF/DOCX as New Design | `POST /v1/imports` + `GET /v1/imports/{jobId}`, `POST /v1/url-imports` | **Supported** (async job polling; creates NEW Canva design) |
| Export Canva Design | `POST /v1/exports` + `GET /v1/exports/{exportId}` | **Supported** (async job polling; formats verified per design) |
| Upload Binary / URL Asset | `POST /v1/asset-uploads`, `POST /v1/url-asset-uploads` + job polling | **Supported** |
| Folders Management | `/v1/folders`, `/v1/folders/{id}`, `/v1/folders/{id}/items`, `/v1/folders/move` | **Supported** |
| Brand Templates & Autofill | `GET /v1/brand-templates`, `.../dataset`, `POST /v1/autofills` | **Supported** (requires Canva Pro/Teams/Enterprise) |
| Comments (Create Thread, Get Thread, List/Create Replies) | `POST /v1/designs/{id}/comments`, `GET .../comments/{threadId}`, `GET/POST .../replies` | **Preview API** (requires `threadId` to read; no list-all-threads endpoint) |
| Fetch Canva Brand Kit Colors/Fonts | *(None in Canva REST API v1)* | **`UNSUPPORTED_CAPABILITY`** (explicit error, no fake endpoint) |
| In-place Edit / Two-way Sync of Existing Canva Design | *(None in Canva REST API v1)* | **`UNSUPPORTED_CAPABILITY`** (Canva only supports creating/importing new designs, autofilling brand templates, or exporting) |

---

## 4. Security & File Safety Architecture

1. **No Arbitrary Script Execution by Default**: `canva_execute_layout_script` enforces `declarative_json_only` by default. Declarative operations (`14` actions) execute in deterministic TypeScript/Python handlers with strict JSON Schema validation and zero `eval`/`exec`.
2. **Atomic File & Transaction Engine**:
   - Before any write to an existing `.pptx`, create a timestamped backup in `.canva-mcp-backups/` (or configured backup dir).
   - Acquire advisory file lock per presentation path.
   - Render into a temporary `.pptx.tmp.<pid>` file, verify by reopening with `python-pptx`, and atomically swap (`fs.rename`), rolling back from backup on error.
3. **True Preview Mode**: `preview_mode = true` renders into an isolated temporary preview path/sandbox, computes diff/plan + SHA-256 guard, never touches the original `.pptx`, and never calls Canva write endpoints (`POST` comments, imports, edits).
4. **Workspace Path & PII Guard**: Restrict filesystem operations to `CANVA_MCP_ALLOWED_WORKSPACES` with symlink realpath resolution and 50 MB size cap; sanitize logs and MCP responses via PII/secret redactor; block auto-execution on untrusted remote Canva comments.
