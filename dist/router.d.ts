export declare const SECOND = 1000;
export declare const MINUTE: number;
export declare const HOUR: number;
export declare const DAY: number;
export interface PoolEntry {
    /** provider/model-id, as pi's model registry names it. */
    model: string;
    /** Requests per minute this model takes before we hold back on our side. */
    rpm?: number;
}
interface Cooldown {
    until: number;
    failures: number;
    reason: string;
    /** When it was set, so a request that started earlier cannot clear it by succeeding. */
    at: number;
}
export interface State {
    models: Record<string, Cooldown>;
    providers: Record<string, Cooldown>;
    /** Last rate-limit failure per shared-limit provider, to spot a limit across its models. */
    lastLimit: Record<string, {
        at: number;
        model: string;
    }>;
    /** Dispatch times in the last minute, for models with an rpm cap. */
    dispatched: Record<string, number[]>;
    /**
     * Models that answered but took long to start, until when. A preference, not a cooldown: a
     * slow model still serves when nothing faster is ready.
     */
    slow: Record<string, number>;
}
/** A first token later than this marks a model slow; free queues swing from 2 s to over 30 s. */
export declare const SLOW_START: number;
/** How long a slow start keeps a model behind faster ones. */
export declare const SLOW_FOR: number;
export type Kind = "auth" | "denied" | "minute" | "hourly" | "daily" | "weekly" | "monthly" | "quota" | "gone" | "slow" | "rate" | "client" | "other";
/** First match wins. base doubles with each consecutive failure, up to max. */
declare const KINDS: {
    kind: Kind;
    pattern: RegExp;
    base: number;
    max: number;
}[];
export declare function emptyState(): State;
declare function isGemini3(modelId: string): boolean;
export { isGemini3 };
export type SignatureConstraint = {
    mode: "unrestricted";
} | {
    mode: "blocked";
} | {
    mode: "pinned";
    model: string;
};
/**
 * Gemini 3 models require every replayed functionCall to carry the thought signature the
 * model that made it received, and pi only replays a signature to that exact provider+model.
 * If the conversation has signed tool calls from one Gemini 3 model, only that model can
 * serve it; if from multiple (or any without a valid signature), no Gemini 3 model can.
 */
export declare function signatureConstraint(messages: readonly unknown[]): SignatureConstraint;
export declare function splitKey(key: string): {
    provider: string;
    id: string;
};
export declare function keyOf(model: {
    provider: string;
    id: string;
}): string;
/** The cooldown state in one directory, shared by every pi process through a lock file. */
export declare class Store {
    readonly dir: string;
    readonly file: string;
    private readonly lock;
    private readonly claim;
    constructor(dir: string);
    /** Cooldowns are a cache of what failed: a missing or corrupt file costs a few failed requests, not the router. */
    load(): State;
    private save;
    /**
     * Prefer deletion through a hard-link snapshot. A busy claim may be orphaned by a killed
     * process, and some filesystems reject hard links, so callers eventually use the bounded
     * token-checked fallback below.
     */
    private deleteLockIf;
    /**
     * Node has no compare-and-unlink operation. Token checks constrain the risk, but a timed-out
     * claimant cleaning up can briefly disrupt a newer claim, and replacement can race the final
     * read and unlink. This fallback is used only after a bounded wait or when hard links are
     * unavailable, preserving liveness.
     */
    private deleteLockFallback;
    /** Wait briefly for a live claimant, then guarantee that lock cleanup returns. */
    private deleteLockEventually;
    /**
     * Load, change and save the state as one step across processes. A waiter takes a lock over
     * once it is 5 s old. Hard-link claims make deletion ownership-safe; orphaned claims and
     * filesystems without hard links fall back after a bounded wait so updates cannot deadlock.
     */
    update<T>(change: (state: State) => T): T;
}
/** Server-requested delay in ms, from the wordings providers use in error bodies. A bare number is seconds. */
export declare function parseRetryAfter(text: string): number | undefined;
/**
 * The kind of a failure. A 504 status from NVIDIA is a hang reported early: with autorouter's short
 * poll window NVIDIA answers 504 in about 7 s for a model it cannot serve, and a 1-minute cooldown
 * had a dead GLM 5.3 retried every few minutes. Only the leading status counts, and only from
 * NVIDIA; another provider's 504 may be a passing gateway blip.
 */
export declare function classify(text: string, provider?: string): (typeof KINDS)[number];
/**
 * Ms until a day/week/month limit resets: the next UTC boundary (midnight, Monday, the 1st).
 * Providers' daily quotas overwhelmingly reset at UTC midnight, and a limit spent at 01:00 is
 * spent until then, not for the backoff's hour. Undefined for limits with no period in the text.
 */
export declare function periodResetMs(kind: Kind, now: number): number | undefined;
/** Cool a model down after a failure; returns the cooldown in ms. */
export declare function penalize(state: State, key: string, text: string, now: number, sharedLimits?: string[]): number;
/**
 * A model answered a request that started at startedAt: whatever cooled it or its provider before
 * then is over. A cooldown set after the request started stays, since it is newer evidence.
 */
export declare function recover(state: State, key: string, startedAt: number): void;
export declare function readyAt(state: State, entry: PoolEntry, now: number): number;
/**
 * Record how long a model took to its first token. A start slower than SLOW_START marks it for
 * SLOW_FOR; a fast start does not clear the mark early, or a slow model could clear itself the
 * moment it is the only one ready and flap back to the front. Expired marks are pruned here.
 */
export declare function noteStart(state: State, key: string, firstTokenMs: number, now: number): void;
export type Choice = {
    pick: PoolEntry;
} | {
    pick?: undefined;
    next: PoolEntry;
    waitMs: number;
};
/**
 * The model for one request, from entries that have credentials, in pool order. Models that
 * started slowly lately go behind the rest. Within a turn it stays on the model already working
 * on it, unless that model is slow and a faster one is ready; a retry avoids the model that just
 * failed, even if its cooldown was lost. With nothing ready it names the model that frees up first.
 */
export declare function choose(entries: PoolEntry[], state: State, now: number, previous?: string, failed?: string): Choice;
/** Count a dispatch against the model's rpm cap. */
export declare function reserve(state: State, entry: PoolEntry, now: number): void;
/**
 * Pick a model, waiting for one to free up, but never longer than maxWait in total: other
 * processes can keep taking the model that was about to free up. Returns the last choice, which
 * has no pick when the deadline would pass first.
 */
export declare function pickWithin(attempt: () => Choice, maxWait: number, sleep: (ms: number) => Promise<void>, clock?: () => number): Promise<Choice>;
/**
 * Client errors (400, 413, 422) reroute at most `limit` times in two minutes in one process, then
 * stay with pi: a request that fails everywhere should stop, not cool every model in turn.
 * Returns the updated list of reroute times, or undefined when the limit is reached.
 */
export declare function clientReroute(times: number[], now: number, limit?: number): number[] | undefined;
/** Why a model is not ready, for /autorouter. */
export declare function coolingReason(state: State, entry: PoolEntry, now: number): string | undefined;
export declare function formatDuration(ms: number): string;
