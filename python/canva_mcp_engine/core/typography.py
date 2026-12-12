"""Cross-platform Vietnamese-compatible font detection and typography helpers."""

from __future__ import annotations

import platform
from functools import lru_cache


PREFERRED_FONT_STACKS = {
    "title": ["Bai Jamjuree", "Noto Sans", "Roboto", "Calibri", "Arial", "DejaVu Sans"],
    "body": ["Bai Jamjuree", "Noto Sans", "Roboto", "Calibri", "Arial", "DejaVu Sans"],
    "mono": ["JetBrains Mono", "Consolas", "DejaVu Sans Mono", "Courier New"],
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
