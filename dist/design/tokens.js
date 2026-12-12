export const VIETNAMESE_FONT_FALLBACKS = {
    sans: {
        windows: ["Calibri", "Segoe UI", "Arial", "Tahoma"],
        linux: ["Noto Sans", "Liberation Sans", "DejaVu Sans"],
        macos: ["Helvetica Neue", "Arial", "SF Pro Text"],
        mono: ["Consolas", "DejaVu Sans Mono", "Courier New"],
        vietnameseSafe: true,
    },
    serif: {
        windows: ["Georgia", "Cambria", "Times New Roman"],
        linux: ["Noto Serif", "Liberation Serif", "DejaVu Serif"],
        macos: ["Georgia", "Times New Roman"],
        mono: ["Consolas", "DejaVu Sans Mono", "Courier New"],
        vietnameseSafe: true,
    },
    mono: {
        windows: ["Consolas", "Courier New"],
        linux: ["DejaVu Sans Mono", "Liberation Mono"],
        macos: ["Menlo", "Monaco", "Courier New"],
        mono: ["Consolas", "DejaVu Sans Mono", "Courier New"],
        vietnameseSafe: true,
    },
};
// Okabe-Ito inspired colorblind-safe chart color sequence
export const COLORBLIND_SAFE_CHART_COLORS = [
    "#153898",
    "#0284C7",
    "#D97706",
    "#0F766E",
    "#9333EA",
    "#DC2626",
    "#475569",
    "#16A34A",
];
function parseHexRgb(hex) {
    const clean = hex.trim().replace(/^#/, "");
    const full = clean.length === 3
        ? clean
            .split("")
            .map((c) => c + c)
            .join("")
        : clean;
    return [
        parseInt(full.slice(0, 2), 16) || 0,
        parseInt(full.slice(2, 4), 16) || 0,
        parseInt(full.slice(4, 6), 16) || 0,
    ];
}
export function relativeLuminance(hex) {
    const [r, g, b] = parseHexRgb(hex);
    const conv = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
}
export function computeContrastRatio(hexA, hexB) {
    const l1 = relativeLuminance(hexA);
    const l2 = relativeLuminance(hexB);
    return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
}
export function auditPaletteContrast(palette) {
    const inkOnSurface = computeContrastRatio(palette.ink, palette.surface);
    const inkOnBg = computeContrastRatio(palette.ink, palette.bg);
    const accentInkOnAccent = computeContrastRatio(palette.accentInk, palette.accent);
    const accentOnSurface = computeContrastRatio(palette.accent, palette.surface);
    const mutedOnSurface = computeContrastRatio(palette.muted, palette.surface);
    const failures = [];
    if (inkOnSurface < 4.5)
        failures.push(`inkOnSurface=${inkOnSurface} < 4.5`);
    if (inkOnBg < 4.5)
        failures.push(`inkOnBg=${inkOnBg} < 4.5`);
    if (accentInkOnAccent < 4.5)
        failures.push(`accentInkOnAccent=${accentInkOnAccent} < 4.5`);
    if (accentOnSurface < 3.0)
        failures.push(`accentOnSurface=${accentOnSurface} < 3.0`);
    if (mutedOnSurface < 3.0)
        failures.push(`mutedOnSurface=${mutedOnSurface} < 3.0`);
    return {
        id: palette.id,
        pass: failures.length === 0,
        ratios: {
            inkOnSurface,
            inkOnBg,
            accentInkOnAccent,
            accentOnSurface,
            mutedOnSurface,
        },
        failures,
    };
}
//# sourceMappingURL=tokens.js.map