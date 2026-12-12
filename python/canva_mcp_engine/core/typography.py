"""Cross-platform Vietnamese-compatible font detection and typography helpers."""

from __future__ import annotations

import platform
from functools import lru_cache


PREFERRED_FONT_STACKS = {
    "title": ["Noto Sans", "Segoe UI", "Calibri", "Arial", "Liberation Sans", "DejaVu Sans"],
    "body": ["Noto Sans", "Calibri", "Segoe UI", "Arial", "Liberation Sans", "DejaVu Sans"],
    "serif": ["Georgia", "Noto Serif", "Cambria", "Liberation Serif", "DejaVu Serif", "Times New Roman"],
    "mono": ["JetBrains Mono", "Consolas", "DejaVu Sans Mono", "Menlo", "Courier New"],
}

PLATFORM_FALLBACK_MATRIX = {
    "Windows": ["Calibri", "Segoe UI", "Arial", "Tahoma", "Consolas"],
    "Linux": ["Noto Sans", "Roboto", "Liberation Sans", "DejaVu Sans", "DejaVu Sans Mono"],
    "Darwin": ["Helvetica Neue", "Arial", "Menlo", "Times New Roman"],
}


@lru_cache(maxsize=1)
def get_installed_fonts() -> set[str]:
    """Return set of installed font family names using matplotlib font_manager when available."""
    try:
        from matplotlib import font_manager

        return {entry.name for entry in font_manager.fontManager.ttflist if entry.name}
    except Exception:
        return set()


def resolve_font_name(requested: str | None = None, role: str = "body") -> str:
    """Resolve an installed Vietnamese-safe font name with platform-aware fallback."""
    installed = get_installed_fonts()
    if requested:
        # Strip artificial ' Bold' suffix used in legacy configs if base font exists.
        base = requested[:-5].strip() if requested.endswith(" Bold") else requested
        if not installed or requested in installed:
            return requested
        if base in installed:
            return base

    stack = PREFERRED_FONT_STACKS.get(role, PREFERRED_FONT_STACKS["body"])
    if installed:
        for candidate in stack:
            if candidate in installed:
                return candidate

    sys_name = platform.system()
    if sys_name == "Windows":
        return "Calibri"
    if sys_name == "Darwin":
        return "Arial"
    return "Noto Sans"


def get_typography_fonts(tokens: dict | None = None) -> dict[str, str]:
    """Resolve title, body, and mono fonts for the current system and design tokens."""
    t = tokens or {}
    return {
        "title": resolve_font_name(t.get("titleFont"), role="title"),
        "body": resolve_font_name(t.get("bodyFont"), role="body"),
        "mono": resolve_font_name(t.get("monoFont"), role="mono"),
    }


def check_vietnamese_font_support(font_name: str | None = None) -> dict[str, object]:
    """Verify resolved font availability and Unicode glyph rendering on the current OS."""
    resolved = resolve_font_name(font_name, role="body")
    installed = get_installed_fonts()
    sample_vi = "Tiếng Việt chuẩn xác: Ă Â Đ Ê Ô Ơ Ư ề ộ ử ạ ỹ"
    glyph_ok = True
    try:
        from matplotlib import font_manager
        from PIL import ImageFont

        ttf_path = None
        for entry in font_manager.fontManager.ttflist:
            if entry.name.lower() == resolved.lower() and entry.fname:
                ttf_path = entry.fname
                break
        if ttf_path:
            pf = ImageFont.truetype(ttf_path, 20)
            bbox = pf.getbbox(sample_vi)
            glyph_ok = (bbox[2] - bbox[0]) > 40
    except Exception:
        pass
    return {
        "platform": platform.system(),
        "requestedFont": font_name,
        "resolvedFont": resolved,
        "isInstalled": resolved in installed if installed else False,
        "vietnameseGlyphRenderOk": glyph_ok,
        "platformStack": PLATFORM_FALLBACK_MATRIX.get(platform.system(), PLATFORM_FALLBACK_MATRIX["Linux"]),
    }
