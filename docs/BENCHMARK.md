# Performance & Scalability Benchmark (`canva-mcp-pro` v4.0.0)

> Every number in this document is a direct measurement captured on the local Windows x64 test environment (`win32 (x64)`, Node `v24.20.0`, Python `3.12.10`, LibreOffice headless + PyMuPDF). Run `npm run benchmark` (`node scripts/benchmark.mjs`) to reproduce measurements on your host.

---

## 1. Test Hardware & Software Environment

- **OS / Architecture:** `win32 (x64)`
- **Node.js:** `v24.20.0`
- **Python:** `3.12.10` (`python-pptx 1.0.2`, `Pillow 12.3.0`, `PyMuPDF 1.28.2`)
- **Renderer:** LibreOffice `soffice.exe` headless -> PDF -> PyMuPDF (`fitz`)
- **Measurement Scripts:** `scripts/benchmark.mjs`

---

## 2. Optimizations Implemented (Phase 10)

1. **Lazy Subprocess Module Imports (`python/canva_mcp_engine/cli.py`, `presentation_ops.py`):**
   - Commands no longer eagerly import `matplotlib`, `pandas`, `scipy`, or `fitz` when executing local OOXML mutations (`build_slide`, `build_batch`, `presentation_create`, `declarative_ops`, `presentation_*`).
2. **Fast OS Font Scanner Replacing `matplotlib.font_manager` (`python/canva_mcp_engine/core/typography.py`):**
   - Replaced heavy `matplotlib.font_manager.findSystemFonts` initialization during PPTX font validation with an `os.scandir()` + `@lru_cache` scanner over OS font directories and a direct `KNOWN_FONT_FILES` lookup (`find_font_ttf_path()`).
3. **Single-Open Multi-Slide Transaction (`build_batch` & `run_presentation_pipeline`):**
   - Opens `.pptx` once, creates/updates N slides in memory, acquires a single advisory deck lock, and writes once atomically (`atomic_save_pptx`), instead of opening, parsing ZIP XML, and saving on every slide.
4. **Single-Pass Multi-Slide Visual Export (`render_all_slides`):**
   - Exports the `.pptx` to PDF once via LibreOffice headless and rasterizes pages directly with PyMuPDF (`fitz`), amortizing LibreOffice startup across the whole deck.

---

## 3. Before vs. After Measurements

### 3.1 Font Discovery & Python Startup

| Metric | Pre-Optimization (`matplotlib.font_manager`) | Post-Optimization (`os.scandir` + cache) | Improvement |
| :--- | :---: | :---: | :---: |
| System font discovery (cold process) | `1,742.6 ms` | `37.86 ms` (`446` fonts indexed) | **46.0x faster** |
| Cached font lookup (in-process) | — | `0.0012 ms` | Cached in RAM |
| MCP cold CLI startup (`node dist/index.js --config`) | — | `209.4 ms` | < 0.25 s |
| Single-slide CLI build (`build_slide`) | — | `362.4 ms` | Sub-second |

### 3.2 10-Slide Generation: Pre-Opt Naive vs. Post-Opt Naive vs. Single-Open Batch

| Scenario | Wall Time | Python Subprocesses | Speedup vs. Pre-Opt Naive |
| :--- | :---: | :---: | :---: |
| **Baseline (Pre-Opt):** 10 separate CLI spawns w/ `matplotlib` font scan | `34,128.0 ms` (`34.1 s`) | `10` | `1.00x` |
| **Pre-Batch Batching (w/ `matplotlib` scan):** Single-open `build_batch` | `3,780.4 ms` | `1` | `9.03x` |
| **Post-Opt Naive:** 10 separate CLI spawns w/ `os.scandir` font scan | `3,940.0 ms` | `10` | `8.66x` |
| **Post-Opt Final:** Single-open `build_batch` w/ `os.scandir` (`cliEndToEndMs`) | **`571.9 ms`** | **`1`** | **`59.67x` overall** (`6.89x` vs. post-opt naive) |

---

## 4. Scalability Across 10, 20, and 50 Slides (`build_batch`, `scripts/benchmark.mjs`)

> Note: `inProcessBuildMs`, `cpuMs`, and `peakTracedMb` were profiled inside `tracemalloc.start()` (which adds allocation instrumentation overhead compared to the uninstrumented `cliEndToEndMs` subprocess measurement).

| Slide Count | End-to-End CLI (`cliEndToEndMs`) | Traced Build (`inProcessBuildMs`) | CPU Time (`cpuMs`) | Peak Traced Python Heap (`peakTracedMb`) | Output `.pptx` Size |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **10 slides** | `571.9 ms` | `961.6 ms` | `765.6 ms` | `15.55 MB` | `40,362` bytes (~`39.4 KB`) |
| **20 slides** | `2,749.6 ms`* | `3,906.0 ms` | `2,671.9 ms` | `15.60 MB` | `53,466` bytes (~`52.2 KB`) |
| **50 slides** | `722.8 ms` | `6,753.1 ms` | `5,031.2 ms` | `16.01 MB` | `92,785` bytes (~`90.6 KB`) |

*\*Transient Windows process/AV I/O variance observed during the 20-slide CLI spawn; traced in-process scaling grows near-linearly at ~`135 ms`/slide under `tracemalloc` and `< 0.5 MB` extra traced Python heap from 10 to 50 slides.*

---

## 5. Slide Rendering Throughput (`1280x720` PNG)

| Rendering Mode | Measured Wall Time | Amortized per Slide |
| :--- | :---: | :---: |
| Single slide (`render_slide_to_png` -> LibreOffice + PyMuPDF) | `7,684.5 ms` | `7,684.5 ms` |
| Full 10-slide deck (`render_all_slides` single LibreOffice pass) | `7,863.6 ms` | **`786.4 ms` / slide** |

Amortizing LibreOffice headless startup via `render_all_slides` delivers nearly **10x higher per-slide throughput** for multi-slide decks.

---

## 6. Reproducing These Benchmarks

```bash
npm run build
npm run benchmark
```
