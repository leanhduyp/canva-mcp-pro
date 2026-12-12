# Canva MCP Pro v4.0.0 — Test Matrix (`docs/TEST_MATRIX.md`)

## 1. Test Frameworks & Runners

| Layer | Framework | Command | Purpose |
| :--- | :--- | :--- | :--- |
| TypeScript Unit / Integration / E2E | Vitest + `@modelcontextprotocol/client` | `npm test`, `npm run test:integration`, `npm run test:e2e` | Tool logic, schema validation, Canva mocks, atomic IO, MCP stdio protocol |
| Python Engine & DS Unit / PPTX | Pytest + Coverage (`pytest-cov` / `trace`) | `pytest` | Layout builders, geometry engine, CSV/JSON/XLSX/Parquet DS engine, visual QA checks |
| Visual Regression | Vitest / Python + LibreOffice + PyMuPDF + Pillow | `npm run test:visual` | Real PNG rendering, blank/overflow/overlap/contrast assertions |
| Type Safety & Lint | TypeScript (`tsc --noEmit`) + ESLint | `npm run typecheck`, `npm run lint` | Strict static checking |
| Container Smoke | Docker build & stdio MCP probe | `docker build` + stdio `tools/list` | Non-root container, LibreOffice/Poppler/fonts availability |

---

## 2. Mandatory Test Groups (12 Categories)

| # | Test Group | Coverage Scope | Key Assertions |
| :---: | :--- | :--- | :--- |
| 1 | **Unit Tests** | TS utils, security, config, tokens, geometry, Python core | Pure logic, edge cases, null/zero/negative handling, contrast math |
| 2 | **Integration Tests** | TS <-> Python bridge, storage locks, backups, DS loaders | Real PPTX generation, multi-format parsing, transaction rollback |
| 3 | **End-to-End MCP Tests** | `@modelcontextprotocol/client` over `StdioClientTransport` | `initialize`, `tools/list`, `tools/call`, `structuredContent`, `resources`, `prompts`, cancellation, error codes |
| 4 | **PPTX Generation Tests** | All 25 layouts | Every layout generates a `.pptx` that reopens cleanly in `python-pptx` and contains expected shapes/text/charts |
| 5 | **Data Integrity Tests** | Data ingestion + stats + Confusion Matrix + DS charts | Preserves `0`, `false`, negatives; distinguishes missing vs `0`; quoted CSV commas; refuses insufficient ROC/p-value data |
| 6 | **Canva API Contract Tests** | `LiveCanvaClient` + `CanvaOAuthManager` + HTTP mock server | Exact OpenAPI paths, PKCE S256, refresh rotation, `429 Retry-After`, pagination, async job polling, `AUTH_REQUIRED`, `UNSUPPORTED_CAPABILITY` |
| 7 | **Error Handling Tests** | Missing files, invalid slide index, bad inputs, unauthorized paths | Returns `isError: true` + structured error code; never fakes `SUCCESS` |
| 8 | **File Preservation Tests** | `preview_mode`, atomic write, backup/restore, targeted edit | SHA-256 identical on preview & failure; backup matches pre-edit state; other slides/shapes untouched |
| 9 | **Visual Regression Tests** | LibreOffice + PyMuPDF PNG rendering + 10 QA checks | Non-blank PNGs, expected 1920x1080/dimensions, zero unintended overlap/overflow, Vietnamese text rendered |
| 10 | **Concurrency Tests** | Simultaneous calls on same `.pptx` & isolated sessions | File lock prevents zip corruption; distinct session dirs do not collide |
| 11 | **Docker Smoke Tests** | Multi-stage `Dockerfile` + `docker-compose.prod.yml` | Builds cleanly, runs as non-root `appuser`, handles MCP stdio & LibreOffice rendering inside container |
| 12 | **Cross-Platform Tests** | Path resolution, font fallback stacks, renderer detection | Works on Windows paths and POSIX paths (`/tmp`, forward slashes, font lists) |

---

## 3. Mandatory Regression Assertions (16 Explicit Cases)

| ID | Regression Requirement | Test File / Target |
| :---: | :--- | :--- |
| **REG-01** | Numeric value `0` must remain `"0"` (never `"100.0%"`) | `tests/unit/data-integrity.test.ts` |
| **REG-02** | `null` / `undefined` must never become `"100%"` | `tests/unit/data-integrity.test.ts` |
| **REG-03** | Confusion Matrix with 22 samples displays total `22` (not `"10,000"`) | `tests/python/test_layouts.py` |
| **REG-04** | `preview_mode: true` leaves original `.pptx` SHA-256 identical & sends no Canva request | `tests/integration/preview-safety.test.ts` |
| **REG-05** | Missing Canva token never returns cloud `SUCCESS` (returns `AUTH_REQUIRED`) | `tests/unit/canva-client.test.ts` |
| **REG-06** | Non-existent `.pptx` path on read/edit/render/audit returns explicit error | `tests/integration/error-handling.test.ts` |
| **REG-07** | Declarative `add_textbox` actually inserts a readable textbox shape in `.pptx` | `tests/integration/declarative-ops.test.ts` |
| **REG-08** | Exported PNG thumbnail contains real rendered slide content (non-blank, not placeholder text) | `tests/visual/render-loop.test.ts` |
| **REG-09** | Slide generation does not auto-inject hardcoded presenter name (`Lê Anh Duy`) | `tests/python/test_layouts.py` |
| **REG-10** | Engine does not auto-inject clinical claims (`Sensitivity 96.8%`, `FHIR`, etc.) | `tests/unit/data-integrity.test.ts` |
| **REG-11** | All 25 layouts produce valid `.pptx` reopenable via `python-pptx` | `tests/python/test_all_25_layouts.py` |
| **REG-12** | Vietnamese diacritics render cleanly across layouts and CSV/JSON inputs | `tests/visual/vietnamese-rendering.test.ts` |
| **REG-13** | Long text triggers geometry wrapping/resizing/splitting instead of silent overlap/overflow | `tests/python/test_geometry.py` |
| **REG-14** | 10, 20, and 50 slide batch decks build and pass structural validation | `tests/integration/scale-decks.test.ts` |
| **REG-15** | CSV with quoted commas (`"Revenue, Q1",100,"USD, M"`) parses accurately | `tests/unit/csv-parser.test.ts` |
| **REG-16** | Targeting slide `k` or element `e` preserves all other slides and untouched elements | `tests/integration/targeted-edits.test.ts` |
