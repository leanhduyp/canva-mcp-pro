import { TastePalette } from "../taste/palettes.js";
export interface KpiSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    kpiMetrics: Array<{
        label: string;
        value: string | number;
        subtext?: string;
        status?: "normal" | "success" | "warning" | "danger";
    }>;
    diagnosticBoxes?: Array<{
        title: string;
        body: string;
        type?: "warning" | "solution" | "insight" | "methodology";
    }>;
    bottomTakeaway?: string;
}
export interface ComparisonSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    columns: Array<{
        badge: string;
        isHero?: boolean;
        heroAccentColor?: string;
        paramLabel?: string;
        paramVal?: string | number;
        scoreLabel?: string;
        valScore?: string | number;
        struct?: string;
        impact?: string;
        desc?: string;
    }>;
    bottomTakeaway?: string;
}
export interface SplitSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    leftPanel: {
        header: string;
        headerColor?: string;
        points: Array<{
            title: string;
            desc: string;
        }>;
    };
    rightPanel: {
        header: string;
        headerColor?: string;
        points: Array<{
            title: string;
            desc: string;
        }>;
    };
    bottomBanner?: {
        prefix?: string;
        content: string;
    };
}
export interface PipelineSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    steps: Array<{
        stepNumber: string | number;
        title: string;
        desc: string;
        tag?: string;
        isHero?: boolean;
    }>;
    bottomTakeaway?: string;
}
export interface ConfusionMatrixConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    matrixTitle?: string;
    presenter?: string;
    palette?: TastePalette;
    matrix: {
        tp: {
            value: string | number;
            label: string;
            desc?: string;
        };
        tn: {
            value: string | number;
            label: string;
            desc?: string;
        };
        fp: {
            value: string | number;
            label: string;
            desc?: string;
        };
        fn: {
            value: string | number;
            label: string;
            desc?: string;
        };
    };
    metrics?: Array<{
        label: string;
        value: string | number;
        subtext?: string;
        status?: "normal" | "success" | "warning";
    }>;
    clinicalInsight?: {
        title: string;
        body: string;
    };
    bottomTakeaway?: string;
}
export interface NativeChartConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    chartType: "line" | "column" | "bar";
    categories: string[];
    series: Array<{
        name: string;
        values: number[];
    }>;
    sidePanel?: {
        header: string;
        points: Array<{
            title: string;
            desc: string;
        }>;
    };
    bottomTakeaway?: string;
}
export interface TimelineSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    steps: Array<{
        stepNumber: number | string;
        label: string;
        description: string;
        isHero?: boolean;
    }>;
    bottomTakeaway?: string;
}
export interface SwotSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    strengths: string[];
    weaknesses: string[];
    opportunities: string[];
    threats: string[];
    bottomTakeaway?: string;
}
export interface TeamGridSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitleContext?: string;
    presenter?: string;
    palette?: TastePalette;
    members: Array<{
        name: string;
        role: string;
        avatarUrl?: string;
        bio?: string;
    }>;
    bottomTakeaway?: string;
}
export interface CoverSlideConfig {
    presentationPath: string;
    slideNumber: number;
    title: string;
    subtitle?: string;
    presenter?: string;
    palette?: TastePalette;
    department?: string;
    metaTags?: string[];
}
export interface DeclarativeOp {
    action: "add_textbox" | "add_shape" | "add_card" | "add_metric" | "add_chart" | "add_table" | "add_image" | "add_connector" | "set_palette" | "set_font" | "move_element" | "resize_element" | "update_text" | "delete_element";
    params: Record<string, unknown>;
}
export interface SlideWriteResult {
    ok: boolean;
    presentationPath: string;
    slideNumber: number;
    slideCount: number;
    sha256: string | null;
    backup: {
        backupPath: string;
        sha256: string;
    } | null;
    meta?: Record<string, unknown>;
}
export declare class SlideEngine {
    exportThumbnail(presentationPath: string, slideNumber: number, outputPath?: string, sessionId?: string): Promise<string>;
    renderWithVisualFeedback(params: {
        presentationPath: string;
        slideNumber: number;
        outputPath: string;
        width?: number;
        height?: number;
        autoRepair?: boolean;
        maxRounds?: number;
    }): Promise<Record<string, unknown>>;
    renderAllSlides(params: {
        presentationPath: string;
        outputDir: string;
        pdfPath?: string;
        contactSheetPath?: string;
        width?: number;
        height?: number;
        contactCols?: number;
    }): Promise<Record<string, unknown>>;
    runLayout(layoutType: string, config: Record<string, unknown> & {
        presentationPath: string;
        slideNumber: number;
    }): Promise<SlideWriteResult>;
    runPipeline(spec: {
        presentationPath: string;
        slides: Array<Record<string, unknown> & {
            layoutType: string;
            slideNumber?: number;
        }>;
        widthInches?: number;
        heightInches?: number;
        palette?: TastePalette;
        typography?: Record<string, unknown>;
        backup?: boolean;
        minBodyFontPt?: number;
        minDenseFontPt?: number;
    }): Promise<Record<string, unknown>>;
    generateDataScienceDeck(params: {
        presentationPath: string;
        dataSource: string | Record<string, unknown> | unknown[];
        sourceFormat?: string;
        sheetName?: string | number;
        locale?: "en" | "vi";
        sourceLabel?: string;
        units?: Record<string, string>;
        analyses?: string[];
        targetColumn?: string;
        predictionColumn?: string;
        scoreColumn?: string;
        dateColumn?: string;
        xColumn?: string;
        yColumn?: string;
        title?: string;
        subtitleContext?: string;
        presenter?: string;
        palette?: TastePalette;
        maxSlides?: number;
        chartDir?: string;
        widthInches?: number;
        heightInches?: number;
        backup?: boolean;
    }): Promise<Record<string, unknown>>;
    buildKpiDashboard(config: KpiSlideConfig): Promise<string>;
    buildComparisonMatrix(config: ComparisonSlideConfig): Promise<string>;
    buildSplitArchitecture(config: SplitSlideConfig): Promise<string>;
    buildPipelineSlide(config: PipelineSlideConfig): Promise<string>;
    buildConfusionMatrix(config: ConfusionMatrixConfig): Promise<string>;
    buildNativeChart(config: NativeChartConfig): Promise<string>;
    buildProcessTimeline(config: TimelineSlideConfig): Promise<string>;
    buildSwotMatrix(config: SwotSlideConfig): Promise<string>;
    buildTeamGrid(config: TeamGridSlideConfig): Promise<string>;
    buildCoverSlide(config: CoverSlideConfig): Promise<string>;
    buildBatchSlides(presentationPath: string, slides: Array<Record<string, unknown> & {
        layoutType: string;
        slideNumber: number;
    }>, options?: {
        widthInches?: number;
        heightInches?: number;
        backup?: boolean;
    }): Promise<Record<string, unknown>>;
    executeDeclarativeOps(params: {
        presentationPath: string;
        slideNumber: number;
        operations: DeclarativeOp[];
        palette?: TastePalette;
        fontName?: string;
        backup?: boolean;
    }): Promise<{
        ok: boolean;
        presentationPath: string;
        slideNumber: number;
        shapesBefore: number;
        shapesAfter: number;
        operationsAppliedCount: number;
        appliedOperations: Array<Record<string, unknown>>;
        sha256: string | null;
        backup: {
            backupPath: string;
            sha256: string;
        } | null;
    }>;
    trimSlides(presentationPath: string, maxSlides?: number): Promise<void>;
    restoreBackup(presentationPath: string, backupPath: string): Promise<void>;
}
