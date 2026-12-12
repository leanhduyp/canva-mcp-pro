import { McpServer } from "@modelcontextprotocol/server";
import { registerVisualTools } from "./visual-tools.js";
import { registerConnectTools } from "./connect-tools.js";
import { registerTasteTools } from "./taste-tools.js";
import { registerPresentationTools } from "./presentation-tools.js";
import { registerResourcesAndPrompts } from "./mcp-resources-prompts.js";
import { STANDARD_OUTPUT_SCHEMA } from "./mcp-helpers.js";

/**
 * Install transparent MCP 2026-07-28 compliance wrapper onto server.registerTool so ALL
 * 37 tools (21 legacy canva_* + 16 presentation_*) declare an outputSchema, enforce
 * AbortSignal cancellation checks, and emit structuredContent alongside text JSON.
 */
function installStandardMcpWrapper(server: McpServer) {
  const rawRegister = server.registerTool.bind(server) as (...args: any[]) => any;
  (server as any).registerTool = (name: string, config: any, cb: (...cbArgs: any[]) => any) => {
    const normalizedConfig = {
      ...config,
      outputSchema: config.outputSchema ?? STANDARD_OUTPUT_SCHEMA,
    };
    const wrappedCb = async (args: any, ctx: any) => {
      if (ctx?.mcpReq?.signal?.aborted) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: JSON.stringify({
                status: "ERROR",
                errorCode: "CANCELLED",
                message: `Tool '${name}' was cancelled before execution.`,
              }),
            },
          ],
        };
      }
      const res = await cb(args, ctx);
      if (
        res &&
        !res.isError &&
        res.structuredContent === undefined &&
        Array.isArray(res.content) &&
        res.content[0]?.type === "text" &&
        typeof res.content[0].text === "string"
      ) {
        try {
          const parsed = JSON.parse(res.content[0].text);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            if (typeof parsed.status !== "string") {
              parsed.status = "SUCCESS";
            }
            return {
              ...res,
              structuredContent: parsed,
            };
          }
        } catch {
          // Non-JSON text output left untouched
        }
      }
      return res;
    };
    return rawRegister(name, normalizedConfig, wrappedCb);
  };
}

export function registerAllTools(server: McpServer) {
  installStandardMcpWrapper(server);
  registerVisualTools(server);
  registerConnectTools(server);
  registerTasteTools(server);
  registerPresentationTools(server);
  registerResourcesAndPrompts(server);
}
