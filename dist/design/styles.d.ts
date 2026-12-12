import { DesignTokenBundle } from "./tokens.js";
export type DesignStyleId = "academic-research" | "modern-minimal" | "editorial" | "corporate" | "scientific" | "data-visualization" | "dark-technology" | "swiss-typography" | "startup-pitch-deck" | "executive-dashboard" | "japanese-minimalism" | "clean-white" | "premium-dark";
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
export declare const DESIGN_STYLES: Record<DesignStyleId, DesignStyleDefinition>;
export declare function listDesignStyles(): DesignStyleDefinition[];
export declare function getDesignStyle(idOrName?: string): DesignStyleDefinition;
export declare function resolveDesignTokenSet(styleId?: string, paletteIdOverride?: string): DesignTokenBundle;
