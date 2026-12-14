# Expense chat audit and operation

## Incident on 14 December 2026

The previous chat handler reserved a provider attempt before every question, including the four Money shortcuts. Replaying the original planner request with the first shortcut and no financial data returned HTTP 429, code `credit_balance_exhausted`, type `insufficient_quota`. Both the configured default model lookup and the smaller router model lookup returned 200. The project authenticated but could not fund a completion. Changing the model or retrying cannot restore project credits.

Supabase auth settings and the usage log were reachable. The four recent chat reservations all reached the planning stage, recorded roughly 1.5–1.9 seconds of latency, and had null token counts. No answer reservation or usable completion appeared in that sample. The old log schema did not record HTTP status. The local development log had no matching request details. The checked-in handler already recognized this quota code. The precise catch branch behind the earlier generic message therefore remains unconfirmed.

Funding the API project or configuring a funded server key is required for provider-backed questions. No credentials, billing settings, database policies or production deployments were changed.

## Request flow

The client sends one question plus a rolling topic, category, period and optional short item term. The server also accepts the prior six-message format and discards assistant claims. Supabase verifies the cookie or bearer token. Every financial read uses the session client and an explicit owner filter. The service key is confined to server usage accounting. Live schema inspection confirmed RLS and owner policies on expenses, budgets, savings goals, item classifications, insights and usage logs.

Direct lookups use Money tools and paise arithmetic. Analysis reads active rows for the requested period and category, applies existing user corrections and recomputes historical comparisons from current records. An exact description total excludes approximate matches. Related records use cosine similarity on local sparse word and spending-concept vectors, with a 0.21 cutoff and up to five examples based on match count. Only the first 512 note characters participate. This vocabulary is limited and does not provide general multilingual or learned semantic search.

The local fallback keeps up to 4,096 vectors by owner, record ID and content hash. The persistent option below survives server restarts. No balances or totals are cached. Overlapping same-owner tool reads share a promise. Tool plans expire after one minute and ranking positions after two minutes. Owner, provider, day, request and candidate evidence determine reuse. Changes to relevant amounts, preferences or budgets are observed on the next fresh read. Concurrent identical provider requests share one stream until the last subscriber cancels. Coalescing, caches and cooldowns are per process. The daily reservation limit is shared through Supabase.

Simple questions, comparisons, missing details and off-topic messages bypass the provider. Complex financial questions can use either a tool planner or an evidence ranking call. At most four tools run. The interface labels direct answers “Money records”, planned lookups “AI-assisted lookup” and ranked facts “AI-selected evidence from Money”. The ranking model selects verified facts and options by ID. It cannot write free-form financial claims. Raw notes and full transaction history stay out of the prompt. The server stops the turn after 24 seconds, with a 15-second provider deadline and one retry for selected transient responses. Exhausted credits trigger a 60-second cooldown without retry. Ranking failures preserve the Money answer. A failed planner without a reliable query asks for a direct lookup.

## Persistent retrieval rollout

Supabase offered pgvector 0.8.2 but had no installed version at inspection. The migration is staged only. No new runtime dependency is required.

1. Test with `node --env-file=.env scripts/test-expense-vector.mjs` from planner against a staging database with the Supabase roles and extension schema. The script creates separate synthetic tables in a transaction and always rolls back. It needs DDL permissions.
2. Apply `supabase/migrations/012_expense_retrieval.sql` once through the migration runner in one transaction after 011. It expects vector in the extensions schema and the expense_search schema to be unused. Schedule the initial active-row backfill during a low-write period. Trigger creation can hold a write lock through the backfill.
3. Leave expense_search outside the API's exposed schemas. Set `EXPENSE_RETRIEVAL=pgvector` on the server and restart. Check signed-in searches, edits and deletes. Watch for `expense_retrieval` events with outcome `local_fallback`. Unset the flag to revert reads to local retrieval. The database trigger remains active.

The private table stores word sets and ten spending-concept dimensions, using no paid embeddings. Changes to descriptions and the indexed note prefix update vectors transactionally. Soft deletes remove documents, restores recreate them and hard deletes cascade. Amounts, categories, dates and preferences are read live. The invoker RPC validates the owner via auth.uid() and scopes by date, category and deletion state. It computes a hybrid cosine score with the vector inner product and word intersection. Exact item candidates remain available regardless of the threshold. Aggregate analysis needs every filtered row. The server applies preferences and returns up to five examples. A global approximate nearest-neighbor index would add overhead for small filtered periods. Revisit this decision with representative large accounts and measured query plans. Version the SQL and TypeScript vocabularies together and rebuild documents if the dimensions change.

