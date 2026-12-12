/**
 * Resolve the root python/ package directory reliably from src/ or dist/.
 */
export declare function getPythonEngineRoot(): string;
export interface PythonRunOptions {
    timeoutMs?: number;
    signal?: AbortSignal;
}
/**
 * Invoke the modular Python engine via JSON over stdin (never interpolates user data into code).
 */
export declare function runPythonEngine<T = any>(command: string, payload: Record<string, unknown>, options?: PythonRunOptions): Promise<T>;
