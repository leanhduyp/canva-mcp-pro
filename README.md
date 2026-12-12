# Canva MCP Pro (v4.0.0)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.12.0-brightgreen.svg)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-%3E%3D3.10-blue.svg)](https://www.python.org/)
[![MCP Spec](https://img.shields.io/badge/MCP-2026--07--28-purple.svg)](https://modelcontextprotocol.io/)
[![CI](.github/workflows/ci.yml)](#-testing--verification)

> **Tiếng Việt:** Xem [README.vi.md](README.vi.md).

**Canva MCP Pro** is an open-source [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server combining a modular local **python-pptx presentation & Data Science engine** (`25` distinct geometric layouts, `13` Design Styles, `45` WCAG AA palettes, LibreOffice/PyMuPDF Visual QA loop) with **Canva Connect REST API v1 integration** (OAuth 2.0 PKCE + explicit import/export/comments/assets/autofills).

---

## Feature Support & Maturity Matrix

| Capability | Status | Notes & Scope |
| :--- | :---: | :--- |
| Local `.pptx` generation (`25` layouts, `14` declarative ops, `16` `presentation_*` tools) | **Stable** | Runs offline via `python-pptx`, atomic file swaps, advisory lock `.lock`, SHA-256 backups |
| Single-open multi-slide batch rendering & pagination | **Stable** | `build_batch` & `run_presentation_pipeline`; `0` / `false` / negatives / `null -> N/A` preserved |
| Data Science deck automation (`CSV`, `JSON`, `XLSX`, `Parquet`, `Markdown`) | **Stable** | Exact statistics + 200-DPI Matplotlib plots; refuses to fabricate ROC/p-values/models |
| Design System (`13` Styles, `45` WCAG AA palettes, Vietnamese typography check) | **Stable** | Deprecated low-contrast v3 palettes mapped via `DEPRECATED_PALETTE_ALIASES` |
| LibreOffice headless -> PDF -> PNG + 10-check Visual QA (max 3 repair rounds) | **Beta** | Requires LibreOffice (`soffice`) + PyMuPDF or Poppler (`pdftoppm`); minor kerning differs vs Office desktop |
| Windows PowerPoint COM export fallback | **Experimental** | Optional Windows path when MS PowerPoint & `comtypes`/`pywin32` are installed; falls back to LibreOffice |
| Canva OAuth 2.0 PKCE (`S256`), Design Import (`POST /v1/imports`), Export, Assets, Folders, Comments | **Requires Canva Authorization** | Requires real Canva developer `client_id` / `client_secret` / OAuth user token; tested in CI via official `api.yml` contract mocks (not yet tested against a live production Canva account in this workspace) |
| Canva Brand Templates & Autofill (`/v1/brand-templates`, `/v1/autofills`) | **Requires Specific Canva Plan** | Canva Enterprise/Teams Brand Template access required per official Canva docs; live runtime untested here |
| Direct in-place editing of existing Canva Cloud slides (`update_existing`) / Two-Way Sync | **Not Supported** | Canva Connect REST API v1 does not provide a slide-mutation endpoint; returns `UNSUPPORTED_CAPABILITY` |
| Reading Brand Kits (`/v1/brand-kits`) or listing all comments without `thread_id` | **Not Supported** | Not exposed by Canva REST API v1 `api.yml`; returns `UNSUPPORTED_CAPABILITY` |
| Docker Compose runtime (`Dockerfile`, `docker-compose.prod.yml`) | **Beta (Daemon Unverified Locally)** | Compose config validated (`docker compose config`); live container build/execution requires starting Docker daemon on target Linux/Desktop host |

---

## What Changed in v4.0.0 (Over v3.2.0)

1. **Modular Python Engine (`python/canva_mcp_engine/`):** Replaced inline string-interpolated Python code in TypeScript with JSON-over-`stdin` dispatch, fixing `NameError: name 'os' is not defined` across slide builders and preventing injection.
2. **Data Integrity & Anti-Fabrication:** Replaced falsy `||` defaults with explicit nullish checks (`is_present` / `formatScalarValue`) so `0`, `false`, and negative values remain intact; removed hardcoded personal strings (`Lê Anh Duy`, local `C:/Users/...` paths, clinical statements, and `"10,000 MẪU"`). Confusion Matrix totals sum `TP + TN + FP + FN` dynamically.
3. **Real Preview & Data Safety:** `preview_mode: true` isolates writes inside a temporary copy and returns before/after SHA-256 hashes of the original file. Added advisory locking, automatic backups (`.canva-mcp-backups/`), and rollback.
4. **Honest Canva REST API Integration:** Implemented OAuth 2.0 PKCE (`S256`), AES-256-GCM encrypted token storage, refresh rotation mutex, `429 Retry-After` backoff, and separated `LiveCanvaClient` from test-only `MockCanvaClient`. Without credentials, cloud tools return `AUTH_REQUIRED` instead of fake `SUCCESS` URLs.
5. **MCP `2026-07-28` Compliance (`37` Tools, `4` Resources, `2` Prompts):** Added `outputSchema`, `structuredContent`, annotations, `AbortSignal` cancellation, `notifications/progress`, `16` `presentation_*` OOXML lifecycle tools, and token-saving pagination/preview controls.
6. **Verified Testing & Benchmarks:** Replaced fake pass-counting script (`scripts/run_evals.js`) with Vitest (`31/31`, `86.34%` line coverage) and Pytest (`25/25`, `87.7%` statement coverage). Replaced eager `matplotlib.font_manager` font scanning (`1,742.6 ms`) with `os.scandir` (`37.86 ms`), achieving `571.9 ms` for 10 slides via `build_batch`.

---

## Quick Start

### Prerequisites
- **Node.js** >= `22.12.0` (tested on `v24.20.0`; CI matrix runs Node `22` and `24`)
- **Python** >= `3.10` (tested on `3.12.10`) with packages in [`requirements.txt`](requirements.txt)
- **LibreOffice** (`soffice`) for PDF/PNG slide rendering and Visual QA

### Local Installation & Build
```bash
git clone https://github.com/leanhduyp/canva-mcp-pro.git
cd canva-mcp-pro

npm ci
python -m pip install -r requirements.txt
npm run build
npm run diagnose
```

Windows PowerShell note: if script execution policy blocks `npm`, invoke `npm.cmd` and `npx.cmd`.

See [docs/INSTALLATION.md](docs/INSTALLATION.md) for verified setup details and client configuration snippets for **Antigravity**, **Claude Desktop** (`.mcpb` + JSON), **Cursor**, **VS Code**, and **Codex**.

---

## MCP Surface Summary

- **37 Registered MCP Tools:** 21 `canva_*` tools + 16 `presentation_*` OOXML lifecycle tools — documented in [docs/API_REFERENCE.md](docs/API_REFERENCE.md).
- **4 MCP Resources:** `canva-mcp://palettes`, `canva-mcp://design-styles`, `canva-mcp://layouts`, `canva-mcp://capabilities`.
- **2 MCP Prompts:** `create_presentation_from_data`, `audit_and_fix_deck`.
- **10 Integrated Agent Skills (`skills/`):** Documented in [skills.json](skills.json).

---

## Demonstrations (`demos/`)

Three complete demonstration decks built and verified with `.pptx`, `.pdf`, per-slide `pngs/*.png`, `contact_sheet.png`, input datasets, generation scripts, and `validation_report.json`:
1. [`demos/demo1_ml_classification/`](demos/demo1_ml_classification/): **15 slides** — 5-fold cross-validated ML classification report generated directly from `sklearn.datasets.load_wine()` (`15/15` Visual QA pass).
2. [`demos/demo2_business_dashboard/`](demos/demo2_business_dashboard/): **10 slides** — Explicitly labeled synthetic B2B SaaS KPI dashboard preserving `0`, `-4.1%`, and `N/A` (`10/10` Visual QA pass).
3. [`demos/demo3_vietnamese_research/`](demos/demo3_vietnamese_research/): **20 slides** — Vietnamese academic research presentation measuring real text-wrap behavior (`20/20` Visual QA pass).

---

## Testing & Verification

```bash
npm run lint           # ESLint 10 (0 errors verified)
npm run typecheck      # tsc --noEmit
npm run test:py        # Pytest suite (25/25 tests)
npm run test:py:coverage
npm test               # Vitest suite (31/31 tests)
npm run test:coverage
npm run benchmark      # Reproducible performance benchmark
npm run package:mcpb   # Build release/canva-mcp-pro.mcpb
```

Detailed results, coverage breakdowns, and environment caveats are documented in [docs/TEST_REPORT.md](docs/TEST_REPORT.md), [docs/BENCHMARK.md](docs/BENCHMARK.md), [docs/LIMITATIONS.md](docs/LIMITATIONS.md), and [SECURITY.md](SECURITY.md).

---

## License & Attribution

- Licensed under the [MIT License](LICENSE).
- Independent community project; not affiliated with or endorsed by Canva Pty Ltd.
