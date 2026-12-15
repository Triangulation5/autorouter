/**
 * Where requests may go. Base URLs live here and nowhere else: the nightly pool can name models
 * but never endpoints, so a bad pool file cannot send anyone's prompts or keys somewhere new.
 */
/** Sent as the key by providers that serve anonymous callers; the header hook strips it. */
export declare const ANONYMOUS_KEY = "autorouter-anonymous";
export interface OwnProvider {
    name: string;
    baseUrl: string;
    /** Set for providers that answer without a key; a key from /login still replaces it. */
    anonymous?: boolean;
    compat: Record<string, unknown>;
}
/** Providers autorouter registers itself. Their model lists come from the pool file. */
export declare const OWN_PROVIDERS: Record<string, OwnProvider>;
/**
 * Endpoints for providers pi ships itself, which the autorouter command line calls without pi. pi
 * keeps its own copy of these for the extension; Cloudflare is left out because its URL needs
 * an account id, so the command line skips its models.
 */
export declare const BUILTIN_ENDPOINTS: Record<string, string>;
/** The environment variable pi reads each provider's key from, used when auth.json has none. */
export declare const KEY_ENV: Record<string, string>;
/** Where requests for a provider go, or undefined for one autorouter cannot call on its own. */
export declare function endpointOf(provider: string): string | undefined;
/**
 * How long NVIDIA may hold a request it cannot serve. pi's catalog asks for 3600 s, so a model
 * whose workers are down hangs until the client gives up (45 s with the README's settings); at
 * 5 s NVIDIA answers 504 within about 7 s and autorouter reroutes. A model that is working is not cut
 * off: measured 2026-10-11, a request that took 59 s to its first byte still came back 200.
 */
export declare const NVCF_POLL_SECONDS = "5";
export declare function allowedInRemotePool(provider: string, id: string): boolean;
export declare function isOwnProvider(provider: string): boolean;
