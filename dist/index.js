#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { registerAllTools } from "./tools/index.js";
import { DEFAULT_PRESENTATION_PATH, CANVA_API_BASE_URL } from "./constants.js";
import { listTastePalettes, DEFAULT_PALETTE_ID } from "./taste/palettes.js";
import { CanvaClient } from "./canva-client.js";
import { getPythonEngineRoot } from "./engine/python-runner.js";
const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SERVER_VERSION = "4.0.0-alpha.1";
export function createServer() {
    const server = new McpServer({
        name: "canva-mcp-pro",
        version: SERVER_VERSION,
    });
    registerAllTools(server);
    return server;
}
export async function runCliDiagnostics(options = {}) {
    console.log("=================================================");
    console.log(`CANVA MCP PRO v${SERVER_VERSION} - ENVIRONMENT DIAGNOSTICS (--test)`);
    console.log("=================================================\n");
    let allOk = true;
    // 1. Check Node.js runtime
    console.log(`[1/5] Node.js Runtime: ${process.version} (Platform: ${process.platform})`);
    const nodeMajor = parseInt(process.version.replace(/^v/, "").split(".")[0], 10);
    if (nodeMajor >= 18) {
        console.log("  OK: Node.js >= 18.0.0.");
    }
    else {
        console.error("  FAIL: Node.js >= 18.0.0 required.");
        allOk = false;
    }
    // 2. Check Python & modular engine
    console.log("\n[2/5] Python Runtime & canva_mcp_engine...");
    try {
        const pyBin = process.env.PYTHON_BIN || "python";
        const pyRoot = getPythonEngineRoot();
        const env = { ...process.env, PYTHONPATH: pyRoot };
        const { stdout } = await execFileAsync(pyBin, [
            "-c",
            "import pptx, PIL, canva_mcp_engine; from canva_mcp_engine.render.renderer import find_soffice_executable; print(f'pptx={pptx.__version__}, PIL={PIL.__version__}, soffice={find_soffice_executable()}')",
        ], { env });
        console.log(`  OK: ${stdout.trim()}`);
    }
    catch (err) {
        console.error(`  FAIL: Python engine error: ${err.message}`);
        allOk = false;
    }
    // 3. Check optional Default Presentation Path
    console.log("\n[3/5] Default Presentation Path (DEFAULT_PRESENTATION_PATH)...");
    if (!DEFAULT_PRESENTATION_PATH) {
        console.log("  INFO: DEFAULT_PRESENTATION_PATH is unset (pass presentation_path per tool call).");
    }
    else {
        try {
            const stat = await fs.stat(DEFAULT_PRESENTATION_PATH);
            const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
            console.log(`  OK: Found '${DEFAULT_PRESENTATION_PATH}' (${sizeMb} MB)`);
        }
        catch {
            console.warn(`  WARN: Configured DEFAULT_PRESENTATION_PATH not found: '${DEFAULT_PRESENTATION_PATH}'`);
        }
    }
    // 4. Check Canva Connect API Token
    console.log("\n[4/5] Canva Connect API Credentials...");
    const token = process.env.CANVA_ACCESS_TOKEN;
    if (token) {
        console.log("  OK: CANVA_ACCESS_TOKEN configured.");
    }
    else {
        console.log("  INFO: CANVA_ACCESS_TOKEN not set (local PPTX tools active; cloud tools require OAuth token).");
    }
    // 5. Check Tool Registry Count
    console.log("\n[5/5] MCP Tool Registry...");
    const dummyServer = createServer();
    const registeredCount = Object.keys(dummyServer._registeredTools || {}).length;
    console.log(`  OK: ${registeredCount} MCP tools registered.`);
    console.log("\n=================================================");
    if (allOk) {
        console.log("DIAGNOSTICS PASSED.");
    }
    else {
        console.error("DIAGNOSTICS FAILED.");
    }
    console.log("=================================================");
    if (options.exitOnDone ?? true) {
        process.exit(allOk ? 0 : 1);
    }
    return allOk;
}
export function showCliConfig(options = {}) {
    console.log("=================================================");
    console.log(`CANVA MCP PRO v${SERVER_VERSION} - CONFIGURATION (--config)`);
    console.log("=================================================\n");
    const dummyServer = createServer();
    const tools = dummyServer._registeredTools || {};
    const toolNames = Object.keys(tools);
    const palettes = listTastePalettes();
    console.log(`Server Name        : canva-mcp-pro`);
    console.log(`Version            : ${SERVER_VERSION}`);
    console.log(`Transport          : stdio / JSON-RPC 2.0`);
    console.log(`Canva API Endpoint : ${CANVA_API_BASE_URL}`);
    console.log(`Default PPTX Path  : ${DEFAULT_PRESENTATION_PATH || "(unset — passed per request)"}`);
    console.log(`Default Palette    : ${DEFAULT_PALETTE_ID} (${palettes.length} palettes loaded)`);
    console.log(`Registered Tools   : ${toolNames.length}`);
    console.log("\nTools:");
    toolNames.forEach((t, i) => console.log(`  ${i + 1}. ${t}`));
    console.log("\n=================================================");
    if (options.exitOnDone ?? true) {
        process.exit(0);
    }
    return 0;
}
export async function showAgentCard(options = {}) {
    const cardPath = path.resolve(__dirname, "..", ".well-known", "agent.json");
    try {
        const content = await fs.readFile(cardPath, "utf-8");
        console.log(content);
    }
    catch (err) {
        console.error("Error reading Agent Card:", err.message);
        if (options.exitOnDone ?? true) {
            process.exit(1);
        }
        return 1;
    }
    if (options.exitOnDone ?? true) {
        process.exit(0);
    }
    return 0;
}
export async function showOAuthMetadata(options = {}) {
    const client = new CanvaClient();
    console.log(JSON.stringify(await client.getOAuth2Metadata(), null, 2));
    if (options.exitOnDone ?? true) {
        process.exit(0);
    }
    return 0;
}
export async function runCli(args = process.argv.slice(2), options = {}) {
    if (args.includes("--test")) {
        return runCliDiagnostics(options);
    }
    if (args.includes("--config")) {
        return showCliConfig(options);
    }
    if (args.includes("--agent-card")) {
        return showAgentCard(options);
    }
    if (args.includes("--oauth")) {
        return showOAuthMetadata(options);
    }
    serveStdio(createServer);
    console.error(`canva-mcp-pro server v${SERVER_VERSION} running on stdio`);
    return 0;
}
const isExecutedDirectly = typeof process.argv[1] === "string" &&
    path.resolve(process.argv[1]) === path.resolve(__filename);
if (isExecutedDirectly) {
    runCli().catch((err) => {
        console.error("CLI startup error:", err);
        process.exit(1);
    });
}
//# sourceMappingURL=index.js.map