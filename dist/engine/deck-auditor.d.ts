export interface SlideAuditResult {
    slideNumber: number;
    title: string;
    hasPresenterBadge: boolean;
    presenterFound?: string | null;
    minFontSizePt: number;
    smallFontViolations: Array<{
        shapeName: string;
        fontSizePt: number;
        expectedFloorPt?: number;
        isDenseContext?: boolean;
        textSample: string;
    }>;
    slopDetected: string[];
    hasHardFact: boolean;
    wordCount: number;
    score: number;
    status: "EXCELLENT" | "PASSED" | "NEEDS_IMPROVEMENT";
    issues: string[];
    recommendations: string[];
}
export interface DeckAuditReport {
    presentationPath: string;
    totalSlides: number;
    deckScore: number;
    overallStatus: "EXCELLENT" | "PASSED" | "NEEDS_IMPROVEMENT";
    statistics: {
        compliantSlides: number;
        slidesWithSmallFont: number[];
        slidesWithSlop: number[];
        slidesMissingPresenter: number[];
        slidesLackingHardFacts: number[];
    };
    slides: SlideAuditResult[];
    executiveSummary: string[];
    prioritizedActionPlan: string[];
}
export interface DeckAuditOptions {
    expectedPresenter?: string;
    requirePresenter?: boolean;
    minBodyFontPt?: number;
    minDenseFontPt?: number;
    maxWordsPerSlide?: number;
}
export declare function auditEntireDeck(presentationPath: string, options?: DeckAuditOptions): Promise<DeckAuditReport>;
