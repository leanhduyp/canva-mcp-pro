"""Color palette parsing, WCAG contrast math, and design-token normalization."""

from __future__ import annotations

from typing import Any

from pptx.dml.color import RGBColor


DEFAULT_COLORS = {
    "bg": "#FFFFFF",
    "surface": "#F8FAFC",
    "ink": "#0F172A",
    "muted": "#475569",
    "accent": "#153898",
    "accentInk": "#FFFFFF",
    "secondary": "#0284C7",
    "gold": "#D97706",
}


def parse_hex_tuple(hex_value: str | None, default: tuple[int, int, int] = (0, 0, 0)) -> tuple[int, int, int]:
    """Parse a #RGB or #RRGGBB hex string into an (r, g, b) tuple."""
    if not hex_value:
        return default
    clean = str(hex_value).strip().lstrip("#")
    if len(clean) == 3:
        clean = "".join(ch * 2 for ch in clean)
    if len(clean) != 6:
        return default
    try:
        return (int(clean[0:2], 16), int(clean[2:4], 16), int(clean[4:6], 16))
    except ValueError:
        return default


def to_rgb_color(hex_value: str | None, default: tuple[int, int, int] = (0, 0, 0)) -> RGBColor:
    """Convert hex color string to python-pptx RGBColor."""
    r, g, b = parse_hex_tuple(hex_value, default)
    return RGBColor(r, g, b)


def relative_luminance(rgb: tuple[int, int, int]) -> float:
    """Compute WCAG 2.1 relative luminance for an sRGB color."""
    channels = []
    for c in rgb:
        s = c / 255.0
        channels.append(s / 12.92 if s <= 0.03928 else ((s + 0.055) / 1.055) ** 2.4)
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]


def contrast_ratio(rgb1: tuple[int, int, int], rgb2: tuple[int, int, int]) -> float:
    """Compute WCAG contrast ratio between two RGB colors."""
    l1 = relative_luminance(rgb1)
    l2 = relative_luminance(rgb2)
    lighter, darker = max(l1, l2), min(l1, l2)
    return (lighter + 0.05) / (darker + 0.05)


def ensure_accessible_fg(
    bg_rgb: tuple[int, int, int],
    preferred_rgb: tuple[int, int, int],
    min_ratio: float = 4.5,
) -> RGBColor:
    """Return preferred foreground color if contrast meets threshold, else high-contrast ink."""
    if contrast_ratio(bg_rgb, preferred_rgb) >= min_ratio:
        return RGBColor(*preferred_rgb)
    dark = (15, 23, 42)
    light = (248, 250, 252)
    chosen = dark if contrast_ratio(bg_rgb, dark) >= contrast_ratio(bg_rgb, light) else light
    return RGBColor(*chosen)


def resolve_palette_tokens(palette: dict[str, Any] | None) -> dict[str, Any]:
    """Build normalized RGBColor and tuple tokens from a palette dictionary."""
    raw = palette or {}
    merged = {k: (raw.get(k) or DEFAULT_COLORS[k]) for k in DEFAULT_COLORS}

    bg_tuple = parse_hex_tuple(merged["bg"], (255, 255, 255))
    surface_tuple = parse_hex_tuple(merged["surface"], (248, 250, 252))
    ink_tuple = parse_hex_tuple(merged["ink"], (15, 23, 42))
    muted_tuple = parse_hex_tuple(merged["muted"], (71, 85, 105))
    accent_tuple = parse_hex_tuple(merged["accent"], (21, 56, 152))
    accent_ink_tuple = parse_hex_tuple(merged["accentInk"], (255, 255, 255))
    secondary_tuple = parse_hex_tuple(merged["secondary"], (2, 132, 199))
    gold_tuple = parse_hex_tuple(merged["gold"], (217, 119, 6))

    is_dark = relative_luminance(surface_tuple) < 0.25

    return {
        "raw": merged,
        "is_dark": is_dark,
        "bg_tuple": bg_tuple,
        "surface_tuple": surface_tuple,
        "ink_tuple": ink_tuple,
        "accent_tuple": accent_tuple,
        "bg": RGBColor(*bg_tuple),
        "surface": RGBColor(*surface_tuple),
        "ink": ensure_accessible_fg(surface_tuple, ink_tuple, 4.5),
        "muted": ensure_accessible_fg(surface_tuple, muted_tuple, 3.0),
        "accent": RGBColor(*accent_tuple),
        "accent_on_surface": ensure_accessible_fg(surface_tuple, accent_tuple, 3.0),
        "accent_ink": ensure_accessible_fg(accent_tuple, accent_ink_tuple, 4.5),
        "secondary": RGBColor(*secondary_tuple),
        "gold": RGBColor(*gold_tuple),
        # Status card semantics adapted to light vs dark surfaces
        "success_bg": RGBColor(0x06, 0x37, 0x24) if is_dark else RGBColor(0xF0, 0xFD, 0xF4),
        "success_border": RGBColor(0x22, 0xC5, 0x5E),
        "success_ink": RGBColor(0x86, 0xEF, 0xAC) if is_dark else RGBColor(0x15, 0x80, 0x3D),
        "danger_bg": RGBColor(0x3F, 0x11, 0x15) if is_dark else RGBColor(0xFE, 0xF2, 0xF2),
        "danger_border": RGBColor(0xF8, 0x71, 0x71),
        "danger_ink": RGBColor(0xFC, 0xA5, 0xA5) if is_dark else RGBColor(0xB9, 0x1C, 0x1C),
        "warning_bg": RGBColor(0x3B, 0x26, 0x06) if is_dark else RGBColor(0xFF, 0xFB, 0xEB),
        "warning_border": RGBColor(0xF5, 0x9E, 0x0B),
        "warning_ink": RGBColor(0xFC, 0xD3, 0x4D) if is_dark else RGBColor(0x92, 0x40, 0x0E),
        "info_bg": RGBColor(0x0F, 0x28, 0x47) if is_dark else RGBColor(0xEF, 0xF6, 0xFF),
        "info_border": RGBColor(0x3B, 0x82, 0xF6),
        "info_ink": RGBColor(0x93, 0xC5, 0xFD) if is_dark else RGBColor(0x1D, 0x4E, 0xD8),
    }
