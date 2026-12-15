import { type PoolEntry } from "./router.ts";
export declare const REMOTE_URL = "https://raw.githubusercontent.com/Triangulation5/autorouter/main/pool.json";
export interface ModelMeta {
    id: string;
    name: string;
    reasoning: boolean;
    input: ("text" | "image")[];
    contextWindow: number;
    maxTokens: number;
}
export interface RankedEntry extends PoolEntry {
    score?: number;
    status?: string;
}
/** How hard a fast-list model may think before it answers, sent as reasoning_effort. */
export declare const EFFORTS: readonly ["none", "minimal", "low", "medium", "high"];
export type Effort = (typeof EFFORTS)[number];
export interface FastEntry extends PoolEntry {
    effort?: Effort;
}
export interface PoolFile {
    version: 1;
    generated: string;
    /** Providers whose limits are per account or IP, not per model. */
    sharedLimits: string[];
    /** Model lists for autorouter's own providers. */
    models: Record<string, ModelMeta[]>;
    pool: RankedEntry[];
    /** Quick models for one-shot questions, fastest first; empty when the file has none. */
    fast: FastEntry[];
}
export interface UserConfig {
    pool?: RankedEntry[];
    /** Models (provider/id) or whole providers to leave out. */
    exclude?: string[];
    /** Models to move to the front, in this order. */
    prefer?: string[];
    /** Fetch the nightly pool from GitHub. Default true. */
    autoUpdate?: boolean;
    /** Replace the fast list. */
    fast?: FastEntry[];
}
/** pi's agent directory, resolved as pi resolves it, so the CLI and pi share one state. */
export declare function agentDir(env?: NodeJS.ProcessEnv): string;
/** Where autorouter keeps its state, cache and config. */
export declare function stateDir(env?: NodeJS.ProcessEnv): string;
/**
 * Validate a pool file. Invalid entries are dropped, not fatal, so one bad row cannot take the
 * router down. A pool from GitHub keeps only models of free providers and of autorouter's own.
 */
export declare function parsePool(raw: any): PoolFile;
/** The pool.json shipped in the package. */
export declare function bundledPool(): PoolFile;
/** The user's config, or the last good read of it while an editor is halfway through saving. */
export declare function readConfig(dir: string): UserConfig;
export type PoolSource = "bundled" | "nightly" | "config";
/** The pool in effect: the newer of the bundled and nightly pools, then the user's config. */
export declare function loadPool(dir: string, bundled: PoolFile): {
    pool: PoolFile;
    source: PoolSource;
};
/** Whether a download is due: the copy is 12 hours old and no failed try asked to wait. */
export declare function refreshDue(dir: string, now?: number): boolean;
/**
 * Download the nightly pool when due, or always with force. Returns true when a newer pool was
 * stored. A failure keeps the last good pool and tries again an hour later.
 */
export declare function refreshRemote(dir: string, options?: {
    force?: boolean;
    fetch?: typeof fetch;
    now?: number;
}): Promise<boolean>;
