# Automated Test & Coverage Report (`canva-mcp-pro` v4.0.0)

> Every pass/fail/skip count and coverage percentage in this report was captured directly after the final code edit on branch `upgrade/v4.0.0` (Windows 11 x64, Node `v24.20.0`, Python `3.12.10`, LibreOffice headless + PyMuPDF `1.28.2`). Zero hardcoded pass counts or mock pass assertions remain.

---

## 1. Execution Summary

| Suite / Command | Result | Passed | Failed | Skipped | Notes |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `npm run lint` (`eslint src tests`) | **PASS** | — | `0` | `0` | ESLint 10 (`@eslint/js` + `typescript-eslint`), `0 errors, 0 warnings` |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** | — | `0` | `0` | Strict TypeScript 5.7 compile check |
| `npm run build` (`tsc`) | **PASS** | — | `0` | `0` | Compiles `src/` -> `dist/` |
| `npm run diagnose` (`node dist/index.js --test`) | **PASS** | — | `0` | `0` | Verifies Node, Python (`pptx=1.0.2`, `PIL=12.3.0`), `soffice.exe`, and `37` tools |
| `npx vitest run --coverage` (`8` files) | **PASS** | **`31`** | `0` | `0` | Includes official `@modelcontextprotocol/client` stdio & in-memory integration |
| `python scripts/measure_py_coverage.py` (`6` files) | **PASS** | **`25`** | `0` | `0` | Pytest across 25 layouts, Data Science math, 10-check visual QA, 50-slide scale |
| `npm run package:mcpb` | **PASS** | — | `0` | `0` | Produces `release/canva-mcp-pro.mcpb` (`3,754,251` bytes) |
| `docker compose -f docker-compose.prod.yml config --quiet` | **PASS** | — | `0` | `0` | Static compose schema check; live container runtime not executed (daemon stopped) |

---

## 2. TypeScript Test Files Breakdown (`31/31` Passing)

| File | Cases | Scope Verified |
| :--- | :---: | :--- |
| `tests/phase1.test.ts` | `9` | Data integrity (`0`, quoted CSV commas, no `100.0%` fallback), targeted `declarative_ops`, SHA-256 immutable `preview_mode`, real PNG thumbnail output |
| `tests/phase2-canva.test.ts` | `5` | OAuth 2.0 PKCE (`S256`), CSRF `state`, single-use refresh rotation, encrypted token store, official `api.yml` HTTP contracts (`429 Retry-After`, `401` refresh-retry, pagination, polling, cancellation) |
| `tests/phase3-layouts.test.ts` | `2` | Extended 25-layout dispatcher via `canva_add_tasteful_slide`, single-transaction multi-slide `SlideEngine.runPipeline` |
| `tests/phase4-design.test.ts` | `4` | WCAG AA contrast across 45 active palettes, alias resolution, 13 Design Styles, anti-slop & emoji checks |
| `tests/phase5-datascience.test.ts` | `1` | Multi-slide Data Science deck from CSV without modifying input hash or fabricating ROC from hard labels |
| `tests/phase7-mcp-protocol.test.ts` | `2` | End-to-end stdio `StdioClientTransport` handshake, `37` tools + `4` resources + `2` prompts, full 16 `presentation_*` lifecycle, pagination, progress notifications, backup/restore |
| `tests/phase8-security.test.ts` | `5` | Workspace path containment, file size cap, disabled arbitrary script execution, untrusted remote comment blocking, PII/credential redaction |
| `tests/phase9-comprehensive.test.ts` | `3` | All 16 `presentation_*` tools + legacy `canva_*` builders + `connect-tools` error/capability branches + CLI `--config`/`--agent-card`/`--oauth`/`--test` + `python-runner` abort |

### TypeScript V8 Coverage (`npx vitest run --coverage`)
- **All files:** **`86.34%` Lines** | **`83.94%` Statements** | **`84.80%` Functions** | **`68.80%` Branches**
- **Module highlights:**
  - `src/canva/`: `85.31%` lines (`token-store.ts` `95.83%`, `errors.ts` `100%`, `mock-client.ts` `85.71%`, `auth.ts` `84.56%`, `live-client.ts` `83.00%`)
  - `src/design/`: `94.11%` lines (`tokens.ts` `96.15%`, `anti-generic.ts` `95.74%`, `styles.ts` `83.33%`)
  - `src/engine/`: `80.76%` lines (`deck-auditor.ts` `100%`, `slide-engine.ts` `96.66%`, `python-runner.ts` `73.61%`)
  - `src/taste/`: `89.18%` lines (`taste-rules.ts` `93.02%`, `palettes.ts` `83.87%`)
  - `src/tools/`: `86.33%` lines (`mcp-helpers.ts` `100%`, `mcp-resources-prompts.ts` `100%`, `index.ts` `92.50%`, `presentation-tools.ts` `87.58%`, `visual-tools.ts` `85.36%`, `connect-tools.ts` `84.93%`, `taste-tools.ts` `84.61%`)
  - `src/utils/`: `90.90%` lines (`path-guard.ts` `97.95%`, `prompt-guard.ts` `94.11%`, `export-utils.ts` `92.72%`, `csv-parser.ts` `88.75%`, `pii-redactor.ts` `85.71%`)

