"""Cross-platform slide rendering via optional PowerPoint COM (Windows) or LibreOffice headless + PyMuPDF/Poppler."""

from __future__ import annotations

import os
import platform
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any


def find_soffice_executable() -> str | None:
    """Locate LibreOffice soffice executable across Windows, macOS, and Linux."""
    env_bin = os.environ.get("LIBREOFFICE_BIN")
    if env_bin and Path(env_bin).is_file():
        return env_bin

    for name in ("soffice", "libreoffice"):
        found = shutil.which(name)
        if found:
            return found

    candidates: list[str] = []
    sys_name = platform.system()
    if sys_name == "Windows":
        candidates = [
            r"C:\Program Files\LibreOffice\program\soffice.exe",
            r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
        ]
    elif sys_name == "Darwin":
        candidates = [
            "/Applications/LibreOffice.app/Contents/MacOS/soffice",
            "/opt/homebrew/bin/soffice",
        ]
    else:
        candidates = ["/usr/bin/soffice", "/usr/bin/libreoffice", "/usr/local/bin/soffice"]

    for cand in candidates:
        if Path(cand).is_file():
            return cand
    return None


def _try_powerpoint_com_to_pdf(ppt_file: Path, pdf_out: Path) -> bool:
    """On Windows with Microsoft PowerPoint installed (pywin32), export PPTX -> PDF via COM."""
    if platform.system() != "Windows":
        return False
    if os.environ.get("CANVA_MCP_DISABLE_COM", "").lower() in ("1", "true", "yes"):
        return False
    try:
        import win32com.client  # type: ignore
    except ImportError:
        return False

    ppt_app = None
    deck = None
    try:
        ppt_app = win32com.client.DispatchEx("PowerPoint.Application")
        deck = ppt_app.Presentations.Open(str(ppt_file), ReadOnly=True, Untitled=False, WithWindow=False)
        # 32 == ppSaveAsPDF
        deck.SaveAs(str(pdf_out), 32)
        return pdf_out.is_file() and pdf_out.stat().st_size > 0
    except Exception:
        return False
    finally:
        if deck is not None:
            try:
                deck.Close()
            except Exception:
                pass
        if ppt_app is not None:
            try:
                ppt_app.Quit()
            except Exception:
                pass


