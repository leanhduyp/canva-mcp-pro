import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/**
 * Resolve the root python/ package directory reliably from src/ or dist/.
 */
export function getPythonEngineRoot() {
    // From dist/engine/python-runner.js or src/engine/python-runner.ts -> ../../python
    return path.resolve(__dirname, "..", "..", "python");
}
const SECRET_ENV_KEYS = [
    "CANVA_ACCESS_TOKEN",
    "CANVA_REFRESH_TOKEN",
    "CANVA_CLIENT_SECRET",
    "CANVA_CLIENT_ID",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "GITHUB_TOKEN",
];
/**
 * Build a sanitized child environment without leaking Canva or third-party credentials to Python.
 */
function buildSanitizedPythonEnv() {
    const env = { ...process.env };
    for (const key of SECRET_ENV_KEYS) {
        delete env[key];
    }
    const pyRoot = getPythonEngineRoot();
    env.PYTHONPATH = env.PYTHONPATH ? `${pyRoot}${path.delimiter}${env.PYTHONPATH}` : pyRoot;
    env.PYTHONIOENCODING = "utf-8";
    return env;
}
/**
 * Invoke the modular Python engine via JSON over stdin (never interpolates user data into code).
 */
export async function runPythonEngine(command, payload, options = {}) {
    if (options.signal?.aborted) {
        throw new Error(`CANCELLED: Python engine command '${command}' was cancelled before start.`);
    }
    const pythonBin = process.env.PYTHON_BIN || "python";
    const timeoutMs = options.timeoutMs ?? 60_000;
    const env = buildSanitizedPythonEnv();
    return new Promise((resolve, reject) => {
        const child = spawn(pythonBin, ["-m", "canva_mcp_engine.cli", "--command", command], {
            env,
            stdio: ["pipe", "pipe", "pipe"],
            windowsHide: true,
        });
        let stdout = "";
        let stderr = "";
        let settled = false;
        const cleanupAbort = () => {
            if (options.signal && onAbort) {
                options.signal.removeEventListener("abort", onAbort);
            }
        };
        const timer = setTimeout(() => {
            if (settled)
                return;
            settled = true;
            child.kill("SIGKILL");
            cleanupAbort();
            reject(new Error(`Python engine command '${command}' timed out after ${timeoutMs}ms.`));
        }, timeoutMs);
        const onAbort = () => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            child.kill("SIGKILL");
            cleanupAbort();
            reject(new Error(`Python engine command '${command}' was cancelled.`));
        };
        if (options.signal) {
            if (options.signal.aborted) {
                onAbort();
                return;
            }
            options.signal.addEventListener("abort", onAbort, { once: true });
        }
        child.stdout.setEncoding("utf-8");
        child.stderr.setEncoding("utf-8");
        child.stdout.on("data", (chunk) => {
            stdout += chunk;
        });
        child.stderr.on("data", (chunk) => {
            stderr += chunk;
        });
        child.on("error", (err) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            cleanupAbort();
            reject(new Error(`Failed to spawn Python engine (${pythonBin}): ${err.message}`));
        });
        child.on("close", (code) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            cleanupAbort();
            if (code !== 0) {
                try {
                    const parsedErr = JSON.parse(stderr.trim());
                    reject(new Error(`${parsedErr.errorType || "PythonEngineError"}: ${parsedErr.error || stderr.trim()}`));
                    return;
                }
                catch {
                    reject(new Error(`Python engine command '${command}' failed (exit ${code}): ${stderr.trim() || stdout.trim()}`));
                    return;
                }
            }
            try {
                const parsed = JSON.parse(stdout.trim());
                resolve(parsed);
            }
            catch (err) {
                reject(new Error(`Invalid JSON output from Python engine '${command}': ${err.message} | raw=${stdout.slice(0, 300)}`));
            }
        });
        child.stdin.write(JSON.stringify(payload), "utf-8");
        child.stdin.end();
    });
}
//# sourceMappingURL=python-runner.js.map