## Server configuration

Keep the existing Supabase URL, anon key, service role key and OpenAI key configuration. Never prefix secret keys with NEXT_PUBLIC. Optional settings follow.

| Variable | Default or meaning |
| --- | --- |
| EXPENSE_RETRIEVAL | local by default, pgvector after migration |
| EXPENSE_SIMILARITY | 0.21, accepted range 0.01 through 1 |
| EXPENSE_CHAT_PROVIDER | openai by default, compatible or off |
| EXPENSE_CHAT_ENDPOINT | Trusted full HTTPS chat completions URL for compatible mode, without query or redirects |
| EXPENSE_CHAT_API_KEY | Dedicated compatible provider key. The OpenAI key is never forwarded to a custom URL. |
| EXPENSE_ROUTER_MODEL | gpt-4.1-mini |
| EXPENSE_REASONING_MODEL | OPENAI_MODEL or the existing default gpt-6-luna |
| EXPENSE_AI_DAILY_CAP | 30 reserved attempts per owner per UTC day, shared with other expense features |
| EXPENSE_INPUT_TOKENS | 3200, enforced conservatively via serialized UTF-8 byte length plus framing allowance |
| EXPENSE_OUTPUT_TOKENS | 128 for evidence ranking and 300 for planning, with a maximum of 800 |
| EXPENSE_ROUTER_INPUT_USD and EXPENSE_ROUTER_OUTPUT_USD | Router prices per million tokens |
| EXPENSE_REASONING_INPUT_USD and EXPENSE_REASONING_OUTPUT_USD | Ranking prices per million tokens |

Inspect server events `expense_chat` for stage, outcome, tool count, deduplicated candidate count and total latency. Inspect `expense_model` for provider status, attempt, parsing failures, token usage, latency and estimated USD. Missing usage or unset prices yield null cost. Estimates use supplied rates and do not include discounts. The existing ai_usage_log stores attempt and token accounting. Never log requests, records, model output, authorization headers or raw provider errors.

Compatible mode requires explicit router and reasoning models. The endpoint must support bearer authentication, tools, max_tokens and SSE with usage. Verify its data processing terms before enabling it. Provider selection applies only to expense chat. Other Money features retain their existing provider configuration.

## Pre-deployment measurements

The final production build passed with 41 tests and targeted lint checks. Run `node scripts/benchmark-expense-chat.mjs` after building with NODE_ENV set to production. The benchmark uses loopback HTTP, stubbed auth and database responses, local retrieval and chat provider mode off. The independent test suite verifies that deterministic routes bypass the provider even when a model is available.

| Measurement | Observed result |
| --- | --- |
| First HTTP turn after the server was ready | 167.1 ms |
| 60 warm HTTP turns, six question types | Median 4.5 ms, p95 10.8 ms |
| 61 deterministic turns combined | 0 input tokens, 0 output tokens, USD 0 provider cost |
| Remote pgvector RPC in isolated synthetic tables using direct SQL | First query 151 ms, ten warm queries 149–151 ms including network |
| Live synthetic reasoning request | HTTP 429 credit_balance_exhausted in 1,457 ms. No usage or cost returned. |

The database run verified the initial backfill, incremental changes, owner isolation, scoped retrieval, thresholds and delete/restore behavior before rollback. These timings exclude a real production user's data volume. The HTTP benchmark and SQL test are separate and cannot establish deployed end-to-end latency. The provider probe used synthetic data only. Funded reasoning, provider cost and a signed-in production run still require verification.

## Identical-query comparison

Baseline counts use o200k_base on the original serialized messages and tools at commit a0f1006 with 2026-12-14 as the India date. They estimate first-call input size only, excluding provider framing and any second call. There were no billed usage counts returned by the rejected probe.

| Question | Old estimated planner input | New provider input and output |
| --- | ---: | ---: |
| How much have I spent this month? | 421 | 0 |
| How are my budgets looking? | 419 | 0 |
| What were my top items this week? | 421 | 0 |
| How close am I to my savings goals? | 422 | 0 |

Run `npm run test:expense-insights` in planner to verify the four shortcuts make zero provider calls and to exercise user isolation, edits, missing data, cancellation, incomplete reads, cache reuse and simulated provider failures. Run `npm run build` for production type checking and compilation. Local HTTP smoke tests used a synthetic auth and database endpoint. A successful funded provider completion and a signed-in production session remain unverified.
