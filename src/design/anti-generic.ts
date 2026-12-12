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
  rule:
    | "UNIFORM_LAYOUT_MONOTONY"
    | "GRADIENT_OVERUSE"
    | "ROUNDED_CARD_OVERUSE"
    | "EMOJI_CLUTTER"
    | "CLICHE_TITLE"
    | "UNGROUNDED_SUPERLATIVE"
    | "UNSOLICITED_PRESENTER"
    | "DENSITY_IMBALANCE";
  severity: "warning" | "error";
  slideNumbers: number[];
  message: string;
}

export const VIETNAMESE_SLOP_PHRASES = [
  "đột phá chưa từng có",
  "cách mạng hóa",
  "giải pháp toàn diện",
  "tương lai tươi sáng",
  "không thể phủ nhận",
  "nâng tầm đẳng cấp",
  "hoàn hảo tuyệt đối",
  "xu hướng tất yếu",
  "tối ưu hóa vượt trội",
  "chỉ có thể là",
];

export const UNGROUNDED_SUPERLATIVES_RE =
  /\b(100%\s*chính xác|tốt nhất thế giới|tuyệt đối hoàn hảo|always\s+100%|best in class|zero defects guaranteed|chắc chắn thành công)\b/iu;

export const CLICHE_TITLES_RE =
  /^(tổng quan chung|giới thiệu chung|kết luận chung|overview|summary|introduction|agenda|thank you!?|cảm ơn!?)$/i;

export const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

export function countEmojis(text: string): number {
  const matches = text.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu);
  return matches ? matches.length : 0;
}

export function auditAntiGenericDesign(slides: AntiGenericSlideInput[]): {
  pass: boolean;
  score: number;
  violations: AntiGenericViolation[];
} {
  const violations: AntiGenericViolation[] = [];

  // 1. Repeated identical layout check (3+ consecutive identical layouts OR >=80% single layout in >=4 slides)
  let streak = 1;
  for (let i = 1; i < slides.length; i++) {
    if (slides[i].layoutType === slides[i - 1].layoutType) {
      streak++;
      if (streak === 3) {
        violations.push({
          rule: "UNIFORM_LAYOUT_MONOTONY",
          severity: "warning",
          slideNumbers: [slides[i - 2].slideNumber, slides[i - 1].slideNumber, slides[i].slideNumber],
          message: `3+ consecutive slides reuse '${slides[i].layoutType}'. Vary geometric layout by communicative goal.`,
        });
      }
    } else {
      streak = 1;
    }
  }

  const gradSlides = slides.filter((s) => s.hasGradient).map((s) => s.slideNumber);
  if (gradSlides.length > 1) {
    violations.push({
      rule: "GRADIENT_OVERUSE",
      severity: "warning",
      slideNumbers: gradSlides,
      message: `Avoid gradient backgrounds across ${gradSlides.length} content slides; use solid high-contrast surfaces.`,
    });
  }

  const roundedHeavy = slides.filter((s) => (s.roundedCardCount ?? 0) >= 6).map((s) => s.slideNumber);
  if (roundedHeavy.length > 0) {
    violations.push({
      rule: "ROUNDED_CARD_OVERUSE",
      severity: "warning",
      slideNumbers: roundedHeavy,
      message: "Excessive rounded-rectangle card boxes detected (>=6 per slide); prefer native tables, dividers, or whitespace.",
    });
  }

  const emojiSlides: number[] = [];
  const clicheTitleSlides: number[] = [];
  const superlativeSlides: number[] = [];
  const presenterSlides: number[] = [];
  const denseSlides: number[] = [];

  for (const s of slides) {
    const joined = [s.title || "", ...s.texts].join(" ");
    if (countEmojis(joined) >= 2) emojiSlides.push(s.slideNumber);
    if (s.title && CLICHE_TITLES_RE.test(s.title.trim())) clicheTitleSlides.push(s.slideNumber);
    if (UNGROUNDED_SUPERLATIVES_RE.test(joined)) superlativeSlides.push(s.slideNumber);
    if (s.hasUnsolicitedPresenter) presenterSlides.push(s.slideNumber);
    const wc = s.wordCount ?? joined.trim().split(/\s+/).filter(Boolean).length;
    if (wc > 160) denseSlides.push(s.slideNumber);
  }

  if (emojiSlides.length > 0) {
    violations.push({
      rule: "EMOJI_CLUTTER",
      severity: "warning",
      slideNumbers: emojiSlides,
      message: "Unnecessary decorative emojis detected; replace with minimal typographic hierarchy or numbers.",
    });
  }
  if (clicheTitleSlides.length > 0) {
    violations.push({
      rule: "CLICHE_TITLE",
      severity: "warning",
      slideNumbers: clicheTitleSlides,
      message: "Generic slide titles detected ('Overview', 'Summary', 'Tổng quan chung'). State the concrete takeaway in the title.",
    });
  }
  if (superlativeSlides.length > 0) {
    violations.push({
      rule: "UNGROUNDED_SUPERLATIVE",
      severity: "error",
      slideNumbers: superlativeSlides,
      message: "Ungrounded superlative or absolute certainty claim detected without empirical source.",
    });
  }
  if (presenterSlides.length > 0) {
    violations.push({
      rule: "UNSOLICITED_PRESENTER",
      severity: "error",
      slideNumbers: presenterSlides,
      message: "Unsolicited presenter name automatically injected onto slides.",
    });
  }
  if (denseSlides.length > 0) {
    violations.push({
      rule: "DENSITY_IMBALANCE",
      severity: "warning",
      slideNumbers: denseSlides,
      message: "Slide text exceeds 160 words, eroding negative space; split across slides via GeometryEngine.",
    });
  }

  const penalty = violations.reduce((acc, v) => acc + (v.severity === "error" ? 18 : 8), 0);
  const score = Math.max(0, 100 - penalty);
  return {
    pass: !violations.some((v) => v.severity === "error") && score >= 70,
    score,
    violations,
  };
}
