# autorouter

A free LLM router for the [pi coding agent](https://pi.dev). Pick the model `autorouter/auto` and each request goes to the best free model that is answering right now. If that model fails or hangs, the request moves to the next one, and every pi session on the machine skips the failed model until it recovers.

autorouter is a rebrand/fork of [vazhi](https://github.com/itsgg/vazhi) (MIT, by itsgg), with a quieter UI: the "Working..." line stays plain (no model name beside it), no error or warning messages from the router are shown, and the only router notice is `Rerouted from [model] to [model]`.

## Install

From GitHub (once the repo exists at `Triangulation5/autorouter`):

```bash
pi install git:Triangulation5/autorouter
```

Or from a local checkout:

```bash
pi install ~/Projects/autorouter
```

Then make it the default in `~/.pi/agent/settings.json`:

```json
{
  "defaultProvider": "autorouter",
  "defaultModel": "auto",
  "httpIdleTimeoutMs": 45000,
  "retry": { "enabled": true, "maxRetries": 5, "baseDelayMs": 300, "maxAgentDelayMs": 4000 }
}
```

Each retry goes to a different model, so pi needs more than its default of 3. The 45-second idle timeout stops a hung provider from holding a request for five minutes.

State (cooldowns, cached pool, config) lives in `~/.pi/agent/autorouter/` — note this is a new directory, separate from any old `~/.pi/agent/vazhi/`.

## Keys

No key is needed. Without one, autorouter uses Kilo, OVHcloud and LLM7. Free keys add more models. Add them in pi with `/login <provider>`:

| Provider | Key from | Adds |
|---|---|---|
| `nvidia` | build.nvidia.com | GLM 5.3 Flash, Nemotron 3 Ultra and more, up to 40 requests a minute |
| `google` | aistudio.google.com/app/apikey | Gemini Flash, about 20 requests a day, and Flash-Lite |
| `openrouter` | openrouter.ai/keys | 50 free requests a day across its `:free` models |
| `ollama-cloud` | ollama.com/settings/keys | a small monthly credit for its starter models |
| `zai-free` | z.ai | GLM 4.7 Flash, no daily cap |
| `groq` | console.groq.com | the fast list only: Qwen3.8 27B and GPT-OSS answer in under a second; 30 requests a minute, 1,000 a day |

Use keys from free plans. A paid key is billed by its provider, for example a Google key on a project with billing enabled.

## Commands

`/autorouter` shows the pool and what is cooling down. `/autorouter reset` clears the cooldowns. `/autorouter update` downloads the latest pool now.

## Command line

The same router runs without pi. `autorouter ask` sends one question to the best free model that is up and prints the answer:

```bash
autorouter ask "what does the -S flag of ls do"
git diff | autorouter ask --system "Write a one-line commit subject for this diff."
autorouter ask --fast --system "Reply with one bash command." "find files over 1GB"
```

`--fast` asks the fast list instead of the coding pool: models that answer short questions in about a second, Groq first. When the first has not answered within 1.5 seconds, a second is asked too and the first answer wins. `--json` prints the answer with the model and the time taken. The exit status is 0 for an answer, 1 when no model answered, 2 for bad usage.

`autorouter status [--fast]`, `autorouter reset` and `autorouter update` do what `/autorouter` does in pi. The command line shares pi's state and keys: a model cooling in pi is skipped here, and the other way round. Keys come from pi's `~/.pi/agent/auth.json`, then from `GROQ_API_KEY`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`, `OLLAMA_API_KEY` and `ZAI_API_KEY`. Without any, Kilo and OVH still answer.

From JavaScript, `import { ask } from "autorouter/core"` does the same.

## How it works

autorouter tries the pool in order and skips models that are cooling down. Within one turn it stays on the same model unless that model fails or is slow.

A failed model cools down for as long as the provider asks. Otherwise the error decides: 30 seconds for a rate limit, 15 minutes for a hang, 6 hours for a rejected key, and repeat failures double the time. A spent day, week or month limit ("free-models-per-day", a weekly or monthly quota) cools the model until the period resets at UTC midnight, Monday, or the 1st of the month, so a model whose daily quota is gone is not asked again that day.

NVIDIA's free tier can hold a request for up to an hour when it has no capacity. While autorouter routes, it asks NVIDIA to give up after 5 seconds, so the request moves on in about 7. A model that takes more than 15 seconds to start answering goes behind faster models for 10 minutes.

pi's "Working..." line is left plain; when a model fails and the request is rerouted, autorouter shows only `Rerouted from [model] to [model]`.

## The pool and its updates

The shipped `pool.json` is the bundled pool. Installed copies can also download a newer pool nightly from GitHub, cached in `~/.pi/agent/autorouter/pool-cache.json`.

`REMOTE_URL` in `src/pool.ts` points at upstream's nightly pool (`itsgg/vazhi`), because this fork carries no nightly regeneration of its own; the shipped `pool.json` is the bundled fallback. Point it at your own repo if you restore nightly regeneration there (your repo's default branch must publish `pool.json` at its root).

## Configuration

`~/.pi/agent/autorouter/config.json`, every field optional:

```json
{
  "exclude": ["llm7", "google/gemini-3.6-flash"],
  "prefer": ["nvidia/nvidia/nemotron-3-ultra-550b-a55b"],
  "autoUpdate": true
}
```

`exclude` drops models or whole providers, from the pool and the fast list. `prefer` moves models to the front of the pool. `pool` and `fast` replace either list with your own, as `{ "model": "provider/id" }` entries; a fast entry may add `"effort": "none"`, `"minimal"` or `"low"`, sent as the model's reasoning effort. `autoUpdate: false` stops the nightly download.

## Safety

The downloaded list names models, never URLs or keys. Base URLs live in `src/providers.ts`, and each provider has a rule there that admits only its free models. A tampered list cannot send your prompts anywhere new or move you to a paid model. Your own `config.json` is not checked.

## Caveats

- Free tiers may log prompts or train on them. Kilo, NVIDIA and OpenRouter's free providers say so.
- autorouter builds on pi's virtual-model API, which pi marks experimental.
- Free limits change often, so the bundled pool ages until nightly updates are pointed at your repo.

## Development

```bash
npm install
npm run build        # tsc -> dist/ (CLI + core; the pi extension loads src/index.ts directly)
node dist/cli.js status
pi -e ./src/index.ts # run pi with this checkout
```

## License

MIT. Forked/rebranded from vazhi by itsgg; see `LICENSE`.
