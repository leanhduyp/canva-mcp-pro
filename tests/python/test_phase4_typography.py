"""Phase 4 tests: Cross-platform Vietnamese font resolution and glyph support."""

from canva_mcp_engine.core.typography import check_vietnamese_font_support


def test_vietnamese_font_fallback_and_glyphs():
    res = check_vietnamese_font_support("Bai Jamjuree")
    assert res["resolvedFont"]
    assert res["vietnameseGlyphRenderOk"] is True
    assert len(res["platformStack"]) >= 3
