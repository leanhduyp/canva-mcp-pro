import type { TastePalette } from "../taste/palettes.js";
export interface TypographyScaleSpec {
    displayPt: number;
    h1Pt: number;
    h2Pt: number;
    h3Pt: number;
    cardTitlePt: number;
    bodyPt: number;
    denseTablePt: number;
    captionPt: number;
    codePt: number;
    lineHeightRatio: number;
}
export interface FontFallbackMatrix {
    windows: string[];
    linux: string[];
    macos: string[];
    mono: string[];
    vietnameseSafe: boolean;
}
export interface SpacingTokens {
    canvasMarginXIn: number;
    canvasMarginYIn: number;
    sectionGapIn: number;
    cardPaddingIn: number;
    gutterIn: number;
}
export interface BorderRadiusTokens {
    mode: "sharp" | "subtle" | "rounded";
    cardPt: number;
    badgePt: number;
    pillPt: number;
}
export interface ShadowTokens {
    mode: "none" | "subtle";
    elevationAllowed: boolean;
}
export interface GridTokens {
    columns: number;
    slideWidthIn: number;
    slideHeightIn: number;
    gutterIn: number;
    aspectRatio: "16:9";
}
export type IconStyleToken = "none" | "numeric_badge" | "line_minimal";
export interface VisualHierarchyTokens {
    maxWordsPerSlide: number;
    maxCardsPerRow: number;
    minTitleToBodyRatio: number;
    targetWhitespaceRatio: number;
    allowGradients: boolean;
    allowDecorativeEmoji: boolean;
}
export interface DesignTokenBundle {
    styleId: string;
    palette: TastePalette;
    typography: {
        titleFont: string;
        bodyFont: string;
        monoFont: string;
        scale: TypographyScaleSpec;
        fallbacks: FontFallbackMatrix;
    };
    spacing: SpacingTokens;
    borderRadius: BorderRadiusTokens;
    shadow: ShadowTokens;
    grid: GridTokens;
    iconStyle: IconStyleToken;
    chartColors: string[];
    background: {
        surface: string;
        card: string;
        gradientMode: "none";
    };
    visualHierarchy: VisualHierarchyTokens;
}
export declare const VIETNAMESE_FONT_FALLBACKS: Record<"sans" | "serif" | "mono", FontFallbackMatrix>;
export declare const COLORBLIND_SAFE_CHART_COLORS: string[];
export declare function relativeLuminance(hex: string): number;
export declare function computeContrastRatio(hexA: string, hexB: string): number;
export interface PaletteContrastAudit {
    id: string;
    pass: boolean;
    ratios: {
        inkOnSurface: number;
        inkOnBg: number;
        accentInkOnAccent: number;
        accentOnSurface: number;
        mutedOnSurface: number;
    };
    failures: string[];
}
export declare function auditPaletteContrast(palette: TastePalette): PaletteContrastAudit;
