import { TastePalette } from "../taste/palettes.js";
import { exportSlidePng } from "../utils/export-utils.js";
import { runPythonEngine } from "./python-runner.js";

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
    points: Array<{ title: string; desc: string }>;
  };
  rightPanel: {
    header: string;
    headerColor?: string;
    points: Array<{ title: string; desc: string }>;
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
    tp: { value: string | number; label: string; desc?: string };
    tn: { value: string | number; label: string; desc?: string };
    fp: { value: string | number; label: string; desc?: string };
    fn: { value: string | number; label: string; desc?: string };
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
    points: Array<{ title: string; desc: string }>;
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
  action:
    | "add_textbox"
    | "add_shape"
    | "add_card"
    | "add_metric"
    | "add_chart"
    | "add_table"
    | "add_image"
    | "add_connector"
    | "set_palette"
    | "set_font"
    | "move_element"
    | "resize_element"
    | "update_text"
    | "delete_element";
  params: Record<string, unknown>;
}

export interface SlideWriteResult {
  ok: boolean;
  presentationPath: string;
  slideNumber: number;
  slideCount: number;
  sha256: string | null;
  backup: { backupPath: string; sha256: string } | null;
  meta?: Record<string, unknown>;
}

export class SlideEngine {
  async exportThumbnail(
    presentationPath: string,
    slideNumber: number,
    outputPath?: string,
    sessionId?: string
  ): Promise<string> {
    return exportSlidePng(presentationPath, slideNumber, outputPath, sessionId);
  }

  async renderWithVisualFeedback(params: {
    presentationPath: string;
    slideNumber: number;
    outputPath: string;
    width?: number;
    height?: number;
    autoRepair?: boolean;
    maxRounds?: number;
  }): Promise<Record<string, unknown>> {
    return runPythonEngine("visual_qa_render", {
      presentationPath: params.presentationPath,
      slideNumber: params.slideNumber,
      outputPath: params.outputPath,
      width: params.width ?? 1920,
      height: params.height ?? 1080,
      autoRepair: params.autoRepair ?? true,
      maxRounds: params.maxRounds ?? 3,
    });
  }

  async renderAllSlides(params: {
    presentationPath: string;
    outputDir: string;
    pdfPath?: string;
    contactSheetPath?: string;
    width?: number;
    height?: number;
    contactCols?: number;
  }): Promise<Record<string, unknown>> {
    return runPythonEngine("render_all_slides", params);
  }

  async runLayout(
    layoutType: string,
    config: Record<string, unknown> & { presentationPath: string; slideNumber: number }
  ): Promise<SlideWriteResult> {
    return runPythonEngine<SlideWriteResult>("build_slide", {
      ...config,
      layoutType,
    });
  }

  async runPipeline(spec: {
    presentationPath: string;
    slides: Array<Record<string, unknown> & { layoutType: string; slideNumber?: number }>;
    widthInches?: number;
    heightInches?: number;
    palette?: TastePalette;
    typography?: Record<string, unknown>;
    backup?: boolean;
    minBodyFontPt?: number;
    minDenseFontPt?: number;
  }): Promise<Record<string, unknown>> {
    return runPythonEngine("run_pipeline", spec);
  }

  async generateDataScienceDeck(params: {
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
  }): Promise<Record<string, unknown>> {
    return runPythonEngine("generate_datascience_deck", params);
  }

  async buildKpiDashboard(config: KpiSlideConfig): Promise<string> {
    const res = await this.runLayout("kpi_dashboard", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildComparisonMatrix(config: ComparisonSlideConfig): Promise<string> {
    const res = await this.runLayout("card_comparison", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildSplitArchitecture(config: SplitSlideConfig): Promise<string> {
    const res = await this.runLayout("split_architecture", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildPipelineSlide(config: PipelineSlideConfig): Promise<string> {
    const res = await this.runLayout("pipeline_flow", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildConfusionMatrix(config: ConfusionMatrixConfig): Promise<string> {
    const res = await this.runLayout("confusion_matrix", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildNativeChart(config: NativeChartConfig): Promise<string> {
    const res = await this.runLayout("native_chart", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildProcessTimeline(config: TimelineSlideConfig): Promise<string> {
    const res = await this.runLayout("process_timeline", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildSwotMatrix(config: SwotSlideConfig): Promise<string> {
    const res = await this.runLayout("swot_matrix", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildTeamGrid(config: TeamGridSlideConfig): Promise<string> {
    const res = await this.runLayout("team_grid", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildCoverSlide(config: CoverSlideConfig): Promise<string> {
    const res = await this.runLayout("cover", config as unknown as Record<string, unknown> & { presentationPath: string; slideNumber: number });
    return res.presentationPath;
  }

  async buildBatchSlides(
    presentationPath: string,
    slides: Array<Record<string, unknown> & { layoutType: string; slideNumber: number }>,
    options: { widthInches?: number; heightInches?: number; backup?: boolean } = {}
  ): Promise<Record<string, unknown>> {
    return runPythonEngine("build_batch", {
      presentationPath,
      slides,
      widthInches: options.widthInches ?? 20.0,
      heightInches: options.heightInches ?? 11.25,
      backup: options.backup ?? true,
    });
  }

  async executeDeclarativeOps(params: {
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
    backup: { backupPath: string; sha256: string } | null;
  }> {
    return runPythonEngine("declarative_ops", {
      presentationPath: params.presentationPath,
      slideNumber: params.slideNumber,
      operations: params.operations,
      palette: params.palette,
      fontName: params.fontName,
      backup: params.backup ?? true,
    });
  }

  async trimSlides(presentationPath: string, maxSlides: number = 20): Promise<void> {
    await runPythonEngine("trim_slides", {
      presentationPath,
      maxSlides,
    });
  }

  async restoreBackup(presentationPath: string, backupPath: string): Promise<void> {
    await runPythonEngine("restore_backup", {
      presentationPath,
      backupPath,
    });
  }
}
