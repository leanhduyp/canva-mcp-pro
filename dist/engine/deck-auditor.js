import path from "path";
import { SLOP_BUZZWORDS } from "../taste/taste-rules.js";
import { runPythonEngine } from "./python-runner.js";
export async function auditEntireDeck(presentationPath, options = {}) {
    const resolved = path.resolve(presentationPath);
    return runPythonEngine("audit_deck", {
        presentationPath: resolved,
        slopWords: SLOP_BUZZWORDS,
        expectedPresenter: options.expectedPresenter,
        requirePresenter: options.requirePresenter ?? false,
        minBodyFontPt: options.minBodyFontPt ?? 16.0,
        minDenseFontPt: options.minDenseFontPt ?? 12.0,
        maxWordsPerSlide: options.maxWordsPerSlide ?? 120,
    });
}
//# sourceMappingURL=deck-auditor.js.map