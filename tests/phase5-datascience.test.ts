import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/server";
import { registerVisualTools } from "../src/tools/visual-tools.js";

describe("Phase 5 — Data Science Presentation Tool Integration", () => {
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "canva-mcp-p5-"));
  });

  afterAll(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("canva_generate_deck_from_data generates multi-slide Data Science deck from CSV without modifying input or fabricating ROC", async () => {
    const csvPath = path.join(tmpDir, "experiment.csv");
    const csvContent = [
      "x,y,y_true,y_pred",
      "1.0,2.2,0,0",
      "2.0,4.1,0,0",
      "3.0,5.9,0,1",
      "4.0,8.0,1,1",
      "5.0,10.2,1,1",
      "6.0,11.8,1,1",
    ].join("\n");
    await fs.writeFile(csvPath, csvContent, "utf-8");
    const inputShaBefore = crypto.createHash("sha256").update(await fs.readFile(csvPath)).digest("hex");

    const outPptx = path.join(tmpDir, "ds-output.pptx");
    const server = new McpServer({ name: "p5-test", version: "4.0.0" });
    registerVisualTools(server);
    const tool = (server as any)._registeredTools["canva_generate_deck_from_data"];

    const res = await tool.handler(
      {
        data_source: csvPath,
        presentation_path: outPptx,
        multi_slide: true,
        locale: "vi",
        source_label: "Controlled Regression & Class Sample",
        units: { x: "ms", y: "MB" },
        target_column: "y_true",
        prediction_column: "y_pred",
        x_column: "x",
        y_column: "y",
        preview_mode: false,
        export_thumbnail: false,
      },
      {}
    );

    expect(res.isError).toBeUndefined();
    const body = JSON.parse(res.content[0].text);
    expect(body.status).toBe("SUCCESS");
    expect(body.selectedLayout).toBe("data_science_deck");
    expect(body.plannedSlideCount).toBeGreaterThanOrEqual(7);
    expect(body.datascience.units).toEqual({ x: "ms", y: "MB" });
    // Continuous score column wasn't provided -> warning emitted cleanly instead of fake ROC
    expect(body.warnings.some((w: string) => w.includes("ROC"))).toBe(true);

    const inputShaAfter = crypto.createHash("sha256").update(await fs.readFile(csvPath)).digest("hex");
    expect(inputShaAfter).toBe(inputShaBefore);
    const stat = await fs.stat(outPptx);
    expect(stat.size).toBeGreaterThan(20_000);
  });
});
