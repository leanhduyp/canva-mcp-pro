import { getTastePalette } from "../taste/palettes.js";
import {
  COLORBLIND_SAFE_CHART_COLORS,
  DesignTokenBundle,
  VIETNAMESE_FONT_FALLBACKS,
} from "./tokens.js";

export type DesignStyleId =
  | "academic-research"
  | "modern-minimal"
  | "editorial"
  | "corporate"
  | "scientific"
  | "data-visualization"
  | "dark-technology"
  | "swiss-typography"
  | "startup-pitch-deck"
  | "executive-dashboard"
  | "japanese-minimalism"
  | "clean-white"
  | "premium-dark";

export interface DesignStyleDefinition {
  id: DesignStyleId;
  name: string;
  description: string;
  recommendedPaletteId: string;
  fontFamilyRole: "sans" | "serif" | "mono";
  titleFont: string;
  bodyFont: string;
  monoFont: string;
  borderRadiusMode: "sharp" | "subtle" | "rounded";
  shadowMode: "none" | "subtle";
  iconStyle: "none" | "numeric_badge" | "line_minimal";
  maxWordsPerSlide: number;
  targetWhitespaceRatio: number;
  chartColors: string[];
}

export const DESIGN_STYLES: Record<DesignStyleId, DesignStyleDefinition> = {
  "academic-research": {
    id: "academic-research",
    name: "Academic Research",
    description: "Warm ivory canvas with disciplined oxford-navy accents, crisp borders, and citation-ready typography.",
    recommendedPaletteId: "academic-ivory",
    fontFamilyRole: "serif",
    titleFont: "Georgia",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "sharp",
    shadowMode: "none",
    iconStyle: "numeric_badge",
    maxWordsPerSlide: 115,
    targetWhitespaceRatio: 0.35,
    chartColors: COLORBLIND_SAFE_CHART_COLORS,
  },
  "modern-minimal": {
    id: "modern-minimal",
    name: "Modern Minimal",
    description: "Low-chrome off-white surface paired with sharp cobalt highlights and airy asymmetrical spacing.",
    recommendedPaletteId: "cool-grey-cobalt",
    fontFamilyRole: "sans",
    titleFont: "Calibri",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "none",
    iconStyle: "none",
    maxWordsPerSlide: 85,
    targetWhitespaceRatio: 0.42,
    chartColors: COLORBLIND_SAFE_CHART_COLORS,
  },
  editorial: {
    id: "editorial",
    name: "Editorial",
    description: "Magazine-grade hierarchy with bold Swiss grid dividers, thin rules, and high contrast typography.",
    recommendedPaletteId: "white-signal-red",
    fontFamilyRole: "serif",
    titleFont: "Georgia",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "sharp",
    shadowMode: "none",
    iconStyle: "none",
    maxWordsPerSlide: 90,
    targetWhitespaceRatio: 0.40,
    chartColors: ["#D92B21", "#1F2937", "#0F766E", "#B45309", "#2563EB"],
  },
  corporate: {
    id: "corporate",
    name: "Corporate",
    description: "Executive navy-and-slate hierarchy designed for formal quarterly reviews and stakeholder briefings.",
    recommendedPaletteId: "corporate-navy",
    fontFamilyRole: "sans",
    titleFont: "Calibri",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "subtle",
    iconStyle: "line_minimal",
    maxWordsPerSlide: 100,
    targetWhitespaceRatio: 0.34,
    chartColors: COLORBLIND_SAFE_CHART_COLORS,
  },
  scientific: {
    id: "scientific",
    name: "Scientific",
    description: "Teal-on-paper calibrated tokens with strict unit labels, accessible tables, and zero decorative clutter.",
    recommendedPaletteId: "teal-on-paper",
    fontFamilyRole: "sans",
    titleFont: "Noto Sans",
    bodyFont: "Noto Sans",
    monoFont: "DejaVu Sans Mono",
    borderRadiusMode: "sharp",
    shadowMode: "none",
    iconStyle: "numeric_badge",
    maxWordsPerSlide: 115,
    targetWhitespaceRatio: 0.34,
    chartColors: COLORBLIND_SAFE_CHART_COLORS,
  },
  "data-visualization": {
    id: "data-visualization",
    name: "Data Visualization",
    description: "Colorblind-safe chart-first workspace minimizing card borders so data ink dominates every frame.",
    recommendedPaletteId: "stone-blueprint",
    fontFamilyRole: "sans",
    titleFont: "Calibri",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "none",
    iconStyle: "none",
    maxWordsPerSlide: 95,
    targetWhitespaceRatio: 0.36,
    chartColors: COLORBLIND_SAFE_CHART_COLORS,
  },
  "dark-technology": {
    id: "dark-technology",
    name: "Dark Technology",
    description: "Deep midnight navy canvas with electric cyan vector connectors and high-legibility mono callouts.",
    recommendedPaletteId: "midnight-cyan-tech",
    fontFamilyRole: "sans",
    titleFont: "Segoe UI",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "none",
    iconStyle: "line_minimal",
    maxWordsPerSlide: 95,
    targetWhitespaceRatio: 0.35,
    chartColors: ["#38BDF8", "#818CF8", "#34D399", "#FBBF24", "#F472B6"],
  },
  "swiss-typography": {
    id: "swiss-typography",
    name: "Swiss Typography",
    description: "Strict 12-column international typographic style with sharp 0pt corners, rigid baselines, and signal contrast.",
    recommendedPaletteId: "white-signal-red",
    fontFamilyRole: "sans",
    titleFont: "Arial",
    bodyFont: "Arial",
    monoFont: "Consolas",
    borderRadiusMode: "sharp",
    shadowMode: "none",
    iconStyle: "numeric_badge",
    maxWordsPerSlide: 80,
    targetWhitespaceRatio: 0.44,
    chartColors: ["#D92B21", "#0A0A0A", "#525252", "#0284C7", "#D97706"],
  },
  "startup-pitch-deck": {
    id: "startup-pitch-deck",
    name: "Startup Pitch Deck",
    description: "Crisp thesis-driven slides balancing single headline metrics with disciplined problem-solution proof.",
    recommendedPaletteId: "graphite-safety-orange",
    fontFamilyRole: "sans",
    titleFont: "Calibri",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "subtle",
    iconStyle: "numeric_badge",
    maxWordsPerSlide: 75,
    targetWhitespaceRatio: 0.42,
    chartColors: ["#FF4A1F", "#38BDF8", "#34D399", "#FBBF24", "#E2E8F0"],
  },
  "executive-dashboard": {
    id: "executive-dashboard",
    name: "Executive Dashboard",
    description: "High-signal KPI strip + benchmark tables built for C-suite decision speed without vanity metrics.",
    recommendedPaletteId: "white-link-blue",
    fontFamilyRole: "sans",
    titleFont: "Calibri",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "none",
    iconStyle: "line_minimal",
    maxWordsPerSlide: 95,
    targetWhitespaceRatio: 0.32,
    chartColors: COLORBLIND_SAFE_CHART_COLORS,
  },
  "japanese-minimalism": {
    id: "japanese-minimalism",
    name: "Japanese Minimalism",
    description: "Washi ground with generous negative space (Ma), whisper-thin hairline dividers, and iron-vermilion focus.",
    recommendedPaletteId: "japanese-washi",
    fontFamilyRole: "sans",
    titleFont: "Noto Sans",
    bodyFont: "Noto Sans",
    monoFont: "DejaVu Sans Mono",
    borderRadiusMode: "sharp",
    shadowMode: "none",
    iconStyle: "none",
    maxWordsPerSlide: 70,
    targetWhitespaceRatio: 0.48,
    chartColors: ["#8C2F27", "#4A5D4E", "#9A6B2F", "#1F1E1C", "#625F58"],
  },
  "clean-white": {
    id: "clean-white",
    name: "Clean White",
    description: "Pure daylight canvas optimizing print/projector contrast with zero background tinting and crisp ink.",
    recommendedPaletteId: "corporate-navy",
    fontFamilyRole: "sans",
    titleFont: "Calibri",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "none",
    iconStyle: "none",
    maxWordsPerSlide: 95,
    targetWhitespaceRatio: 0.38,
    chartColors: COLORBLIND_SAFE_CHART_COLORS,
  },
  "premium-dark": {
    id: "premium-dark",
    name: "Premium Dark",
    description: "Warm onyx obsidian ground paired with restrained metallic gold focal rules and sharp white legibility.",
    recommendedPaletteId: "warm-black-gold",
    fontFamilyRole: "serif",
    titleFont: "Georgia",
    bodyFont: "Calibri",
    monoFont: "Consolas",
    borderRadiusMode: "subtle",
    shadowMode: "none",
    iconStyle: "none",
    maxWordsPerSlide: 85,
    targetWhitespaceRatio: 0.42,
    chartColors: ["#C9A45A", "#60A5FA", "#34D399", "#F87171", "#E5E7EB"],
  },
};

