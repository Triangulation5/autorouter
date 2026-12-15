/**
 * The pool: which models free/auto may use, best first, and the model lists of autorouter's own
 * providers. Three layers, later ones winning:
 *
 * 1. pool.json shipped in the package.
 * 2. The nightly pool.json from GitHub, cached in <agent dir>/autorouter/pool-cache.json, checked at
 *    the start of each session and each turn, and downloaded when the copy is 12 hours old (an
 *    hour after a failed try). It may only name models free by each provider's rule (providers.ts).
 * 3. <agent dir>/autorouter/config.json, the user's: replace the pool, exclude or prefer models, or
 *    turn the download off. Nothing in it is restricted; it is the user's own choice.
 *
 * Besides the pool, a short `fast` list serves one-shot questions where time to the answer
 * matters more than coding skill (`autorouter ask --fast`). It comes from data/fast.json through the
 * same nightly file, under the same free rules.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { allowedInRemotePool, OWN_PROVIDERS } from "./providers.js";
import { HOUR } from "./router.js";
// This fork has no nightly pool regeneration of its own (upstream's scripts/workflows were not
// carried over), so downloads come from upstream's nightly pool; this repo's own pool.json is
// only the bundled fallback. Point this at your own repo once you restore nightly regeneration.
export const REMOTE_URL = "https://raw.githubusercontent.com/itsgg/vazhi/main/pool.json";
const REFRESH_EVERY = 12 * HOUR;
/** After a failed download: one network blip should not hold back tonight's pool for 12 hours. */
const RETRY_AFTER = HOUR;
/** How hard a fast-list model may think before it answers, sent as reasoning_effort. */
export const EFFORTS = ["none", "minimal", "low", "medium", "high"];
/** pi's agent directory, resolved as pi resolves it, so the CLI and pi share one state. */
export function agentDir(env = process.env) {
    const dir = env.PI_CODING_AGENT_DIR;
    if (dir)
        return dir === "~" ? homedir() : dir.startsWith("~/") ? join(homedir(), dir.slice(2)) : dir;
    return join(homedir(), ".pi", "agent");
}
/** Where autorouter keeps its state, cache and config. */
export function stateDir(env = process.env) {
    return join(agentDir(env), "autorouter");
}
const ID = /^[A-Za-z0-9._:@/+-]{1,200}$/;
function isModelKey(value) {
    return typeof value === "string" && ID.test(value) && value.indexOf("/") > 0;
}
function entry(raw) {
    if (!isModelKey(raw?.model))
        return undefined;
    const out = { model: raw.model };
    if (Number.isInteger(raw.rpm) && raw.rpm > 0 && raw.rpm < 10_000)
        out.rpm = raw.rpm;
    if (typeof raw.score === "number" && Number.isFinite(raw.score))
        out.score = raw.score;
    if (typeof raw.status === "string" && raw.status.length < 40)
        out.status = raw.status;
    return out;
}
function fastEntry(raw) {
    const base = entry(raw);
    if (!base)
        return undefined;
    const out = { model: base.model };
    if (base.rpm)
        out.rpm = base.rpm;
    if (EFFORTS.includes(raw.effort))
        out.effort = raw.effort;
    return out;
}
function remoteAllowed(e) {
    const slash = e.model.indexOf("/");
    return allowedInRemotePool(e.model.slice(0, slash), e.model.slice(slash + 1));
}
function meta(raw) {
    const ok = typeof raw?.id === "string" &&
        ID.test(raw.id) &&
        typeof raw.name === "string" &&
        raw.name.length <= 120 &&
        typeof raw.reasoning === "boolean" &&
        Array.isArray(raw.input) &&
        raw.input.length > 0 &&
        raw.input.every((i) => i === "text" || i === "image") &&
        Number.isInteger(raw.contextWindow) &&
        raw.contextWindow >= 1_000 &&
        raw.contextWindow <= 20_000_000 &&
        Number.isInteger(raw.maxTokens) &&
        raw.maxTokens >= 256 &&
        raw.maxTokens <= raw.contextWindow;
    return ok
        ? { id: raw.id, name: raw.name, reasoning: raw.reasoning, input: raw.input, contextWindow: raw.contextWindow, maxTokens: raw.maxTokens }
        : undefined;
}
/**
 * Validate a pool file. Invalid entries are dropped, not fatal, so one bad row cannot take the
 * router down. A pool from GitHub keeps only models of free providers and of autorouter's own.
 */
