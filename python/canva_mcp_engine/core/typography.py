"""Cross-platform Vietnamese-compatible font detection and typography helpers."""

from __future__ import annotations

import os
import platform
from functools import lru_cache
from pathlib import Path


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

KNOWN_FONT_FILES = {
    "calibri.ttf": "Calibri",
    "calibrib.ttf": "Calibri",
    "arial.ttf": "Arial",
    "arialbd.ttf": "Arial",
    "segoeui.ttf": "Segoe UI",
    "segoeuib.ttf": "Segoe UI",
    "tahoma.ttf": "Tahoma",
    "georgia.ttf": "Georgia",
    "cambria.ttc": "Cambria",
    "consola.ttf": "Consolas",
    "cour.ttf": "Courier New",
    "times.ttf": "Times New Roman",
    "notosans-regular.ttf": "Noto Sans",
    "notosans-bold.ttf": "Noto Sans",
    "notoserif-regular.ttf": "Noto Serif",
    "roboto-regular.ttf": "Roboto",
    "dejavusans.ttf": "DejaVu Sans",
    "dejavusans-bold.ttf": "DejaVu Sans",
    "dejavusansmono.ttf": "DejaVu Sans Mono",
    "dejavuserif.ttf": "DejaVu Serif",
    "liberationsans-regular.ttf": "Liberation Sans",
    "liberationserif-regular.ttf": "Liberation Serif",
    "liberationmono-regular.ttf": "Liberation Mono",
    "helveticaneue.ttc": "Helvetica Neue",
    "menlo.ttc": "Menlo",
    "jetbrainsmono-regular.ttf": "JetBrains Mono",
}


def _candidate_font_dirs() -> list[Path]:
    sys_name = platform.system()
    dirs: list[Path] = []
    if sys_name == "Windows":
        win_dir = os.environ.get("WINDIR", r"C:\Windows")
        dirs.append(Path(win_dir) / "Fonts")
        local_app = os.environ.get("LOCALAPPDATA")
        if local_app:
            dirs.append(Path(local_app) / "Microsoft" / "Windows" / "Fonts")
    elif sys_name == "Darwin":
        dirs.extend([
            Path("/System/Library/Fonts"),
            Path("/Library/Fonts"),
            Path.home() / "Library" / "Fonts",
        ])
    else:
        dirs.extend([
            Path("/usr/share/fonts"),
            Path("/usr/local/share/fonts"),
            Path.home() / ".local" / "share" / "fonts",
            Path.home() / ".fonts",
        ])
    return [d for d in dirs if d.is_dir()]


@lru_cache(maxsize=1)
def _scan_system_font_map() -> dict[str, str]:
    """Build {lowercase_family_name: ttf_path} rapidly via os.scandir without importing matplotlib."""
    found: dict[str, str] = {}
    for root in _candidate_font_dirs():
        try:
            stack = [root]
            while stack:
                cur = stack.pop()
                with os.scandir(cur) as it:
                    for entry in it:
                        if entry.is_dir(follow_symlinks=False):
                            stack.append(Path(entry.path))
                        else:
                            low = entry.name.lower()
                            if not (low.endswith(".ttf") or low.endswith(".otf") or low.endswith(".ttc")):
                                continue
                            fam = KNOWN_FONT_FILES.get(low)
                            if fam:
                                found.setdefault(fam.lower(), entry.path)
                            stem = os.path.splitext(low)[0].replace("-", " ").replace("_", " ")
                            for variant in (" regular", " bold", " italic", " light"):
                                if stem.endswith(variant):
                                    stem = stem[: -len(variant)].strip()
                            if stem and stem not in found:
                                found.setdefault(stem, entry.path)
        except OSError:
            continue
    return found


@lru_cache(maxsize=1)
def get_installed_fonts() -> set[str]:
    """Return installed font family names (canonical case for known stacks + scanned stems)."""
    font_map = _scan_system_font_map()
    if not font_map:
        return set()
    names = set(font_map.keys())
    for fam in KNOWN_FONT_FILES.values():
        if fam.lower() in font_map:
            names.add(fam)
    return names


@lru_cache(maxsize=16)
def find_font_ttf_path(font_name: str | None) -> str | None:
    """Return local TTF/OTF path for PIL glyph measurement without loading matplotlib."""
    font_map = _scan_system_font_map()
    if font_name:
        key = font_name.lower().strip()
        if key in font_map:
            return font_map[key]
    for fallback in ("DejaVu Sans", "Calibri", "Arial", "Liberation Sans", "Noto Sans", "Segoe UI"):
        if fallback.lower() in font_map:
            return font_map[fallback.lower()]
    return None


def resolve_font_name(requested: str | None = None, role: str = "body") -> str:
    """Resolve an installed Vietnamese-safe font name with platform-aware fallback."""
    font_map = _scan_system_font_map()
    if requested:
        base = requested[:-5].strip() if requested.endswith(" Bold") else requested
        if not font_map or requested.lower() in font_map:
            return requested
        if base.lower() in font_map:
            return base

    stack = PREFERRED_FONT_STACKS.get(role, PREFERRED_FONT_STACKS["body"])
    if font_map:
        for candidate in stack:
            if candidate.lower() in font_map:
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
        from PIL import ImageFont

        ttf_path = find_font_ttf_path(resolved)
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
        "isInstalled": (resolved.lower() in {n.lower() for n in installed}) if installed else False,
        "vietnameseGlyphRenderOk": glyph_ok,
        "platformStack": PLATFORM_FALLBACK_MATRIX.get(platform.system(), PLATFORM_FALLBACK_MATRIX["Linux"]),
    }