export function listDesignStyles(): DesignStyleDefinition[] {
  return Object.values(DESIGN_STYLES);
}

export function getDesignStyle(idOrName?: string): DesignStyleDefinition {
  if (!idOrName) return DESIGN_STYLES["corporate"];
  const norm = idOrName.toLowerCase().trim().replace(/\s+/g, "-");
  if ((DESIGN_STYLES as Record<string, DesignStyleDefinition>)[norm]) {
    return (DESIGN_STYLES as Record<string, DesignStyleDefinition>)[norm];
  }
  const byName = Object.values(DESIGN_STYLES).find((s) => s.name.toLowerCase() === idOrName.toLowerCase().trim());
  return byName ?? DESIGN_STYLES["corporate"];
}

export function resolveDesignTokenSet(styleId?: string, paletteIdOverride?: string): DesignTokenBundle {
  const style = getDesignStyle(styleId);
  const palette = getTastePalette(paletteIdOverride || style.recommendedPaletteId);
  const isDense = style.id === "scientific" || style.id === "academic-research" || style.id === "executive-dashboard";

  return {
    styleId: style.id,
    palette,
    typography: {
      titleFont: style.titleFont,
      bodyFont: style.bodyFont,
      monoFont: style.monoFont,
      scale: {
        displayPt: 46,
        h1Pt: 30,
        h2Pt: 22,
        h3Pt: 18,
        cardTitlePt: 16,
        bodyPt: isDense ? 13.5 : 14.5,
        denseTablePt: 11.5,
        captionPt: 11.0,
        codePt: 11.0,
        lineHeightRatio: 1.24,
      },
      fallbacks: VIETNAMESE_FONT_FALLBACKS[style.fontFamilyRole],
    },
    spacing: {
      canvasMarginXIn: style.targetWhitespaceRatio >= 0.42 ? 1.15 : 0.95,
      canvasMarginYIn: 0.45,
      sectionGapIn: 0.35,
      cardPaddingIn: 0.22,
      gutterIn: 0.32,
    },
    borderRadius: {
      mode: style.borderRadiusMode,
      cardPt: style.borderRadiusMode === "sharp" ? 0 : style.borderRadiusMode === "subtle" ? 4 : 10,
      badgePt: style.borderRadiusMode === "sharp" ? 0 : 4,
      pillPt: style.borderRadiusMode === "sharp" ? 0 : 12,
    },
    shadow: {
      mode: style.shadowMode,
      elevationAllowed: style.shadowMode !== "none",
    },
    grid: {
      columns: 12,
      slideWidthIn: 20.0,
      slideHeightIn: 11.25,
      gutterIn: 0.32,
      aspectRatio: "16:9",
    },
    iconStyle: style.iconStyle,
    chartColors: style.chartColors,
    background: {
      surface: palette.surface,
      card: palette.bg,
      gradientMode: "none",
    },
    visualHierarchy: {
      maxWordsPerSlide: style.maxWordsPerSlide,
      maxCardsPerRow: 4,
      minTitleToBodyRatio: 1.5,
      targetWhitespaceRatio: style.targetWhitespaceRatio,
      allowGradients: false,
      allowDecorativeEmoji: false,
    },
  };
}