export function parsePool(raw) {
    if (raw?.version !== 1 || !Array.isArray(raw.pool))
        throw new Error("not a autorouter pool file (version 1)");
    const pool = raw.pool.map(entry).filter((e) => !!e && remoteAllowed(e));
    const fast = (Array.isArray(raw.fast) ? raw.fast : [])
        .map(fastEntry)
        .filter((e) => !!e && remoteAllowed(e));
    const models = {};
    for (const provider of Object.keys(OWN_PROVIDERS)) {
        const list = Array.isArray(raw.models?.[provider]) ? raw.models[provider] : [];
        models[provider] = list
            .map(meta)
            .filter((m) => !!m && allowedInRemotePool(provider, m.id));
    }
    const sharedLimits = Array.isArray(raw.sharedLimits) ? raw.sharedLimits.filter((p) => typeof p === "string") : [];
    return { version: 1, generated: typeof raw.generated === "string" ? raw.generated : "", sharedLimits, models, pool, fast };
}
/** The pool.json shipped in the package. */
export function bundledPool() {
    return parsePool(readJson(fileURLToPath(new URL("../pool.json", import.meta.url))));
}
function readJson(file) {
    return JSON.parse(readFileSync(file, "utf8"));
}
function writeAtomic(file, data) {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`);
    renameSync(tmp, file);
}
let lastConfig = {};
/** The user's config, or the last good read of it while an editor is halfway through saving. */
export function readConfig(dir) {
    let raw;
    try {
        raw = readJson(join(dir, "config.json"));
    }
    catch (error) {
        if (error.code === "ENOENT")
            return (lastConfig = {});
        return lastConfig;
    }
    const config = {};
    if (Array.isArray(raw?.pool))
        config.pool = raw.pool.map(entry).filter((e) => !!e);
    if (Array.isArray(raw?.exclude))
        config.exclude = raw.exclude.filter((x) => typeof x === "string");
    if (Array.isArray(raw?.prefer))
        config.prefer = raw.prefer.filter(isModelKey);
    if (typeof raw?.autoUpdate === "boolean")
        config.autoUpdate = raw.autoUpdate;
    if (Array.isArray(raw?.fast))
        config.fast = raw.fast.map(fastEntry).filter((e) => !!e);
    return (lastConfig = config);
}
function readCache(dir) {
    try {
        const raw = readJson(join(dir, "pool-cache.json"));
        const time = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
        return { fetchedAt: time(raw?.fetchedAt), retryAt: time(raw?.retryAt), pool: raw?.pool ? parsePool(raw.pool) : undefined };
    }
    catch {
        return { fetchedAt: 0, retryAt: 0 };
    }
}
/** The pool in effect: the newer of the bundled and nightly pools, then the user's config. */
export function loadPool(dir, bundled) {
    const cached = readCache(dir).pool;
    const base = cached && cached.generated > bundled.generated ? cached : bundled;
    const config = readConfig(dir);
    let entries = config.pool ?? base.pool;
    const excluded = (model) => (config.exclude ?? []).some((x) => model === x || model.startsWith(x.endsWith("/") ? x : `${x}/`));
    entries = entries.filter((e) => !excluded(e.model));
    if (config.prefer?.length) {
        const front = config.prefer.map((m) => entries.find((e) => e.model === m) ?? { model: m });
        entries = [...front, ...entries.filter((e) => !config.prefer.includes(e.model))];
    }
    // A nightly pool from before the fast list existed has none; the bundled one stands in.
    const fast = (config.fast ?? (base.fast.length ? base.fast : bundled.fast)).filter((e) => !excluded(e.model));
    const source = config.pool ? "config" : base === cached ? "nightly" : "bundled";
    return { pool: { ...base, pool: entries, fast }, source };
}
/** Whether a download is due: the copy is 12 hours old and no failed try asked to wait. */
export function refreshDue(dir, now = Date.now()) {
    if (readConfig(dir).autoUpdate === false)
        return false;
    const cache = readCache(dir);
    return now >= cache.retryAt && (cache.fetchedAt === 0 || now - cache.fetchedAt >= REFRESH_EVERY);
}
/**
 * Download the nightly pool when due, or always with force. Returns true when a newer pool was
 * stored. A failure keeps the last good pool and tries again an hour later.
 */
export async function refreshRemote(dir, options = {}) {
    const now = options.now ?? Date.now();
    if (readConfig(dir).autoUpdate === false)
        return false;
    if (!options.force && !refreshDue(dir, now))
        return false;
    const cache = readCache(dir);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "pool-cache.json");
    try {
        const response = await (options.fetch ?? fetch)(REMOTE_URL, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok)
            throw new Error(`HTTP ${response.status}`);
        const pool = parsePool(await response.json());
        // Another pi process may have stored a newer pool while this download ran.
        if ((readCache(dir).pool?.generated ?? "") > pool.generated)
            return false;
        writeAtomic(file, { fetchedAt: now, retryAt: 0, pool });
        return pool.generated !== cache.pool?.generated;
    }
    catch {
        // Re-read: a download that succeeded meanwhile, here or in another process, wins.
        const latest = readCache(dir);
        if (latest.fetchedAt > cache.fetchedAt)
            return false;
        writeAtomic(file, { fetchedAt: latest.fetchedAt, retryAt: now + RETRY_AFTER, pool: latest.pool });
        return false;
    }
}
