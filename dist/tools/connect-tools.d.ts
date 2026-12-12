import { McpServer } from "@modelcontextprotocol/server";
import { CanvaClient } from "../canva-client.js";
import { CanvaClientInterface } from "../canva/types.js";
export declare function registerConnectTools(server: McpServer, clientOverride?: CanvaClientInterface & Partial<CanvaClient>): void;
