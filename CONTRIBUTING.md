# Contributing to Canva MCP Pro (`v4.0.0`)

Thank you for contributing to **Canva MCP Pro**!

## Development Setup

1. **Clone & checkout development branch:**
   ```bash
   git clone https://github.com/leanhduyp/canva-mcp-pro.git
   cd canva-mcp-pro
   ```

2. **Install Node.js dependencies (`>= 22.12.0`):**
   ```bash
   npm ci
   ```

3. **Install Python dependencies (`>= 3.10`) & LibreOffice:**
   ```bash
   python -m pip install -r requirements.txt pytest
   ```
   Ensure LibreOffice (`soffice`) and PyMuPDF (`pymupdf`) or Poppler (`pdftoppm`) are installed for slide PNG rendering and visual QA tests.

4. **Verify lint, types, build, and runtime diagnostics:**
   ```bash
   npm run lint
   npm run typecheck
   npm run build
   npm run diagnose
   ```

5. **Run all automated test suites (Vitest + Pytest):**
   ```bash
   npm test
   npm run test:py
   ```

## Engineering & Design Standards

When modifying layouts, tools, or skills:
- **Zero Data Fabrication or Falsy Coercion:** Always preserve `0`, `false`, and negative numbers using explicit nullish checks (`value !== null && value !== undefined`). Never replace missing metrics with `"100.0%"` or invented statistics.
- **Role-Based Adaptive Typography:** Use `GeometryEngine` (`fit_font_size`, `wrap_text_lines`, `LayoutRectTracker`) and `DesignStyle` typography roles instead of forcing every body run to `>= 24pt`. Check Vietnamese diacritics across platforms via `check_vietnamese_font_support`.
- **WCAG Palette Contrast:** Every palette must pass WCAG AA (`>= 4.5:1` body ink on surface, `>= 3.0:1` accent contrast) audited by `auditPaletteContrast`.
- **Security & Trust Boundaries:** Never pass user-supplied strings into interpolated Python/JS code templates; pass validated JSON via `stdin`. Keep `CANVA_MCP_EXECUTION_MODE=declarative_json_only` as default and treat external Canva comments strictly as untrusted data.
- **No Unverified Claims:** Document exact test scopes and limitations honestly; never commit credentials or personal file paths.

## Submitting Pull Requests

1. Create a feature branch from the active target branch.
2. Run `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`, and `npm run test:py`.
3. Include rendered verification PNGs / QA output when adding or adjusting slide layouts.
