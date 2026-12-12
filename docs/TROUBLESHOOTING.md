# Troubleshooting Guide (`canva-mcp-pro` v4.0.0)

## 1. Windows PowerShell Blocks `npm` / `npx` Scripts
**Symptom:** Running `npm test` in PowerShell raises `File ...\npm.ps1 cannot be loaded because running scripts is disabled on this system.`  
**Fix:** Invoke `npm.cmd` and `npx.cmd` instead (e.g., `npm.cmd run build`, `npm.cmd test`), or allow local scripts in PowerShell per your organization policy.

---

## 2. `LibreOffice` or `PyMuPDF` Not Found During Rendering / Visual QA
**Symptom:** `presentation_render_preview`, `canva_export_slide_thumbnail`, or `presentation_export` reports missing `soffice` or `pymupdf`/`pdftoppm`.  
**Diagnosis:**
```bash
npm run diagnose
```
**Fixes:**
- **Windows:** Install LibreOffice Desktop (`C:\Program Files\LibreOffice\program\soffice.exe`) or set `LIBREOFFICE_BIN` to the full `soffice.exe` path. Ensure Python packages from `requirements.txt` (`PyMuPDF`) are installed in the Python environment used by `PYTHON_BIN`.
- **Ubuntu/Debian:**
  ```bash
  sudo apt-get install -y libreoffice-impress poppler-utils fonts-noto-core fonts-dejavu-core
  ```
- **macOS:** Install LibreOffice (`brew install --cask libreoffice`) or point `LIBREOFFICE_BIN=/Applications/LibreOffice.app/Contents/MacOS/soffice`.

---

## 3. `PATH_ACCESS_DENIED` When Accessing `.pptx` or Dataset Files
**Symptom:** Tool returns `PATH_ACCESS_DENIED: Path ... is outside allowed workspaces`.  
**Cause:** `CANVA_MCP_ALLOWED_WORKSPACES` is set and blocks reading/writing files outside the allowlisted directories (including symlink targets resolving outside).  
**Fix:** Add the presentation project folder to `CANVA_MCP_ALLOWED_WORKSPACES` (comma-separated) in your MCP client config `env`.

---

## 4. `AUTH_REQUIRED` on Canva Cloud Tools (`canva_sync_to_cloud`, etc.)
**Symptom:** Cloud tools return `status: "AUTH_REQUIRED"`.  
**Cause:** v4.0.0 no longer mocks fake cloud URLs or Design IDs in production when no Canva OAuth token is present.  
**Fix:** Complete OAuth setup per [CANVA_SETUP.md](CANVA_SETUP.md) to set `CANVA_ACCESS_TOKEN` / client credentials, or keep working with local `presentation_*` and offline PPTX tools (which need no token).

---

## 5. `REMOTE_COMMENT_UNTRUSTED_EXECUTION_BLOCKED` on `canva_auto_fix_from_comment`
**Symptom:** Passing both `thread_id` and `confirm_apply: true` is refused.  
**Cause:** External Canva comments from third parties are treated as untrusted prompt data and are blocked from automatically modifying local `.pptx` files or posting replies.  
**Fix:** Inspect the comment first via `canva_read_design_comments`, preview changes locally with `preview_mode: true`, or apply explicit local edits via `presentation_update_element` / `canva_execute_layout_script`.

---

## 6. Vietnamese Diacritics Render Incorrectly in Charts or Linux PDF Export
**Symptom:** Missing glyphs or tofu boxes (`□`) appear on Ubuntu/Docker containers.  
**Fix:** Ensure `fonts-noto-core` and `fonts-dejavu-core` are installed on Linux (included in `Dockerfile`), and run `presentation_apply_theme` with a Unicode-verified font (`Segoe UI`, `Noto Sans`, `DejaVu Sans`, or `Liberation Sans`).

---

## 7. `FILE_ALREADY_EXISTS` or Accidental Overwrite Recovery
**Fix:**
- Pass `overwrite: true` to `presentation_create` only when intending to replace an existing file.
- Automatic pre-write backups are stored in `.canva-mcp-backups/` adjacent to your `.pptx`. Restore cleanly with `presentation_restore`.
