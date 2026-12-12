import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs/promises";
import path from "path";
import os from "os";
import crypto from "crypto";
import { McpServer } from "@modelcontextprotocol/server";
import { registerAllTools } from "../src/tools/index.js";
import { SlideEngine } from "../src/engine/slide-engine.js";
import { parseCsvTable, formatScalarValue } from "../src/utils/csv-parser.js";
import { resolvePresentationPath } from "../src/utils/path-guard.js";

async function sha256File(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

describe("Phase 1 P0 Bug Fixes & Data Integrity", () => {
  let tmpDir: string;
  let pptPath: string;
  let server: McpServer;
  let tools: Record<string, any>;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "canva-mcp-p1-"));
    pptPath = path.join(tmpDir, "deck.pptx");
    server = new McpServer({ name: "test-server", version: "4.0.0-alpha.1" });
    registerAllTools(server);
    tools = (server as any)._registeredTools;
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("preserves 0, false, and negative numbers while rejecting null/empty as missing", () => {
    expect(formatScalarValue(0)).toBe("0");
    expect(formatScalarValue(0.0)).toBe("0");
    expect(formatScalarValue(-42.5)).toBe("-42.5");
    expect(formatScalarValue(false)).toBe("false");
    expect(formatScalarValue(null)).toBeUndefined();
    expect(formatScalarValue(undefined)).toBeUndefined();
    expect(formatScalarValue("   ")).toBeUndefined();
  });

  it("parses CSV with quoted commas accurately", () => {
    const csv = `Metric,Value,Note
"Revenue, Q1",0,"Zero baseline, initial"
"Growth, YoY",-12.5,"Negative ""quoted"" note"`;
    const table = parseCsvTable(csv);
    expect(table.headers).toEqual(["Metric", "Value", "Note"]);
    expect(table.rows[0]).toEqual(["Revenue, Q1", "0", "Zero baseline, initial"]);
    expect(table.rows[1]).toEqual(["Growth, YoY", "-12.5", 'Negative "quoted" note']);
  });

  it("canva_generate_deck_from_data preserves 0 and quoted CSV commas and never injects 100.0%", async () => {
    const tool = tools["canva_generate_deck_from_data"];
    const csvInput = `Metric,Value,Subtext,Status
"Errors, Critical",0,"Zero defects, verified",success
"Margin, Delta",-2.5,"Slight decline",warning`;

    const res = await tool.handler({
      data_source: csvInput,
      presentation_path: pptPath,
      slide_number: 1,
      title: "Integrity Check",
      export_thumbnail: false,
      preview_mode: false,
    });
    expect(res.isError).toBeUndefined();
    const parsed = JSON.parse(res.content[0].text);
    expect(parsed.status).toBe("SUCCESS");
    expect(parsed.parsedPayload.kpiMetrics[0].value).toBe("0");
    expect(parsed.parsedPayload.kpiMetrics[1].value).toBe("-2.5");
    expect(parsed.parsedPayload.kpiMetrics[0].label).toBe("ERRORS, CRITICAL");
  });

  it("canva_generate_deck_from_data rejects null value instead of coercing to 100.0%", async () => {
    const tool = tools["canva_generate_deck_from_data"];
    const res = await tool.handler({
      data_source: JSON.stringify([{ label: "Missing Metric", value: null, subtext: "No value" }]),
      presentation_path: pptPath,
      slide_number: 1,
      export_thumbnail: false,
    });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain("missing");
  });

  it("canva_generate_deck_from_data rejects unparseable input without hardcoded Decision Tree fallback", async () => {
    const tool = tools["canva_generate_deck_from_data"];
    const res = await tool.handler({
      data_source: "just one random unparseable line without structure",
      presentation_path: pptPath,
      slide_number: 1,
      export_thumbnail: false,
    });
    expect(res.isError).toBe(true);
  });

  it("canva_execute_layout_script really adds and mutates shapes in PPTX", async () => {
    const se = new SlideEngine();
    await se.buildCoverSlide({
      presentationPath: pptPath,
      slideNumber: 1,
      title: "Base Cover",
    });
    const beforeHash = await sha256File(pptPath);

    const execTool = tools["canva_execute_layout_script"];
    const res = await execTool.handler({
      script_type: "declarative_json",
      presentation_path: pptPath,
      slide_number: 1,
      operations: [
        { action: "add_textbox", params: { name: "VerifyBox", text: "Verified Real Textbox", x: 1.5, y: 6.0 } },
        { action: "update_text", params: { shapeName: "VerifyBox", text: "Updated Real Textbox" } },
      ],
      export_thumbnail: false,
      preview_mode: false,
    });
    expect(res.isError).toBeUndefined();
    const body = JSON.parse(res.content[0].text);
    expect(body.status).toBe("SUCCESS");
    expect(body.shapesAfter).toBe(body.shapesBefore + 1);
    expect(await sha256File(pptPath)).not.toBe(beforeHash);
  });

  it("canva_auto_fix_from_comment in preview_mode preserves original file SHA-256 and skips Canva writes", async () => {
    const se = new SlideEngine();
    await se.buildCoverSlide({
      presentationPath: pptPath,
      slideNumber: 1,
      title: "Original Untouched Slide",
    });
    const shaBefore = await sha256File(pptPath);

    const fixTool = tools["canva_auto_fix_from_comment"];
    const res = await fixTool.handler(
      {
        comment_text: "Switch to cool-white-slate and 20pt font",
        presentation_path: pptPath,
        slide_number: 1,
        preview_mode: true,
        export_thumbnail: false,
      },
      { mcpReq: { signal: new AbortController().signal } }
    );
    expect(res.isError).toBeUndefined();
    const body = JSON.parse(res.content[0].text);
    expect(body.status).toBe("PREVIEW_ONLY");
    expect(body.previewOnly).toBe(true);
    expect(body.originalModified).toBe(false);
    expect(body.canvaWriteExecuted).toBe(false);
    expect(body.originalSha256Before).toBe(shaBefore);
    expect(body.originalSha256After).toBe(shaBefore);
    expect(await sha256File(pptPath)).toBe(shaBefore);
  });

  it("requires presentation_path when DEFAULT_PRESENTATION_PATH is unset (no mrduy hardcode)", () => {
    expect(() => resolvePresentationPath("")).toThrow(/VALIDATION_ERROR/);
  });

  it("canva_export_slide_thumbnail renders a real non-placeholder PNG", async () => {
    const se = new SlideEngine();
    await se.buildKpiDashboard({
      presentationPath: pptPath,
      slideNumber: 1,
      title: "Thumbnail Check",
      kpiMetrics: [
        { label: "COUNT", value: 0, subtext: "Zero check", status: "success" },
        { label: "RATE", value: "91.2%", subtext: "Measured", status: "normal" },
      ],
    });
    const outPng = path.join(tmpDir, "real_thumb.png");
    const thumbTool = tools["canva_export_slide_thumbnail"];
    const res = await thumbTool.handler({
      presentation_path: pptPath,
      slide_number: 1,
      output_path: outPng,
    });
    expect(res.isError).toBeUndefined();
    const stat = await fs.stat(outPng);
    expect(stat.size).toBeGreaterThan(5000);
  });
});