def export_presentation_to_pdf(ppt_file: Path, pdf_dest: Path, *, prefer_com: bool = True) -> tuple[Path, str]:
    """Convert a PPTX presentation to PDF via PowerPoint COM (Windows if available) or LibreOffice headless."""
    pdf_dest.parent.mkdir(parents=True, exist_ok=True)
    if prefer_com and _try_powerpoint_com_to_pdf(ppt_file, pdf_dest):
        return pdf_dest, "powerpoint_com"

    soffice = find_soffice_executable()
    if not soffice:
        raise RuntimeError(
            "LibreOffice (soffice) was not found and PowerPoint COM is unavailable. Real slide rendering requires one of them."
        )

    with tempfile.TemporaryDirectory(prefix="canva_mcp_lo_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        profile_uri = (tmp_path / "lo_profile").as_uri()
        proc = subprocess.run(
            [
                soffice,
                f"-env:UserInstallation={profile_uri}",
                "--headless",
                "--norestore",
                "--convert-to",
                "pdf",
                "--outdir",
                str(tmp_path),
                str(ppt_file),
            ],
            capture_output=True,
            text=True,
            timeout=180,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"LibreOffice PDF conversion failed (exit {proc.returncode}): {proc.stderr.strip() or proc.stdout.strip()}"
            )

        pdf_file = tmp_path / f"{ppt_file.stem}.pdf"
        if not pdf_file.is_file():
            pdfs = list(tmp_path.glob("*.pdf"))
            if not pdfs:
                raise RuntimeError("LibreOffice finished without producing a PDF file.")
            pdf_file = pdfs[0]

        shutil.copyfile(pdf_file, pdf_dest)
    return pdf_dest, "libreoffice"


def _render_pdf_page_to_png(
    pdf_path: Path,
    slide_number: int,
    output_png: Path,
    target_width: int = 1920,
    target_height: int = 1080,
    backend_prefix: str = "libreoffice",
) -> dict[str, Any]:
    """Render a 1-based page from a PDF into a PNG using PyMuPDF or pdftoppm."""
    try:
        import pymupdf  # type: ignore

        doc = pymupdf.open(str(pdf_path))
        try:
            total_pages = len(doc)
            if slide_number < 1 or slide_number > total_pages:
                raise IndexError(
                    f"Slide {slide_number} is out of range (presentation has {total_pages} slide(s))."
                )
            page = doc[slide_number - 1]
            rect = page.rect
            zoom_x = target_width / max(rect.width, 1.0)
            zoom_y = target_height / max(rect.height, 1.0)
            mat = pymupdf.Matrix(zoom_x, zoom_y)
            pix = page.get_pixmap(matrix=mat, alpha=False)
            output_png.parent.mkdir(parents=True, exist_ok=True)
            pix.save(str(output_png))
            return {
                "renderer": f"{backend_prefix}+pymupdf",
                "width": pix.width,
                "height": pix.height,
                "totalSlides": total_pages,
            }
        finally:
            doc.close()
    except ImportError:
        pdftoppm = shutil.which("pdftoppm")
        if not pdftoppm:
            raise RuntimeError(
                "Neither PyMuPDF (pymupdf) nor poppler (pdftoppm) is available to rasterize PDF."
            )
        prefix = output_png.parent / f".page_{slide_number}"
        proc = subprocess.run(
            [
                pdftoppm,
                "-png",
                "-r",
                "150",
                "-f",
                str(slide_number),
                "-l",
                str(slide_number),
                "-singlefile",
                str(pdf_path),
                str(prefix),
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
        if proc.returncode != 0:
            raise RuntimeError(f"pdftoppm failed: {proc.stderr.strip()}")
        generated = prefix.with_suffix(".png")
        if not generated.is_file():
            raise RuntimeError("pdftoppm produced no PNG output.")
        from PIL import Image

        with Image.open(generated) as im:
            resized = im.resize((target_width, target_height))
            output_png.parent.mkdir(parents=True, exist_ok=True)
            resized.save(output_png, format="PNG")
        generated.unlink(missing_ok=True)
        return {
            "renderer": f"{backend_prefix}+pdftoppm",
            "width": target_width,
            "height": target_height,
        }


def render_slide_to_png(
    presentation_path: str,
    slide_number: int,
    output_png_path: str,
    width: int = 1920,
    height: int = 1080,
) -> dict[str, Any]:
    """Render a single PPTX slide to PNG via COM/LibreOffice -> PDF -> PNG."""
    ppt_file = Path(presentation_path).resolve()
    if not ppt_file.is_file():
        raise FileNotFoundError(f"Presentation file not found: '{presentation_path}'")

    import pptx

    prs = pptx.Presentation(str(ppt_file))
    total_slides = len(prs.slides)
    if slide_number < 1 or slide_number > total_slides:
        raise IndexError(
            f"Slide number {slide_number} is out of range (presentation has {total_slides} slide(s))."
        )

    out_png = Path(output_png_path).resolve()
    with tempfile.TemporaryDirectory(prefix="canva_mcp_pdf_") as tmp_dir:
        pdf_path, backend = export_presentation_to_pdf(ppt_file, Path(tmp_dir) / f"{ppt_file.stem}.pdf")
        meta = _render_pdf_page_to_png(
            pdf_path,
            slide_number,
            out_png,
            target_width=width,
            target_height=height,
            backend_prefix=backend,
        )

    return {
        "ok": True,
        "outputPath": str(out_png),
        "slideNumber": slide_number,
        **meta,
    }


def render_all_slides(
    presentation_path: str,
    output_dir: str,
    *,
    width: int = 1920,
    height: int = 1080,
    pdf_output_path: str | None = None,
    contact_sheet_path: str | None = None,
    contact_cols: int = 4,
) -> dict[str, Any]:
    """Convert PPTX -> PDF once and rasterize every slide to PNG + optional contact sheet."""
    ppt_file = Path(presentation_path).resolve()
    if not ppt_file.is_file():
        raise FileNotFoundError(f"Presentation file not found: '{presentation_path}'")

    out_dir = Path(output_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    pdf_target = Path(pdf_output_path).resolve() if pdf_output_path else (out_dir / f"{ppt_file.stem}.pdf")
    pdf_path, backend = export_presentation_to_pdf(ppt_file, pdf_target)

    png_paths: list[str] = []
    try:
        import pymupdf  # type: ignore

        doc = pymupdf.open(str(pdf_path))
        try:
            total = len(doc)
            for idx in range(total):
                page = doc[idx]
                rect = page.rect
                mat = pymupdf.Matrix(width / max(rect.width, 1.0), height / max(rect.height, 1.0))
                pix = page.get_pixmap(matrix=mat, alpha=False)
                out_png = out_dir / f"slide_{idx + 1:02d}.png"
                pix.save(str(out_png))
                png_paths.append(str(out_png))
        finally:
            doc.close()
        renderer = f"{backend}+pymupdf"
    except ImportError:
        import pptx

        prs = pptx.Presentation(str(ppt_file))
        total = len(prs.slides)
        for idx in range(1, total + 1):
            out_png = out_dir / f"slide_{idx:02d}.png"
            _render_pdf_page_to_png(pdf_path, idx, out_png, target_width=width, target_height=height, backend_prefix=backend)
            png_paths.append(str(out_png))
        renderer = f"{backend}+pdftoppm"

    cs_out = None
    if contact_sheet_path and png_paths:
        from PIL import Image, ImageDraw

        thumb_w, thumb_h = 480, max(200, int(round(480 * (height / max(1, width)))))
        pad = 20
        cols = max(1, min(contact_cols, len(png_paths)))
        rows = (len(png_paths) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * thumb_w + (cols + 1) * pad, rows * thumb_h + (rows + 1) * pad), (241, 245, 249))
        draw = ImageDraw.Draw(sheet)
        for idx, p_str in enumerate(png_paths):
            r, c = divmod(idx, cols)
            x = pad + c * (thumb_w + pad)
            y = pad + r * (thumb_h + pad)
            with Image.open(p_str) as im:
                resized = im.convert("RGB").resize((thumb_w, thumb_h))
                sheet.paste(resized, (x, y))
            draw.rectangle([x, y, x + thumb_w - 1, y + thumb_h - 1], outline=(100, 116, 139), width=2)
            draw.rectangle([x + 6, y + 6, x + 52, y + 28], fill=(15, 23, 42))
            draw.text((x + 12, y + 11), f"#{idx + 1:02d}", fill=(255, 255, 255))

        cs_path = Path(contact_sheet_path).resolve()
        cs_path.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(cs_path, format="PNG")
        cs_out = str(cs_path)

    return {
        "ok": True,
        "renderer": renderer,
        "pdfPath": str(pdf_path),
        "slideCount": len(png_paths),
        "pngPaths": png_paths,
        "contactSheetPath": cs_out,
    }
