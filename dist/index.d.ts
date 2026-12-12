#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/server";
export declare const SERVER_VERSION = "4.0.0-alpha.1";
export declare function createServer(): McpServer;
export declare function runCliDiagnostics(options?: {
    exitOnDone?: boolean;
}): Promise<boolean>;
export declare function showCliConfig(options?: {
    exitOnDone?: boolean;
}): number;
export declare function showAgentCard(options?: {
    exitOnDone?: boolean;
}): Promise<number>;
export declare function showOAuthMetadata(options?: {
    exitOnDone?: boolean;
}): Promise<number>;
export declare function runCli(args?: string[], options?: {
    exitOnDone?: boolean;
}): Promise<boolean | number>;
