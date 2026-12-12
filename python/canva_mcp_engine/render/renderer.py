"""Real cross-platform slide rendering via LibreOffice headless + PyMuPDF/Poppler (no fake placeholders)."""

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


def _render_pdf_page_to_png(
    pdf_path: Path,
    slide_number: int,
    output_png: Path,
    target_width: int = 1920,
    target_height: int = 1080,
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
                "renderer": "libreoffice+pymupdf",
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
            "renderer": "libreoffice+pdftoppm",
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
    """Render a real PPTX slide to PNG via LibreOffice headless -> PDF -> PNG."""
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

    soffice = find_soffice_executable()
    if not soffice:
        raise RuntimeError(
            "LibreOffice (soffice) was not found. Real slide rendering requires LibreOffice or PowerPoint COM."
        )

    out_png = Path(output_png_path).resolve()
    with tempfile.TemporaryDirectory(prefix="canva_mcp_render_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        profile_dir = tmp_path / "lo_profile"
        profile_uri = profile_dir.as_uri()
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
            timeout=120,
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

        meta = _render_pdf_page_to_png(
            pdf_file, slide_number, out_png, target_width=width, target_height=height
        )

    return {
        "ok": True,
        "outputPath": str(out_png),
        "slideNumber": slide_number,
        **meta,
    }
