export interface AntiGenericSlideInput {
    slideNumber: number;
    layoutType: string;
    title?: string;
    texts: string[];
    roundedCardCount?: number;
    hasGradient?: boolean;
    hasUnsolicitedPresenter?: boolean;
    wordCount?: number;
}
export interface AntiGenericViolation {
    rule: "UNIFORM_LAYOUT_MONOTONY" | "GRADIENT_OVERUSE" | "ROUNDED_CARD_OVERUSE" | "EMOJI_CLUTTER" | "CLICHE_TITLE" | "UNGROUNDED_SUPERLATIVE" | "UNSOLICITED_PRESENTER" | "DENSITY_IMBALANCE";
    severity: "warning" | "error";
    slideNumbers: number[];
    message: string;
}
export declare const VIETNAMESE_SLOP_PHRASES: string[];
export declare const UNGROUNDED_SUPERLATIVES_RE: RegExp;
export declare const CLICHE_TITLES_RE: RegExp;
export declare const EMOJI_RE: RegExp;
export declare function countEmojis(text: string): number;
export declare function auditAntiGenericDesign(slides: AntiGenericSlideInput[]): {
    pass: boolean;
    score: number;
    violations: AntiGenericViolation[];
};
