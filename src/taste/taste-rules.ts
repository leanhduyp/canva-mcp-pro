import { countEmojis, VIETNAMESE_SLOP_PHRASES } from "../design/anti-generic.js";
import { TastePalette, getTastePalette, hexToRgb } from "./palettes.js";

export interface TypographySpec {
  fontFamily: string;
  fontFamilyBold: string;
  slideTitlePt: number;
  subtitlePt: number;
  cardTitlePt: number;
  bodyPt: number;
  heroMetricPt: number;
  badgePt: number;
  presenterBadgePt: number;
}

export const PRESENTATION_TYPOGRAPHY: TypographySpec = {
  fontFamily: "Calibri",
  fontFamilyBold: "Calibri",
  slideTitlePt: 30,
  subtitlePt: 18,
  cardTitlePt: 18,
  bodyPt: 15,
  heroMetricPt: 44,
  badgePt: 14,
  presenterBadgePt: 18,
};

/**
 * Dense Table / Architecture Topology / Scientific Typography Spec (10pt-14pt floor)
 */
export const DENSE_TABLE_TYPOGRAPHY: TypographySpec = {
  fontFamily: "Calibri",
  fontFamilyBold: "Calibri",
  slideTitlePt: 28,
  subtitlePt: 16,
  cardTitlePt: 15,
  bodyPt: 12,
  heroMetricPt: 36,
  badgePt: 12,
  presenterBadgePt: 16,
};

// Anti-slop buzzwords (English + Vietnamese) from structured editorial design rules
export const SLOP_BUZZWORDS = [
  "revolutionary",
  "game-changing",
  "seamlessly",
  "delve",
  "supercharge",
  "unleash",
  "tapestry",
  "testament",
  "cutting-edge",
  "beacon",
  "pinnacle",
  "elevate",
  "unlock the power",
  "transformative",
  "paradigm shift",
  "synergy",
  "holistic",
  "state-of-the-art",
  ...VIETNAMESE_SLOP_PHRASES,
];

export interface CopyValidationResult {
  valid: boolean;
  score: number; // 0 to 100
  slopDetected: string[];
  hasHardFact: boolean;
  wordCount: number;
  warnings: string[];
  suggestions: string[];
}

export function validateSlideCopy(texts: string[]): CopyValidationResult {
  const combined = texts.join(" ");
  const lower = combined.toLowerCase();
  const words = combined.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const slopDetected: string[] = [];
  for (const slop of SLOP_BUZZWORDS) {
    if (lower.includes(slop)) {
      slopDetected.push(slop);
    }
  }

  // Check for hard facts: numbers, %, dates, units (MB, ms, GB, $, €)
  const hasHardFact = /\b(\d+(\.\d+)?%?|\$\d+|\d+\s*(ms|s|mb|gb|kb|x))\b/i.test(combined);

  const warnings: string[] = [];
  const suggestions: string[] = [];

  if (slopDetected.length > 0) {
    warnings.push(`Phát hiện từ ngữ sáo rỗng (AI Slop): ${slopDetected.join(", ")}.`);
    suggestions.push("Thay thế bằng danh từ cụ thể, hành động trực tiếp và số liệu kiểm chứng.");
  }

  if (!hasHardFact) {
    warnings.push("Thiếu số liệu hoặc bằng chứng cụ thể (Hard Fact) trên slide.");
    suggestions.push("Thêm ít nhất 1 con số, tỷ lệ % hoặc đơn vị đo lường cụ thể.");
  }

  if (wordCount > 110) {
    warnings.push(`Mật độ chữ quá cao (${wordCount} từ). Chuẩn trình chiếu khuyến nghị giữ dưới 95 từ.`);
    suggestions.push("Cắt bỏ câu văn dài dòng, tóm tắt ý chính thành các gạch đầu dòng súc tích.");
  }

  const emojiTotal = countEmojis(combined);
  if (emojiTotal >= 2) {
    warnings.push(`Phát hiện ${emojiTotal} emoji trang trí không cần thiết trên slide.`);
    suggestions.push("Loại bỏ emoji, dùng phân cấp kiểu chữ hoặc đánh số rõ ràng.");
  }

  let score = 100;
  score -= slopDetected.length * 15;
  if (!hasHardFact) score -= 20;
  if (wordCount > 110) score -= 15;
  if (emojiTotal >= 2) score -= 10;
  score = Math.max(0, score);

  return {
    valid: slopDetected.length === 0 && wordCount <= 120,
    score,
    slopDetected,
    hasHardFact,
    wordCount,
    warnings,
    suggestions,
  };
}

export interface CardStyleSpec {
  fillColorHex: string;
  borderColorHex: string;
  borderWidthPt: number;
  titleColorHex: string;
  bodyColorHex: string;
  accentColorHex: string;
  isHero: boolean;
}

export function computeCardStyle(
  palette: TastePalette,
  isHero: boolean = false,
  status?: "normal" | "success" | "warning" | "danger"
): CardStyleSpec {
  // If specific alert status
  if (status === "success") {
    return {
      fillColorHex: "#F0FDF4",
      borderColorHex: "#22C55E",
      borderWidthPt: isHero ? 3.0 : 2.0,
      titleColorHex: "#15803D",
      bodyColorHex: "#14532D",
      accentColorHex: "#16A34A",
      isHero,
    };
  }

  if (status === "danger") {
    return {
      fillColorHex: "#FEF2F2",
      borderColorHex: "#F87171",
      borderWidthPt: isHero ? 3.0 : 2.0,
      titleColorHex: "#B91C1C",
      bodyColorHex: "#7F1D1D",
      accentColorHex: "#DC2626",
      isHero,
    };
  }

  if (status === "warning") {
    return {
      fillColorHex: "#FFFBEB",
      borderColorHex: palette.gold || "#FCD34D",
      borderWidthPt: isHero ? 3.0 : 2.0,
      titleColorHex: "#92400E",
      bodyColorHex: "#78350F",
      accentColorHex: palette.gold || "#D97706",
      isHero,
    };
  }

  // Hero card styling (taste-skill card principles)
  if (isHero) {
    return {
      fillColorHex: palette.surface,
      borderColorHex: palette.accent,
      borderWidthPt: 3.0,
      titleColorHex: palette.accent,
      bodyColorHex: palette.ink,
      accentColorHex: palette.accent,
      isHero: true,
    };
  }

  // Standard clean card
  return {
    fillColorHex: palette.surface,
    borderColorHex: palette.muted,
    borderWidthPt: 1.5,
    titleColorHex: palette.ink,
    bodyColorHex: palette.ink,
    accentColorHex: palette.accent,
    isHero: false,
  };
}
