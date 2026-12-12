import fs from "fs/promises";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { createServer, runCli, showAgentCard, SERVER_VERSION } from "../src/index.js";
import { registerConnectTools } from "../src/tools/connect-tools.js";
import { runPythonEngine } from "../src/engine/python-runner.js";

const execFileAsync = promisify(execFile);
import {
  CanvaOAuthManager,
  EncryptedFileTokenStore,
  LiveCanvaClient,
  MemoryTokenStore,
  MockCanvaClient,
} from "../src/canva/index.js";
import { SlideEngine } from "../src/engine/slide-engine.js";
import {
  getTastePalette,
  listTastePalettes,
  registerDynamicPalette,
  syncCanvaBrandKitPalette,
} from "../src/taste/palettes.js";
import { redactPii } from "../src/utils/pii-redactor.js";
import { assertSafeWorkspacePath } from "../src/utils/path-guard.js";
import { assertNotCancelled, reportProgress, structuredError } from "../src/tools/mcp-helpers.js";
import { computeCardStyle, validateSlideCopy } from "../src/taste/taste-rules.js";

function jsonResp(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("Phase 9 — In-Process MCP Coverage, Full Contracts & Error Handling", () => {
  let tmpDir: string;
  let client: Client;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "canva-mcp-p9-"));
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createServer();
    client = new Client({ name: "p9-inmem-client", version: SERVER_VERSION });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  });

  afterAll(async () => {
    await client?.close().catch(() => {});
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("covers all 16 presentation_* tools + resources + prompts + legacy taste/visual tools via InMemoryTransport", async () => {
    const pptPath = path.join(tmpDir, "inmem.pptx");
    const exportPptx = path.join(tmpDir, "exported.pptx");
    const exportDir = path.join(tmpDir, "export_pngs");

    // Resources & prompts in-process
    for (const uri of [
      "canva-mcp://palettes",
      "canva-mcp://design-styles",
      "canva-mcp://layouts",
      "canva-mcp://capabilities",
    ]) {
      const r = await client.readResource({ uri });
      expect((r.contents[0] as any).text.length).toBeGreaterThan(20);
    }
    const p1 = await client.getPrompt({
      name: "create_datascience_deck",
      arguments: { dataset_path: "a.csv", output_pptx: "b.pptx", locale: "en" },
    });
    const p2 = await client.getPrompt({
      name: "review_presentation_quality",
      arguments: { presentation_path: pptPath },
    });
    expect(p1.messages.length).toBeGreaterThan(0);
    expect(p2.messages.length).toBeGreaterThan(0);

    // Create + outline + paginate + get + duplicate + move + delete + update + theme + backup + restore + validate + export + render_preview
    await client.callTool({
      name: "presentation_create",
      arguments: { presentation_path: pptPath, title: "InMem Start", overwrite: true },
    });

    await client.callTool({
      name: "presentation_generate_from_outline",
      arguments: {
        presentation_path: pptPath,
        slides: [
          { layoutType: "cover", title: "Cover One" },
          { layoutType: "quote", quote: "Measured clarity beats guesswork.", author: "QA" },
          { layoutType: "conclusion", title: "Wrap", summary: "Done", contributions: [{ title: "Clean", detail: "Pass" }] },
        ],
      },
    });

    const listed = await client.callTool({
      name: "presentation_list_slides",
      arguments: { presentation_path: pptPath, offset: 0, limit: 10, detail_level: "detailed" },
    });
    expect((listed.structuredContent as any).totalSlides).toBe(3);

    const got = await client.callTool({
      name: "presentation_get_slide",
      arguments: { presentation_path: pptPath, slide_number: 2, detail_level: "detailed" },
    });
    expect((got.structuredContent as any).slideNumber).toBe(2);

    await client.callTool({
      name: "presentation_duplicate_slide",
      arguments: { presentation_path: pptPath, source_slide_number: 2 },
    });
    await client.callTool({
      name: "presentation_move_slide",
      arguments: { presentation_path: pptPath, from_slide_number: 4, to_slide_number: 2 },
    });
    await client.callTool({
      name: "presentation_delete_slide",
      arguments: { presentation_path: pptPath, slide_number: 2 },
    });
    await client.callTool({
      name: "presentation_update_element",
      arguments: { presentation_path: pptPath, slide_number: 1, shape_name: "Cover Title", text: "Renamed Cover" },
    });
    await client.callTool({
      name: "presentation_apply_theme",
      arguments: { presentation_path: pptPath, style_id: "corporate" },
    });

    const bkp = await client.callTool({
      name: "presentation_backup",
      arguments: { presentation_path: pptPath, backup_path: path.join(tmpDir, "snap.pptx") },
    });
    expect((bkp.structuredContent as any).backupPath).toBeTruthy();

    await client.callTool({
      name: "presentation_restore",
      arguments: { presentation_path: pptPath, backup_path: (bkp.structuredContent as any).backupPath },
    });

    const val = await client.callTool({
      name: "presentation_validate",
      arguments: { presentation_path: pptPath },
    });
    expect((val.structuredContent as any).slideCount).toBe(3);

    const exp = await client.callTool({
      name: "presentation_export",
      arguments: { presentation_path: pptPath, format: "pptx", output_path: exportPptx },
    });
    expect((exp.structuredContent as any).format).toBe("pptx");

    const expPngs = await client.callTool({
      name: "presentation_export",
      arguments: { presentation_path: pptPath, format: "png_all", output_path: exportDir, width: 640, height: 360 },
    });
    expect((expPngs.structuredContent as any).slideCount).toBe(3);

    const prevB64 = await client.callTool({
      name: "presentation_render_preview",
      arguments: { presentation_path: pptPath, slide_number: 1, include_base64: true, width: 640, height: 360 },
    });
    expect((prevB64.structuredContent as any).base64Png).toBeTruthy();

    // Error handling check on missing file
    const errOpen = await client.callTool({
      name: "presentation_open",
      arguments: { presentation_path: path.join(tmpDir, "nope.pptx") },
    });
    expect(errOpen.isError).toBe(true);

    // Taste + Legacy visual tools coverage
    const pals = await client.callTool({ name: "canva_list_taste_palettes", arguments: { tag_filter: "dark" } });
    expect((pals.structuredContent as any).palettes.length).toBeGreaterThan(0);

    const copyChk = await client.callTool({
      name: "canva_validate_slide_copy",
      arguments: { texts: ["Measured throughput: 420 req/s", "Zero errors observed."] },
    });
    expect((copyChk.structuredContent as any).hasHardFact).toBe(true);

    await client.callTool({
      name: "canva_add_kpi_dashboard",
      arguments: {
        presentation_path: pptPath,
        slide_number: 1,
        title: "KPI Tool Test",
        kpi_metrics: [{ label: "Zero", value: 0 }, { label: "Gain", value: "+12%" }],
      },
    });
    await client.callTool({
      name: "canva_add_card_comparison",
      arguments: {
        presentation_path: pptPath,
        slide_number: 2,
        title: "Compare",
        columns: [{ badge: "A", valScore: 0.7 }, { badge: "B", valScore: 0.9, isHero: true }],
      },
    });
    await client.callTool({
      name: "canva_add_split_architecture",
      arguments: {
        presentation_path: pptPath,
        slide_number: 3,
        title: "Split",
        left_panel: { header: "Left", points: [{ title: "L1", desc: "D1" }] },
        right_panel: { header: "Right", points: [{ title: "R1", desc: "D2" }] },
      },
    });
    await client.callTool({
      name: "canva_add_process_timeline",
      arguments: {
        presentation_path: pptPath,
        slide_number: 4,
        title: "Timeline",
        steps: [{ stepNumber: 1, label: "Plan", description: "Setup" }, { stepNumber: 2, label: "Run", description: "Exec" }],
      },
    });
    await client.callTool({
      name: "canva_add_swot_matrix",
      arguments: {
        presentation_path: pptPath,
        slide_number: 5,
        title: "SWOT",
        strengths: ["Fast"],
        weaknesses: ["None"],
        opportunities: ["Scale"],
        threats: ["Limits"],
      },
    });
    await client.callTool({
      name: "canva_add_team_grid",
      arguments: {
        presentation_path: pptPath,
        slide_number: 6,
        title: "Team",
        members: [{ name: "Minh", role: "Lead" }, { name: "Lan", role: "QA" }],
      },
    });
    await client.callTool({
      name: "canva_generate_deck_from_data",
      arguments: {
        data_source: JSON.stringify({ strengths: ["Speed"], weaknesses: ["Cost"], opportunities: ["AI"], threats: ["Risk"] }),
        presentation_path: pptPath,
        slide_number: 7,
        layout_preference: "swot_matrix",
      },
    });
  }, 120_000);

  it("covers SlideEngine wrappers, palettes helpers, card styles, MockCanvaClient & LiveCanvaClient edge branches", async () => {
    const engine = new SlideEngine();
    const deck = path.join(tmpDir, "engine-direct.pptx");

    await engine.buildKpiDashboard({ presentationPath: deck, slideNumber: 1, title: "KPI", kpiMetrics: [{ label: "Zero", value: 0 }, { label: "One", value: 1 }] });
    await engine.buildComparisonMatrix({ presentationPath: deck, slideNumber: 2, title: "Comp", columns: [{ badge: "A", valScore: 1 }, { badge: "B", valScore: 2 }] });
    await engine.buildSplitArchitecture({ presentationPath: deck, slideNumber: 3, title: "Split", leftPanel: { header: "L", points: [{ title: "P", desc: "D" }] }, rightPanel: { header: "R", points: [{ title: "P", desc: "D" }] } });
    await engine.buildPipelineSlide({ presentationPath: deck, slideNumber: 4, title: "Pipe", steps: [{ stepNumber: 1, title: "S1", desc: "D1" }, { stepNumber: 2, title: "S2", desc: "D2" }] });
    await engine.buildConfusionMatrix({ presentationPath: deck, slideNumber: 5, title: "CM", matrix: { tp: { value: 10, label: "TP" }, tn: { value: 9, label: "TN" }, fp: { value: 1, label: "FP" }, fn: { value: 2, label: "FN" } } });
    await engine.buildNativeChart({ presentationPath: deck, slideNumber: 6, title: "Chart", chartType: "column", categories: ["A", "B"], series: [{ name: "S", values: [0, 10] }] });
    await engine.buildProcessTimeline({ presentationPath: deck, slideNumber: 7, title: "Time", steps: [{ stepNumber: 1, label: "A", description: "B" }, { stepNumber: 2, label: "C", description: "D" }] });
    await engine.buildSwotMatrix({ presentationPath: deck, slideNumber: 8, title: "SWOT", strengths: ["S"], weaknesses: ["W"], opportunities: ["O"], threats: ["T"] });
    await engine.buildTeamGrid({ presentationPath: deck, slideNumber: 9, title: "Team", members: [{ name: "A", role: "Dev" }] });
    await engine.trimSlides(deck, 5);

    const bkp = path.join(tmpDir, "bkp.pptx");
    await fs.copyFile(deck, bkp);
    await engine.restoreBackup(deck, bkp);

    const dynPal = syncCanvaBrandKitPalette({ name: "Custom", primaryColor: "#153898", secondaryColor: "#0284C7", accentColor: "#153898" });
    registerDynamicPalette(dynPal);
    expect(listTastePalettes("canva-sync").length).toBeGreaterThanOrEqual(1);
    for (const status of ["normal", "success", "warning", "danger"] as const) {
      expect(computeCardStyle(dynPal, true, status).borderWidthPt).toBe(3.0);
    }
    expect(validateSlideCopy(["No numbers and game-changing synergy."]).valid).toBe(false);

    // MockCanvaClient full surface coverage
    const mock = new MockCanvaClient([{ id: "D_SEED", title: "Seeded" }]);
    expect(await mock.isAuthenticated()).toBe(true);
    expect((await mock.getDesign("D_SEED")).title).toBe("Seeded");
    expect((await mock.getDesignPages("D_SEED")).items.length).toBeGreaterThanOrEqual(1);
    expect((await mock.listDesigns({ query: "Seed" })).items).toHaveLength(1);
    await mock.importDesignFromUrl("https://example.com/a.pptx", "URL Import");
    await mock.exportDesign("D_SEED", "pdf");
    const pngPath = path.join(tmpDir, "up.png");
    await fs.writeFile(pngPath, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    await mock.uploadAssetFile(pngPath, "logo");
    await mock.uploadAsset("https://example.com/a.png", "remote_logo");
    const fld = await mock.createFolder("Docs");
    await mock.getFolder(fld.id);
    await mock.updateFolder(fld.id, "Docs2");
    await mock.listFolderItems(fld.id);
    await mock.moveFolderItem("D_SEED", fld.id);
    await mock.listBrandTemplates();
    await mock.getBrandTemplate("BT_1");
    await mock.getBrandTemplateDataset("BT_1");
    await mock.autofillBrandTemplate("BT_1", { a: { type: "text", text: "hi" } });
    const th = await mock.createCommentThread("D_SEED", "Hello");
    await mock.getCommentThread("D_SEED", th.id);
    await mock.createCommentReply("D_SEED", th.id, "Reply");
    await mock.listCommentReplies("D_SEED", th.id);
    await mock.deleteFolder(fld.id);

    // EncryptedFileTokenStore without explicit secret + OAuth metadata/introspect + LiveCanvaClient remaining branches
    const autoStore = new EncryptedFileTokenStore({ storePath: path.join(tmpDir, "auto-tokens.enc.json") });
    await autoStore.save({ access_token: "at_auto", refresh_token: "rt_auto", token_type: "bearer", expires_at: Date.now() + 3600_000, obtained_at: Date.now() });
    expect((await autoStore.load())?.access_token).toBe("at_auto");

    const liveFetch: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      const m = init?.method ?? "GET";
      if (url.pathname.endsWith("/oauth/introspect")) return jsonResp({ active: true });
      if (url.pathname.endsWith("/url-imports") && m === "POST") return jsonResp({ job: { id: "ui_1", status: "success", result: { designs: [{ id: "D_UI" }] } } });
      if (url.pathname.endsWith("/asset-uploads") && m === "POST") return jsonResp({ job: { id: "au_1", status: "success", asset: { id: "as_1" } } });
      if (url.pathname.endsWith("/assets/as_1")) return jsonResp({ asset: { id: "as_1", name: "a" } });
      if (url.pathname.endsWith("/folders/f1") && m === "GET") return jsonResp({ folder: { id: "f1", name: "N" } });
      if (url.pathname.endsWith("/folders/f1") && m === "PATCH") return jsonResp({ folder: { id: "f1", name: "N2" } });
      if (url.pathname.endsWith("/folders/f1") && m === "DELETE") return jsonResp({}, 204);
      if (url.pathname.endsWith("/folders/f1/items")) return jsonResp({ items: [] });
      if (url.pathname.endsWith("/folders/move")) return jsonResp({}, 204);
      if (url.pathname.endsWith("/brand-templates") && m === "GET") return jsonResp({ items: [] });
      if (url.pathname.endsWith("/brand-templates/bt1") && m === "GET") return jsonResp({ brand_template: { id: "bt1", title: "BT" } });
      if (url.pathname.endsWith("/designs/d1/comments") && m === "POST") return jsonResp({ thread: { id: "t1" } });
      if (url.pathname.endsWith("/designs/d1/comments/t1/replies") && m === "POST") return jsonResp({ reply: { id: "r1" } });
      if (url.pathname.endsWith("/designs/d404")) return jsonResp({ code: "not_found", message: "Missing" }, 404);
      if (url.pathname.endsWith("/designs/d500")) return jsonResp({ code: "internal_error", message: "Boom" }, 500);
      return jsonResp({ items: [] });
    };

    const oauth = new CanvaOAuthManager({ clientId: "cid", clientSecret: "sec", tokenStore: autoStore, fetchImpl: liveFetch });
    expect((await oauth.introspectToken()).active).toBe(true);
    expect((await oauth.getOAuthMetadata()).authentication_status).toBe("AUTHENTICATED");

    const live = new LiveCanvaClient({ oauthManager: oauth, fetchImpl: liveFetch, maxRetries: 1, pollInitialMs: 5 });
    expect((await live.importDesignFromUrl("https://example.com/d.pptx", "T")).id).toBe("ui_1");
    expect((await live.uploadAssetFile(pngPath, "Logo")).id).toBe("au_1");
    expect((await live.getAsset("as_1")).id).toBe("as_1");
    expect((await live.getFolder("f1")).id).toBe("f1");
    expect((await live.updateFolder("f1", "N2")).name).toBe("N2");
    await live.deleteFolder("f1");
    expect((await live.listFolderItems("f1")).items).toEqual([]);
    await live.moveFolderItem("d1", "f1");
    expect((await live.listBrandTemplates()).items).toEqual([]);
    expect((await live.getBrandTemplate("bt1")).id).toBe("bt1");
    expect((await live.createCommentThread("d1", "Hi")).id).toBe("t1");
    expect((await live.createCommentReply("d1", "t1", "Yo")).id).toBe("r1");
    await expect(live.getDesign("d404")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(live.getDesign("d500")).rejects.toMatchObject({ code: "CANVA_API_ERROR" });
  }, 60_000);

  it("covers connect-tools, canva_add_tasteful_slide 10 layouts, CSV/JSON parse branches, python-runner errors & CLI modes", async () => {
    const pptPath = path.join(tmpDir, "all-branches.pptx");
    const mock = new MockCanvaClient([{ id: "D_CLOUD_1", title: "Cloud Deck", page_count: 2 }]);
    const th = await mock.createCommentThread("D_CLOUD_1", "Initial comment");
    await mock.createCommentReply("D_CLOUD_1", th.id, "Reply note");

    const connServer = new McpServer({ name: "p9-conn", version: SERVER_VERSION });
    registerConnectTools(connServer, mock);
    const cTools = (connServer as any)._registeredTools;

    const infoRes = await cTools["canva_get_design_info"].handler({ design_id: "D_CLOUD_1", include_pages: true }, {});
    expect(JSON.parse(infoRes.content[0].text).pages).toHaveLength(2);

    const listRes = await cTools["canva_list_workspace_designs"].handler({ query: "Cloud", limit: 10 }, {});
    expect(JSON.parse(listRes.content[0].text).items).toHaveLength(1);

    const expRes = await cTools["canva_export_presentation_deck"].handler({ design_id: "D_CLOUD_1", format: "pdf" }, {});
    expect(JSON.parse(expRes.content[0].text).exportJob.status).toBe("success");

    const upRes = await cTools["canva_upload_asset"].handler({ imageUrl: "https://example.com/a.png", assetName: "AssetA" }, {});
    expect(JSON.parse(upRes.content[0].text).status).toBe("SUCCESS");

    const rdComRes = await cTools["canva_read_design_comments"].handler({ design_id: "D_CLOUD_1", thread_id: th.id, limit: 10 }, {});
    expect(JSON.parse(rdComRes.content[0].text).repliesCount).toBe(1);

    // Explicitly create slide before local confirmed auto_fix_from_comment
    await client.callTool({
      name: "presentation_create",
      arguments: { presentation_path: pptPath, title: "Target Comment Slide", overwrite: true },
    });

    const manualRes = await cTools["canva_auto_fix_from_comment"].handler(
      { comment_text: "looks good overall", presentation_path: pptPath, slide_number: 1, confirm_apply: true },
      {}
    );
    expect(JSON.parse(manualRes.content[0].text).status).toBe("MANUAL_REVIEW_REQUIRED");

    const applyRes = await cTools["canva_auto_fix_from_comment"].handler(
      { comment_text: "Switch to cool-white-slate and 18pt font", presentation_path: pptPath, slide_number: 1, confirm_apply: true, design_id: "D_CLOUD_1", post_reply: true },
      {}
    );
    expect(JSON.parse(applyRes.content[0].text).status).toBe("SUCCESS");

    // canva_add_tasteful_slide branches
    const tastyCalls = [
      { slide_number: 1, layout_type: "cover", title: "Cover", cover_data: { subtitle: "Sub", department: "R&D", metaTags: ["2026"] } },
      { slide_number: 2, layout_type: "kpi_dashboard", title: "KPI", kpi_metrics: [{ label: "Zero", value: 0 }, { label: "One", value: 1 }] },
      { slide_number: 3, layout_type: "card_comparison", title: "Comp", columns: [{ badge: "A", valScore: 0.7 }, { badge: "B", valScore: 0.9, isHero: true }] },
      { slide_number: 4, layout_type: "split_architecture", title: "Split", left_panel: { header: "L", points: [{ title: "P1", desc: "D1" }] }, right_panel: { header: "R", points: [{ title: "P2", desc: "D2" }] } },
      { slide_number: 5, layout_type: "pipeline_flow", title: "Pipe", pipeline_steps: [{ stepNumber: 1, title: "In", desc: "D" }, { stepNumber: 2, title: "Out", desc: "D" }] },
      { slide_number: 6, layout_type: "confusion_matrix", title: "CM", confusion_matrix_data: { matrix: { tp: { value: 10, label: "TP" }, tn: { value: 9, label: "TN" }, fp: { value: 1, label: "FP" }, fn: { value: 2, label: "FN" } } } },
      { slide_number: 7, layout_type: "native_chart", title: "Chart", native_chart_data: { chart_type: "line", categories: ["A", "B"], series: [{ name: "S", values: [1, 2] }] } },
      { slide_number: 8, layout_type: "process_timeline", title: "Timeline", timeline_steps: [{ stepNumber: 1, label: "P1", description: "D1" }, { stepNumber: 2, label: "P2", description: "D2" }] },
      { slide_number: 9, layout_type: "swot_matrix", title: "SWOT", swot_data: { strengths: ["S"], weaknesses: ["W"], opportunities: ["O"], threats: ["T"] } },
      { slide_number: 10, layout_type: "team_grid", title: "Team", team_members: [{ name: "Alice", role: "Lead" }, { name: "Bob", role: "Eng" }] },
    ];
    for (const tc of tastyCalls) {
      const r = await client.callTool({ name: "canva_add_tasteful_slide", arguments: { presentation_path: pptPath, palette_id: "corporate-navy", ...tc } });
      expect(r.isError).toBeFalsy();
    }

    // parseInputData CSV & JSON branches in visual-tools
    const parseSources = [
      { data_source: "Quadrant,Item\nStrength,Native charts\nWeakness,LibreOffice needed\nOpportunity,MCP 2026\nThreat,API changes", layout_preference: "swot_matrix" },
      { data_source: "Step,Title,Description\n1,Ingest,Read CSV\n2,Render,Build PPTX", layout_preference: "process_timeline" },
      { data_source: "Model,Score,Note\nModelA,0.8,Fast\nModelB,0.9,Best", layout_preference: "card_comparison" },
      { data_source: JSON.stringify({ steps: [{ stepNumber: 1, label: "Start", description: "Init" }, { stepNumber: 2, label: "End", description: "Done" }] }), layout_preference: "process_timeline" },
      { data_source: JSON.stringify({ columns: [{ badge: "M1", valScore: 10 }, { badge: "M2", valScore: 20 }] }), layout_preference: "card_comparison" },
    ];
    for (const src of parseSources) {
      const res = await client.callTool({ name: "canva_generate_deck_from_data", arguments: { ...src, presentation_path: pptPath, slide_number: 1 } });
      expect(res.isError).toBeFalsy();
    }

    // python-runner abort & error branches
    const ac = new AbortController();
    ac.abort();
    await expect(runPythonEngine("presentation_open", { presentationPath: pptPath }, { signal: ac.signal })).rejects.toThrow(/CANCELLED/);
    await expect(runPythonEngine("unknown_cmd_xyz" as any, {})).rejects.toThrow();

    // CLI metadata flags verification (--config, --agent-card, --oauth)
    const rootDir = path.resolve(import.meta.dirname, "..");
    const cfgOut = await execFileAsync("node", [path.join(rootDir, "dist", "index.js"), "--config"], { cwd: rootDir });
    expect(cfgOut.stdout).toContain("Registered Tools   : 37");
    const acOut = await execFileAsync("node", [path.join(rootDir, "dist", "index.js"), "--agent-card"], { cwd: rootDir });
    expect(acOut.stdout).toContain("canva-mcp-pro");
    const oaOut = await execFileAsync("node", [path.join(rootDir, "dist", "index.js"), "--oauth"], { cwd: rootDir });
    expect(JSON.parse(oaOut.stdout).code_challenge_methods_supported).toEqual(["S256"]);

    // In-process CLI coverage (--config, --agent-card, --oauth, --test)
    expect(await runCli(["--config"], { exitOnDone: false })).toBe(0);
    expect(await runCli(["--agent-card"], { exitOnDone: false })).toBe(0);
    expect(await runCli(["--oauth"], { exitOnDone: false })).toBe(0);
    expect(await runCli(["--test"], { exitOnDone: false })).toBe(true);
    expect(typeof showAgentCard).toBe("function");

    // Legacy visual + taste tools direct calls + error paths
    const cardCmp = await client.callTool({
      name: "canva_add_card_comparison",
      arguments: {
        presentation_path: pptPath,
        slide_number: 2,
        title: "Comparison Direct",
        columns: [
          { badge: "Baseline", val_score: 0.75, is_hero: false },
          { badge: "Variant", val_score: 0.88, is_hero: true },
        ],
      },
    });
    expect(cardCmp.isError).toBeFalsy();

    const splitRes = await client.callTool({
      name: "canva_add_split_architecture",
      arguments: {
        presentation_path: pptPath,
        slide_number: 3,
        title: "Split Direct",
        left_panel: { header: "Ingest", points: [{ title: "CSV", desc: "Read-only" }] },
        right_panel: { header: "Render", points: [{ title: "PPTX", desc: "Vector" }] },
      },
    });
    expect(splitRes.isError).toBeFalsy();

    const tlRes = await client.callTool({
      name: "canva_add_process_timeline",
      arguments: {
        presentation_path: pptPath,
        slide_number: 4,
        title: "Timeline Direct",
        steps: [
          { stepNumber: 1, label: "Extract", description: "Load rows" },
          { stepNumber: 2, label: "Validate", description: "Check nulls" },
        ],
      },
    });
    expect(tlRes.isError).toBeFalsy();

    const swotRes = await client.callTool({
      name: "canva_add_swot_matrix",
      arguments: {
        presentation_path: pptPath,
        slide_number: 5,
        title: "SWOT Direct",
        strengths: ["Typed schemas"],
        weaknesses: ["LibreOffice dependency"],
        opportunities: ["Automated QA"],
        threats: ["Token expiry"],
      },
    });
    expect(swotRes.isError).toBeFalsy();

    const teamRes = await client.callTool({
      name: "canva_add_team_grid",
      arguments: {
        presentation_path: pptPath,
        slide_number: 6,
        title: "Team Direct",
        members: [{ name: "Nguyen Van A", role: "Lead Engineer" }, { name: "Tran Thi B", role: "QA Lead" }],
      },
    });
    expect(teamRes.isError).toBeFalsy();

    const auditOk = await client.callTool({
      name: "canva_audit_entire_deck",
      arguments: { presentation_path: pptPath },
    });
    expect(auditOk.isError).toBeFalsy();

    const auditErr = await client.callTool({
      name: "canva_audit_entire_deck",
      arguments: { presentation_path: path.join(tmpDir, "missing-audit.pptx") },
    });
    expect(auditErr.isError).toBe(true);

    const slopCheck = await client.callTool({
      name: "canva_validate_slide_copy",
      arguments: {
        texts: [
          "Game-changing next-gen revolutionary paradigm shift! 🚀 " + "word ".repeat(85),
        ],
      },
    });
    expect((slopCheck.structuredContent as any).warnings.length).toBeGreaterThan(0);

    // Declarative preview_mode + unsafe_dev_script guard & dev execution
    const declPrev = await client.callTool({
      name: "canva_execute_layout_script",
      arguments: {
        presentation_path: pptPath,
        slide_number: 1,
        preview_mode: true,
        export_thumbnail: true,
        operations: [{ action: "add_textbox", params: { text: "Preview Note", x: 1, y: 9, w: 4, h: 0.6 } }],
      },
    });
    const declPrevJson = JSON.parse((declPrev.content as any)[0].text);
    expect(declPrevJson.originalSha256Before).toBe(declPrevJson.originalSha256After);
    expect(declPrevJson.originalModified).toBe(false);

    const oldExecMode = process.env.CANVA_MCP_EXECUTION_MODE;
    try {
      process.env.CANVA_MCP_EXECUTION_MODE = "unsafe_dev_script";
      const prevBlock = await client.callTool({
        name: "canva_execute_layout_script",
        arguments: {
          presentation_path: pptPath,
          script_type: "javascript",
          code: "console.log('blocked');",
          preview_mode: true,
        },
      });
      expect(prevBlock.isError).toBe(true);

      const devOk = await client.callTool({
        name: "canva_execute_layout_script",
        arguments: {
          presentation_path: pptPath,
          script_type: "javascript",
          code: "console.log('dev_ok');",
          preview_mode: false,
        },
      });
      expect(JSON.parse((devOk.content as any)[0].text).output).toBe("dev_ok");
    } finally {
      if (oldExecMode === undefined) delete process.env.CANVA_MCP_EXECUTION_MODE;
      else process.env.CANVA_MCP_EXECUTION_MODE = oldExecMode;
    }

    // Markdown + JSON SWOT + JSON KPI with diagnosticBoxes + empty error branch
    const extraDataSources = [
      {
        data_source: JSON.stringify({
          title: "JSON KPI",
          kpi_metrics: [{ label: "Latency", value: 0 }, { label: "Uptime", value: "99.9%" }],
          diagnostic_boxes: [{ title: "Finding", body: "Zero drops", type: "insight" }],
        }),
        layout_preference: "kpi_dashboard",
      },
      {
        data_source: JSON.stringify({
          strengths: ["Fast"],
          weaknesses: ["Small"],
          opportunities: ["Cloud"],
          threats: ["Cost"],
        }),
        layout_preference: "swot_matrix",
      },
      {
        data_source: "| Metric | Q1 | Q2 |\n| --- | --- | --- |\n| Latency | 12 | 9 |\n| Errors | 0 | 0 |\n",
        layout_preference: "data_science_deck",
      },
    ];
    for (const s of extraDataSources) {
      const dr = await client.callTool({ name: "canva_generate_deck_from_data", arguments: { ...s, presentation_path: pptPath, slide_number: 2 } });
      expect(dr.isError).toBeFalsy();
    }
    const emptyErr = await client.callTool({
      name: "canva_generate_deck_from_data",
      arguments: { data_source: "   ", presentation_path: pptPath, layout_preference: "kpi_dashboard" },
    });
    expect(emptyErr.isError).toBe(true);

    // Thumb missing error
    const thumbErr = await client.callTool({
      name: "canva_export_slide_thumbnail",
      arguments: { presentation_path: path.join(tmpDir, "missing-thumb.pptx"), slide_number: 1, visual_qa_loop: false },
    });
    expect(thumbErr.isError).toBe(true);

    // connect-tools cloud AUTH_REQUIRED (without token) + MockCanvaClient sync/upload/brand_kit branches
    const authReq = await client.callTool({
      name: "canva_sync_to_cloud",
      arguments: { presentation_path: pptPath, mode: "import_new", title: "NoToken" },
    });
    expect(authReq.isError).toBe(true);
    expect(JSON.parse((authReq.content as any)[0].text).status).toBe("AUTH_REQUIRED");

    const syncMockImport = await cTools["canva_sync_to_cloud"].handler(
      { presentation_path: pptPath, mode: "import_new", title: "MockImport" },
      {}
    );
    expect(JSON.parse(syncMockImport.content[0].text).operationMode).toBe("import_new");

    const syncUnsupported = await cTools["canva_sync_to_cloud"].handler(
      { design_id: "D_CLOUD_1", mode: "two_way_sync" },
      {}
    );
    expect(syncUnsupported.isError).toBe(true);
    expect(JSON.parse(syncUnsupported.content[0].text).errorCode).toBe("UNSUPPORTED_CAPABILITY");

    const upPng = path.join(tmpDir, "up_tool.png");
    await fs.writeFile(upPng, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const upFileRes = await cTools["canva_upload_asset"].handler(
      { filePath: upPng, assetName: "LocalPng" },
      {}
    );
    expect(JSON.parse(upFileRes.content[0].text).status).toBe("SUCCESS");

    const syncRead = await cTools["canva_sync_to_cloud"].handler(
      { design_id: "D_CLOUD_1", mode: "read_metadata" },
      {}
    );
    expect(JSON.parse(syncRead.content[0].text).operationMode).toBe("read_metadata");

    const syncExport = await cTools["canva_sync_to_cloud"].handler(
      { design_id: "D_CLOUD_1", mode: "export", export_format: "pdf" },
      {}
    );
    expect(JSON.parse(syncExport.content[0].text).operationMode).toBe("export");

    const syncUpdErr = await cTools["canva_sync_to_cloud"].handler(
      { design_id: "D_CLOUD_1", mode: "update_existing" },
      {}
    );
    expect(syncUpdErr.isError).toBe(true);

    const autoPrev = await cTools["canva_auto_fix_from_comment"].handler(
      { comment_text: "Use corporate-navy palette and 18pt font", presentation_path: pptPath, slide_number: 1, preview_mode: true },
      {}
    );
    expect(JSON.parse(autoPrev.content[0].text).status).toBe("PREVIEW_ONLY");

    const upMissingErr = await cTools["canva_upload_asset"].handler({ assetName: "Bad" }, {});
    expect(upMissingErr.isError).toBe(true);

    const bkUnsupported = await cTools["canva_sync_brand_kit"].handler({ brandKitId: "bk1" }, {});
    expect(bkUnsupported.isError).toBe(true);
    const noThreadComments = await cTools["canva_read_design_comments"].handler({ design_id: "D_CLOUD_1" }, {});
    expect(noThreadComments.isError).toBe(true);
    expect(JSON.parse(noThreadComments.content[0].text).errorCode).toBe("UNSUPPORTED_CAPABILITY");

    // presentation_* error catches
    const pErrs = [
      client.callTool({ name: "presentation_list_slides", arguments: { presentation_path: path.join(tmpDir, "no.pptx") } }),
      client.callTool({ name: "presentation_get_slide", arguments: { presentation_path: pptPath, slide_number: 999 } }),
      client.callTool({ name: "presentation_duplicate_slide", arguments: { presentation_path: pptPath, source_slide_number: 999 } }),
      client.callTool({ name: "presentation_move_slide", arguments: { presentation_path: pptPath, from_slide_number: 999, to_slide_number: 1 } }),
      client.callTool({ name: "presentation_delete_slide", arguments: { presentation_path: pptPath, slide_number: 999 } }),
      client.callTool({ name: "presentation_update_element", arguments: { presentation_path: pptPath, slide_number: 1 } }),
      client.callTool({ name: "presentation_apply_theme", arguments: { presentation_path: path.join(tmpDir, "no.pptx") } }),
      client.callTool({ name: "presentation_validate", arguments: { presentation_path: path.join(tmpDir, "no.pptx") } }),
      client.callTool({ name: "presentation_backup", arguments: { presentation_path: path.join(tmpDir, "no.pptx") } }),
      client.callTool({ name: "presentation_restore", arguments: { presentation_path: pptPath, backup_path: path.join(tmpDir, "no.pptx") } }),
    ];
    for (const pr of await Promise.all(pErrs)) {
      expect(pr.isError).toBe(true);
    }

    // Utility & palette edge helpers
    expect(getTastePalette("poster-chapters").id).toBe("academic-ivory");
    expect(getTastePalette("non-existent-id-xyz").id).toBeTruthy();
    const red = redactPii("email user@example.com postgres://u:p@10.0.0.1/db MST: 0123456789");
    expect(red.redactionCount).toBeGreaterThanOrEqual(2);
    expect(red.sanitized).not.toContain("user@example.com");
    expect(() => assertSafeWorkspacePath("bad\0path.pptx")).toThrow();

    // Error catches on visual & taste builders + preview_mode on canva_generate_deck_from_data + mcp-helpers
    const badPath = path.join(tmpDir, "bad\0deck.pptx");
    const visErrs = await Promise.all([
      client.callTool({ name: "canva_add_kpi_dashboard", arguments: { presentation_path: badPath, title: "E", kpi_metrics: [{ label: "A", value: 1 }, { label: "B", value: 2 }] } }),
      client.callTool({ name: "canva_add_card_comparison", arguments: { presentation_path: badPath, title: "E", columns: [{ badge: "A" }, { badge: "B" }] } }),
      client.callTool({ name: "canva_add_split_architecture", arguments: { presentation_path: badPath, title: "E", left_panel: { header: "L", points: [{ title: "P", desc: "D" }] }, right_panel: { header: "R", points: [{ title: "P", desc: "D" }] } } }),
      client.callTool({ name: "canva_add_process_timeline", arguments: { presentation_path: badPath, title: "E", steps: [{ label: "A", description: "B" }, { label: "C", description: "D" }] } }),
      client.callTool({ name: "canva_add_swot_matrix", arguments: { presentation_path: badPath, title: "E", strengths: ["S"], weaknesses: ["W"], opportunities: ["O"], threats: ["T"] } }),
      client.callTool({ name: "canva_add_team_grid", arguments: { presentation_path: badPath, title: "E", members: [{ name: "A", role: "Dev" }] } }),
      client.callTool({ name: "canva_add_tasteful_slide", arguments: { presentation_path: badPath, layout_type: "cover", title: "E" } }),
    ]);
    for (const ve of visErrs) {
      expect(ve.isError).toBe(true);
    }

    const genPrev = await client.callTool({
      name: "canva_generate_deck_from_data",
      arguments: {
        data_source: JSON.stringify([{ label: "PreviewVal", value: 0 }, { label: "PreviewTwo", value: -1 }]),
        presentation_path: pptPath,
        slide_number: 1,
        preview_mode: true,
        export_thumbnail: true,
      },
    });
    expect(JSON.parse((genPrev.content as any)[0].text).status).toBe("PREVIEW_ONLY");

    const progressSent: unknown[] = [];
    await reportProgress(
      { mcpReq: { _meta: { progressToken: "tok1" }, notify: async (n) => { progressSent.push(n); } } },
      1,
      2,
      "step 1"
    );
    expect(progressSent).toHaveLength(1);
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    expect(() => assertNotCancelled({ mcpReq: { signal: abortCtrl.signal } }, "testOp")).toThrow(/CANCELLED/);
    expect(structuredError("CUSTOM_ERR", "boom", { step: 1 }).isError).toBe(true);
  }, 180_000);
});
