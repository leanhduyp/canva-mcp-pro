import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

describe("Phase 7 — Official MCP Client SDK Stdio Protocol & 16 Presentation Tools", () => {
  let tmpDir: string;
  let client: Client;
  let transport: StdioClientTransport;

  beforeAll(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "canva-mcp-p7-"));
    transport = new StdioClientTransport({
      command: "node",
      args: [path.join(PROJECT_ROOT, "dist", "index.js")],
      cwd: PROJECT_ROOT,
      stderr: "pipe",
    });
    client = new Client({ name: "phase7-contract-client", version: "4.0.0" });
    await client.connect(transport);
  }, 30_000);

  afterAll(async () => {
    await client?.close().catch(() => {});
    await transport?.close().catch(() => {});
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("negotiates tools/resources/prompts capabilities and exposes 37 tools with outputSchema & annotations", async () => {
    const caps = client.getServerCapabilities();
    expect(caps?.tools).toBeDefined();
    expect(caps?.resources).toBeDefined();
    expect(caps?.prompts).toBeDefined();

    const { tools } = await client.listTools();
    const names = new Set(tools.map((t) => t.name));
    expect(tools.length).toBe(37);

    const required16 = [
      "presentation_create",
      "presentation_open",
      "presentation_list_slides",
      "presentation_get_slide",
      "presentation_duplicate_slide",
      "presentation_move_slide",
      "presentation_delete_slide",
      "presentation_update_element",
      "presentation_apply_theme",
      "presentation_generate_from_outline",
      "presentation_generate_from_dataset",
      "presentation_render_preview",
      "presentation_validate",
      "presentation_export",
      "presentation_backup",
      "presentation_restore",
    ];
    for (const r of required16) {
      expect(names.has(r)).toBe(true);
    }
    for (const t of tools) {
      expect(t.inputSchema).toBeDefined();
      expect(t.outputSchema).toBeDefined();
    }

    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(
      expect.arrayContaining([
        "canva-mcp://palettes",
        "canva-mcp://design-styles",
        "canva-mcp://layouts",
        "canva-mcp://capabilities",
      ])
    );

    const capRead = await client.readResource({ uri: "canva-mcp://capabilities" });
    const capJson = JSON.parse((capRead.contents[0] as any).text);
    expect(capJson.localOoxmlLayouts).toBe(25);

    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(
      expect.arrayContaining(["create_datascience_deck", "review_presentation_quality"])
    );
    const pRes = await client.getPrompt({
      name: "create_datascience_deck",
      arguments: { dataset_path: "data.csv", output_pptx: "out.pptx", locale: "vi" },
    });
    expect(pRes.messages.length).toBeGreaterThanOrEqual(1);
  });

  it("executes full 16 presentation_* tool lifecycle with structuredContent, pagination, progress & backup/restore", async () => {
    const pptPath = path.join(tmpDir, "e2e-deck.pptx");
    const exportPdfPath = path.join(tmpDir, "e2e-deck.pdf");
    const progressEvents: number[] = [];

    // 1. presentation_create
    const createRes = await client.callTool({
      name: "presentation_create",
      arguments: {
        presentation_path: pptPath,
        title: "MCP Protocol Deck",
        subtitle: "2026-07-28 Spec Verification",
        style_id: "corporate",
      },
    });
    expect(createRes.isError).toBeFalsy();
    expect((createRes.structuredContent as any).status).toBe("SUCCESS");

    // 2. presentation_generate_from_outline (with progress callback)
    const outlineRes = await client.callTool(
      {
        name: "presentation_generate_from_outline",
        arguments: {
          presentation_path: pptPath,
          style_id: "scientific",
          slides: [
            { layoutType: "cover", title: "Phase 7 E2E", subtitle: "Structured MCP Output" },
            { layoutType: "kpi_dashboard", title: "Metrics", kpiMetrics: [{ label: "Zero", value: 0 }, { label: "Score", value: 94.2 }] },
            { layoutType: "quote", quote: "Structured schemas prevent ambiguous tool outputs.", author: "MCP Architecture" },
            { layoutType: "conclusion", title: "Summary", summary: "Validated end-to-end.", contributions: [{ title: "Typed", detail: "outputSchema" }] },
          ],
        },
      },
      {
        onprogress: (p) => progressEvents.push(p.progress),
      }
    );
    expect(outlineRes.isError).toBeFalsy();
    expect((outlineRes.structuredContent as any).plannedSlideCount).toBe(4);
    expect(progressEvents.length).toBeGreaterThanOrEqual(1);

    // 3. presentation_open & paginated presentation_list_slides
    const openRes = await client.callTool({
      name: "presentation_open",
      arguments: { presentation_path: pptPath },
    });
    expect((openRes.structuredContent as any).slideCount).toBe(4);

    const page1 = await client.callTool({
      name: "presentation_list_slides",
      arguments: { presentation_path: pptPath, offset: 0, limit: 2, detail_level: "summary" },
    });
    expect((page1.structuredContent as any).slides).toHaveLength(2);
    expect((page1.structuredContent as any).nextOffset).toBe(2);

    const page2 = await client.callTool({
      name: "presentation_list_slides",
      arguments: { presentation_path: pptPath, offset: 2, limit: 2, detail_level: "summary" },
    });
    expect((page2.structuredContent as any).slides).toHaveLength(2);
    expect((page2.structuredContent as any).nextOffset).toBeNull();

    // 4. presentation_get_slide & presentation_update_element
    const getS2 = await client.callTool({
      name: "presentation_get_slide",
      arguments: { presentation_path: pptPath, slide_number: 2, detail_level: "standard" },
    });
    expect((getS2.structuredContent as any).title).toBe("Metrics");

    const updRes = await client.callTool({
      name: "presentation_update_element",
      arguments: {
        presentation_path: pptPath,
        slide_number: 2,
        shape_name: "Slide Title",
        text: "Updated KPI Title",
      },
    });
    expect((updRes.structuredContent as any).status).toBe("SUCCESS");

    // 5. presentation_backup before destructive edits
    const bkpRes = await client.callTool({
      name: "presentation_backup",
      arguments: { presentation_path: pptPath },
    });
    const backupPath = (bkpRes.structuredContent as any).backupPath;
    const backupSha = (bkpRes.structuredContent as any).sha256;
    expect(backupPath).toBeTruthy();

    // 6. duplicate, move, delete slides + apply_theme
    const dupRes = await client.callTool({
      name: "presentation_duplicate_slide",
      arguments: { presentation_path: pptPath, source_slide_number: 2, target_slide_number: 3 },
    });
    expect((dupRes.structuredContent as any).slideCount).toBe(5);

    const moveRes = await client.callTool({
      name: "presentation_move_slide",
      arguments: { presentation_path: pptPath, from_slide_number: 5, to_slide_number: 2 },
    });
    expect((moveRes.structuredContent as any).status).toBe("SUCCESS");

    const delRes = await client.callTool({
      name: "presentation_delete_slide",
      arguments: { presentation_path: pptPath, slide_number: 4 },
    });
    expect((delRes.structuredContent as any).slideCount).toBe(4);

    const themeRes = await client.callTool({
      name: "presentation_apply_theme",
      arguments: { presentation_path: pptPath, style_id: "academic-research" },
    });
    expect((themeRes.structuredContent as any).slidesUpdated).toEqual([1, 2, 3, 4]);

    // 7. presentation_validate + presentation_render_preview (no base64 by default!) + presentation_export
    const valRes = await client.callTool({
      name: "presentation_validate",
      arguments: { presentation_path: pptPath },
    });
    expect((valRes.structuredContent as any).slideCount).toBe(4);

    const prevRes = await client.callTool({
      name: "presentation_render_preview",
      arguments: { presentation_path: pptPath, slide_number: 1, include_base64: false },
    });
    const prevBody = prevRes.structuredContent as any;
    expect(prevBody.base64Png).toBeUndefined();
    expect(prevBody.outputPath).toMatch(/\.png$/);

    const expRes = await client.callTool({
      name: "presentation_export",
      arguments: { presentation_path: pptPath, format: "pdf", output_path: exportPdfPath },
    });
    expect((expRes.structuredContent as any).pdfPath).toBe(path.resolve(exportPdfPath));

    // 8. presentation_restore reverts file to exact backup SHA-256
    const restRes = await client.callTool({
      name: "presentation_restore",
      arguments: { presentation_path: pptPath, backup_path: backupPath },
    });
    expect((restRes.structuredContent as any).status).toBe("SUCCESS");
    const restoredSha = crypto.createHash("sha256").update(await fs.readFile(pptPath)).digest("hex");
    expect(restoredSha).toBe(backupSha);

    // 9. presentation_generate_from_dataset
    const dsOut = path.join(tmpDir, "ds-p7.pptx");
    const dsRes = await client.callTool({
      name: "presentation_generate_from_dataset",
      arguments: {
        data_source: "col_a,col_b\n1,2\n2,4\n3,6\n4,8\n5,10\n",
        presentation_path: dsOut,
        locale: "en",
        x_column: "col_a",
        y_column: "col_b",
      },
    });
    expect((dsRes.structuredContent as any).status).toBe("SUCCESS");
    expect((dsRes.structuredContent as any).plannedSlideCount).toBeGreaterThanOrEqual(5);

    // 10. Request cancellation via pre-aborted AbortController
    const ac = new AbortController();
    ac.abort();
    await expect(
      client.callTool(
        { name: "presentation_open", arguments: { presentation_path: pptPath } },
        { signal: ac.signal }
      )
    ).rejects.toThrow();
  }, 120_000);
});
