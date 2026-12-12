import { describe, expect, it } from "vitest";
import {
  DESIGN_STYLES,
  DesignStyleId,
  auditAntiGenericDesign,
  auditPaletteContrast,
  getDesignStyle,
  listDesignStyles,
  resolveDesignTokenSet,
} from "../src/design/index.js";
import {
  TASTE_PALETTES,
  getTastePalette,
  listTastePalettes,
} from "../src/taste/palettes.js";
import { validateSlideCopy } from "../src/taste/taste-rules.js";

describe("Phase 4 — Professional Design System & Palette WCAG Audit", () => {
  it("audits all active Taste Palettes: zero duplicates and 100% WCAG AA pass", () => {
    const palettes = listTastePalettes();
    expect(palettes.length).toBeGreaterThanOrEqual(40);

    const signatures = new Set<string>();
    const failures: string[] = [];

    for (const p of palettes) {
      const sig = `${p.surface.toLowerCase()}|${p.bg.toLowerCase()}|${p.accent.toLowerCase()}`;
      expect(signatures.has(sig)).toBe(false);
      signatures.add(sig);

      const res = auditPaletteContrast(p);
      if (!res.pass) {
        failures.push(`${p.id}: ${res.failures.join(", ")}`);
      }
    }

    expect(failures).toEqual([]);
  });

  it("maps retired low-contrast/duplicate palette IDs gracefully to accessible alternatives", () => {
    for (const retired of ["white-mint-tiles", "black-crimson", "blue-red-black", "paper-grey-brass"]) {
      expect(TASTE_PALETTES[retired]).toBeUndefined();
      const resolved = getTastePalette(retired);
      expect(auditPaletteContrast(resolved).pass).toBe(true);
    }
  });

  it("supports all 13 Design Styles with centralized tokens and accessible palettes", () => {
    const expectedIds: DesignStyleId[] = [
      "academic-research",
      "modern-minimal",
      "editorial",
      "corporate",
      "scientific",
      "data-visualization",
      "dark-technology",
      "swiss-typography",
      "startup-pitch-deck",
      "executive-dashboard",
      "japanese-minimalism",
      "clean-white",
      "premium-dark",
    ];
    const styles = listDesignStyles();
    expect(styles).toHaveLength(13);
    expect(new Set(styles.map((s) => s.id))).toEqual(new Set(expectedIds));

    for (const id of expectedIds) {
      const style = getDesignStyle(id);
      expect(style.id).toBe(id);
      const bundle = resolveDesignTokenSet(id);
      expect(auditPaletteContrast(bundle.palette).pass).toBe(true);
      expect(bundle.typography.fallbacks.vietnameseSafe).toBe(true);
      expect(bundle.visualHierarchy.allowGradients).toBe(false);
      expect(bundle.visualHierarchy.allowDecorativeEmoji).toBe(false);
    }
    expect(Object.keys(DESIGN_STYLES)).toHaveLength(13);
  });

  it("detects Vietnamese & English AI slop and anti-generic violations accurately", () => {
    const viCopy = validateSlideCopy([
      "Giải pháp toàn diện mang tính cách mạng hóa và đột phá chưa từng có 🚀🔥✨",
    ]);
    expect(viCopy.valid).toBe(false);
    expect(viCopy.slopDetected.length).toBeGreaterThanOrEqual(2);

    const audit = auditAntiGenericDesign([
      { slideNumber: 1, layoutType: "kpi_dashboard", title: "Overview", texts: ["100% chính xác"], roundedCardCount: 7, hasGradient: true },
      { slideNumber: 2, layoutType: "kpi_dashboard", title: "Metric Flow", texts: ["Data 🚀🎉🔥"], hasGradient: true },
      { slideNumber: 3, layoutType: "kpi_dashboard", title: "Cost", texts: ["Good"], hasUnsolicitedPresenter: true },
    ]);
    expect(audit.pass).toBe(false);
    const rules = new Set(audit.violations.map((v) => v.rule));
    expect(rules.has("UNIFORM_LAYOUT_MONOTONY")).toBe(true);
    expect(rules.has("GRADIENT_OVERUSE")).toBe(true);
    expect(rules.has("ROUNDED_CARD_OVERUSE")).toBe(true);
    expect(rules.has("EMOJI_CLUTTER")).toBe(true);
    expect(rules.has("CLICHE_TITLE")).toBe(true);
    expect(rules.has("UNGROUNDED_SUPERLATIVE")).toBe(true);
    expect(rules.has("UNSOLICITED_PRESENTER")).toBe(true);
  });
});
