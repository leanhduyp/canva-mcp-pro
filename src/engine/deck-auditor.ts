import path from "path";
import { SLOP_BUZZWORDS } from "../taste/taste-rules.js";
import { runPythonEngine } from "./python-runner.js";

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

export async function auditEntireDeck(
  presentationPath: string,
  options: DeckAuditOptions = {}
): Promise<DeckAuditReport> {
  const resolved = path.resolve(presentationPath);
  return runPythonEngine<DeckAuditReport>("audit_deck", {
    presentationPath: resolved,
    slopWords: SLOP_BUZZWORDS,
    expectedPresenter: options.expectedPresenter,
    requirePresenter: options.requirePresenter ?? false,
    minBodyFontPt: options.minBodyFontPt ?? 16.0,
    minDenseFontPt: options.minDenseFontPt ?? 12.0,
    maxWordsPerSlide: options.maxWordsPerSlide ?? 120,
  });
}
