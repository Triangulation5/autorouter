export interface AskOptions {
    prompt: string;
    system?: string;
    /** Ask the fast list, hedging slow starts. Default false: the pool, one model at a time. */
    fast?: boolean;
    maxTokens?: number;
    temperature?: number;
    /** Total time for the question, retries included. */
    timeoutMs?: number;
    signal?: AbortSignal;
    /** For tests: the network, the environment (PI_CODING_AGENT_DIR, keys) and the clock. */
    fetch?: typeof fetch;
    env?: NodeJS.ProcessEnv;
}
export interface Answer {
    text: string;
    /** provider/model-id that answered. */
    model: string;
    ms: number;
}
export declare class AskError extends Error {
    name: string;
}
/** Start a second model when the first has not answered in this long (fast mode only). */
export declare const HEDGE_AFTER: number;
/** The key for a provider: pi's auth.json first, as pi does, then the environment. */
export declare function keyLookup(env?: NodeJS.ProcessEnv): (provider: string) => string | undefined;
/** Whether autorouter can call this model on its own: it knows the endpoint, and has a key or needs none. */
export declare function callable(model: string, key: (provider: string) => string | undefined): boolean;
/** Text of a chat completion, without a <think> block some models put in the answer. */
export declare function answerText(body: any): string;
/** Ask one question; resolves with the first good answer or rejects with an AskError naming why. */
export declare function ask(options: AskOptions): Promise<Answer>;
