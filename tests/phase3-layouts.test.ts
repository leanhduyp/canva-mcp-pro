import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/server";
import { SlideEngine } from "../src/engine/slide-engine.js";
import { registerTasteTools } from "../src/tools/taste-tools.js";

describe("Phase 3 — Presentation Rendering Engine (25 Layouts & Pipeline)", () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "canva-mcp-p3-"));
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("canva_add_tasteful_slide exposes and executes extended Phase 3 geometric layouts", async () => {
    const server = new McpServer({ name: "p3-test", version: "4.0.0" });
    registerTasteTools(server);
    const tools = (server as any)._registeredTools;
    const deckPath = path.join(tmpDir, "phase3-mcp.pptx");

    const addTool = tools["canva_add_tasteful_slide"];
    const r1 = await addTool.handler(
      {
        presentation_path: deckPath,
        slide_number: 1,
        layout_type: "section_divider",
        palette_id: "corporate-navy",
        title: "Phương pháp & Kiến trúc",
        subtitle_context: "Thử nghiệm bố cục chuẩn Phase 3",
        export_thumbnail: false,
        layout_payload: { sectionNumber: "01" },
      },
      {}
    );
    expect(r1.isError).toBeUndefined();
    expect(JSON.parse(r1.content[0].text).layoutType).toBe("section_divider");

    const r2 = await addTool.handler(
      {
        presentation_path: deckPath,
        slide_number: 2,
        layout_type: "technical_architecture",
        palette_id: "corporate-navy",
        title: "Kiến trúc đa tầng",
        export_thumbnail: false,
        layout_payload: {
          layers: [
            { name: "Clients", nodes: ["Claude Desktop", "VS Code", "Cursor"] },
            { name: "MCP Server", nodes: ["Tool Router", "Schema Guard"] },
            { name: "Render Engine", nodes: ["Geometry Engine", "python-pptx"] },
          ],
          specs: [{ label: "Zero False Mocks", value: "Strict Auth/Capability checks" }],
        },
      },
      {}
    );
    expect(r2.isError).toBeUndefined();
    expect(JSON.parse(r2.content[0].text).status).toBe("SUCCESS");

    const auditTool = tools["canva_audit_entire_deck"];
    const auditRes = await auditTool.handler(
      { presentation_path: deckPath, min_body_font_pt: 12, require_presenter: false },
      {}
    );
    const auditJson = JSON.parse(auditRes.content[0].text);
    expect(auditJson.totalSlides).toBe(2);
  });

  it("SlideEngine.runPipeline renders multi-slide deck cleanly in one transaction", async () => {
    const engine = new SlideEngine();
    const outPath = path.join(tmpDir, "pipeline-deck.pptx");
    const result = await engine.runPipeline({
      presentationPath: outPath,
      slides: [
        { layoutType: "cover", title: "Pipeline Verification", subtitle: "Phase 3" },
        {
          layoutType: "dataset_overview",
          title: "Dataset Stats",
          summaryStats: [{ label: "Missing Values", value: 0 }],
          columns: [{ name: "target", dtype: "int64", nonNull: 500, summary: "0 or 1" }],
        },
        {
          layoutType: "quote",
          quote: "Mỗi bố cục phải giải quyết một bài toán truyền đạt hình học khác nhau.",
          author: "Design Engineering",
        },
      ],
    });
    expect(result.ok).toBe(true);
    expect(result.plannedSlideCount).toBe(3);
    const stat = await fs.stat(outPath);
    expect(stat.size).toBeGreaterThan(10_000);
  });
});
