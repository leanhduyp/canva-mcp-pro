import { exportSlidePng } from "../utils/export-utils.js";
import { runPythonEngine } from "./python-runner.js";
export class SlideEngine {
    async exportThumbnail(presentationPath, slideNumber, outputPath, sessionId) {
        return exportSlidePng(presentationPath, slideNumber, outputPath, sessionId);
    }
    async renderWithVisualFeedback(params) {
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
    async renderAllSlides(params) {
        return runPythonEngine("render_all_slides", params);
    }
    async runLayout(layoutType, config) {
        return runPythonEngine("build_slide", {
            ...config,
            layoutType,
        });
    }
    async runPipeline(spec) {
        return runPythonEngine("run_pipeline", spec);
    }
    async generateDataScienceDeck(params) {
        return runPythonEngine("generate_datascience_deck", params);
    }
    async buildKpiDashboard(config) {
        const res = await this.runLayout("kpi_dashboard", config);
        return res.presentationPath;
    }
    async buildComparisonMatrix(config) {
        const res = await this.runLayout("card_comparison", config);
        return res.presentationPath;
    }
    async buildSplitArchitecture(config) {
        const res = await this.runLayout("split_architecture", config);
        return res.presentationPath;
    }
    async buildPipelineSlide(config) {
        const res = await this.runLayout("pipeline_flow", config);
        return res.presentationPath;
    }
    async buildConfusionMatrix(config) {
        const res = await this.runLayout("confusion_matrix", config);
        return res.presentationPath;
    }
    async buildNativeChart(config) {
        const res = await this.runLayout("native_chart", config);
        return res.presentationPath;
    }
    async buildProcessTimeline(config) {
        const res = await this.runLayout("process_timeline", config);
        return res.presentationPath;
    }
    async buildSwotMatrix(config) {
        const res = await this.runLayout("swot_matrix", config);
        return res.presentationPath;
    }
    async buildTeamGrid(config) {
        const res = await this.runLayout("team_grid", config);
        return res.presentationPath;
    }
    async buildCoverSlide(config) {
        const res = await this.runLayout("cover", config);
        return res.presentationPath;
    }
    async buildBatchSlides(presentationPath, slides, options = {}) {
        return runPythonEngine("build_batch", {
            presentationPath,
            slides,
            widthInches: options.widthInches ?? 20.0,
            heightInches: options.heightInches ?? 11.25,
            backup: options.backup ?? true,
        });
    }
    async executeDeclarativeOps(params) {
        return runPythonEngine("declarative_ops", {
            presentationPath: params.presentationPath,
            slideNumber: params.slideNumber,
            operations: params.operations,
            palette: params.palette,
            fontName: params.fontName,
            backup: params.backup ?? true,
        });
    }
    async trimSlides(presentationPath, maxSlides = 20) {
        await runPythonEngine("trim_slides", {
            presentationPath,
            maxSlides,
        });
    }
    async restoreBackup(presentationPath, backupPath) {
        await runPythonEngine("restore_backup", {
            presentationPath,
            backupPath,
        });
    }
}
//# sourceMappingURL=slide-engine.js.map