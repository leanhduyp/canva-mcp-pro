# Architecture & Engineering Decisions (`DECISIONS.md`)

## ADR-001: Modular Python Engine via JSON Stdin / Temp File
- **Decision:** Move Python presentation code out of TypeScript template literals into `python/canva_mcp_engine/` package, communicating via JSON (`stdin` or temporary JSON file) instead of string interpolation.
- **Rationale:** Eliminates `NameError` regressions, escaping bugs (`'''`), and injection risks from user strings in `.py` source files, and enables direct `pytest` unit testing and code coverage measurement.

## ADR-002: Strict Live vs Mock Canva Client Separation & Honest Capability Errors
- **Decision:** Split `CanvaClient` into `LiveCanvaClient` and `MockCanvaClient`. Without credentials, `LiveCanvaClient` returns structured `AUTH_REQUIRED` (never mock designs/URLs/IDs). Unsupported Canva operations (in-place slide mutation, two-way sync, nonexistent `/v1/brand-kits` endpoint, listing all comment threads without a `threadId`) return structured `UNSUPPORTED_CAPABILITY` with explanation.
- **Rationale:** Verified against `https://www.canva.dev/sources/connect/api/latest/api.yml`.

## ADR-003: Backward-Compatible Coordinate System & New 16:9 Grid
- **Decision:** Keep existing `20.0" x 11.25"` (16:9 widescreen) slide canvas as default when editing or creating decks for backward compatibility with existing v3 tools, while supporting standard `13.333" x 7.5"` (or custom inches) in `presentation_create` / Geometry Engine with proportional scaling across all layout math.
- **Rationale:** Existing tools and decks use `20.0" x 11.25"`; normalizing geometry relative to `(slide_width, slide_height)` makes all 25 layouts responsive to any 16:9 slide dimensions.

## ADR-004: Visual Rendering Backend Selection
- **Decision:** On Windows, detect PowerPoint COM availability first (without `-ExecutionPolicy Bypass`); if unavailable (e.g., this environment lacks `win32com`/Office COM), use LibreOffice headless (`soffice --headless --convert-to pdf`) + PyMuPDF (`pymupdf`) or `pdftoppm` (`poppler`) to render exact PNGs of every slide. Never generate synthetic blank placeholder PNGs as "rendered thumbnails".
- **Rationale:** Environment inspection verified LibreOffice (`C:\Program Files\LibreOffice\program\soffice.exe`) and `pymupdf` 1.28.2 are available locally, and `Dockerfile` already installs `libreoffice-impress` + `poppler-utils`.

## ADR-005: Default Execution Mode Security
- **Decision:** `canva_execute_layout_script` defaults to `declarative_json_only`. Arbitrary `python`/`javascript` script execution is disabled by default (`ARBITRARY_CODE_EXECUTION_DISABLED`). Even in opt-in dev mode, never document regex blocklists as a security sandbox.
- **Rationale:** Node/Python regex token filters cannot reliably contain arbitrary dynamic execution; real safety comes from deterministic declarative JSON operations.