---

## 3. Python Test Files Breakdown (`25/25` Passing)

| File | Cases | Scope Verified |
| :--- | :---: | :--- |
| `tests/python/test_phase1_engine.py` | `7` | Atomic save, backups, lockfile, rollback, zero/negative preservation, Confusion Matrix totals, PNG render |
| `tests/python/test_phase3_engine.py` | `4` | Geometry engine (`Rect`, grids, collision/OOB/alignment, `fit_font_size`), all 25 layouts reopened in `python-pptx`, native charts/tables/connectors, 14 declarative operations |
| `tests/python/test_phase4_typography.py` | `1` | Vietnamese Unicode glyph support & cross-platform font lookup |
| `tests/python/test_phase5_datascience.py` | `3` | Read-only CSV/JSON/XLSX/Parquet/Markdown ingestion, Vietnamese comma-decimal coercion, anti-fabrication guards, multi-slide DS generation |
| `tests/python/test_phase6_visual_qa.py` | `3` | 10-check visual QA pass, blank slide detection, single-pass PDF + PNGs + contact sheet, max-3-round auto-repair |
| `tests/python/test_phase9_regressions_and_scale.py` | `7` | CM 22 samples exact sum, zero/null preservation, target-slide isolation, 10/20/50-slide scale, long Vietnamese wrapping, pixel RMS determinism, 4-thread concurrency, full CLI `_dispatch_command` & loader edge cases |

### Python Statement Coverage (`python scripts/measure_py_coverage.py` via `sys.monitoring`)
- **Total Python Engine Coverage:** **`3,810 / 4,348` executable statements (`87.6%`)**
- Key modules:
  - `layouts/extended_layouts.py`: `94.2%` (`580/616`)
  - `datascience/charts.py`: `97.4%` (`188/193`)
  - `datascience/loader.py`: `91.9%` (`137/149`)
  - `datascience/deck_planner.py`: `91.1%` (`123/135`)
  - `render/visual_qa.py`: `92.0%` (`196/213`)
  - `core/geometry.py`: `90.9%` (`230/253`)
  - `core/palette.py`: `89.8%` (`44/49`)
  - `presentation_ops.py`: `89.3%` (`234/262`)
  - `datascience/analyzer.py`: `88.9%` (`152/171`)
  - `core/io_utils.py`: `88.1%` (`111/126`)
  - `core/slide_base.py`: `86.5%` (`238/275`)
  - `pipeline.py`: `86.5%` (`77/89`)
  - `declarative/ops.py`: `85.6%` (`297/347`)
  - `core/typography.py`: `85.1%` (`86/101`)
  - `layouts/phase1_layouts.py`: `84.6%` (`776/917`)
  - `auditor.py`: `81.5%` (`88/108`)
  - `cli.py`: `79.7%` (`126/158`)
  - `render/renderer.py`: `66.7%` (`118/177` — PowerPoint COM & Poppler `pdftoppm` branches were unexecuted on this host because PyMuPDF + LibreOffice served as active backend)

---

## 4. Areas Intentionally Uncovered / Unverified in Current Workspace

1. **Live Canva Production Network Calls:** Real HTTP traffic against `https://api.canva.com/rest/v1` (live OAuth login callback, live `/v1/imports`, `/v1/autofills`, live Canva Brand Templates) was not executed without provisioned user credentials; tested via schema-faithful HTTP mocks (`MockCanvaClient` and stubbed `fetch` in `LiveCanvaClient`).
2. **Docker Container Runtime:** `docker compose -f docker-compose.prod.yml config --quiet` passed, but `docker build` / container stdio smoke testing could not execute locally because Docker Desktop's engine pipe was inactive on Windows.
3. **PowerPoint COM & Poppler `pdftoppm` Fallback Paths:** Inactive during Windows test execution where LibreOffice + PyMuPDF provided rendering (`renderer.py` `66.7%`).
4. **macOS / Native Linux Runtime:** Local execution verified on Windows 11 x64; Linux CI parity is defined in `.github/workflows/ci.yml` pending GitHub Actions runner execution.
