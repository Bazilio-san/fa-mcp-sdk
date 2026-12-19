# Test Registry

The SDK has no Jest setup. Automated suites run on **Node's built-in flow** (`assert` + direct
execution) from `tests/*.test.mjs`; a few MCP transport checks stay **manual integration scripts**
run against a live server.

Every suite runs against the compiled output, so build first:

```bash
npm run build
node tests/<name>.test.mjs                       # one suite
for f in tests/*.test.mjs; do node "$f"; done    # everything
```

## Protocol eras under test

The server serves two protocol eras on the same endpoint, and the suites are split accordingly:

- **modern** — MCP revision `2026-07-28`: stateless, no `initialize`, no sessions, a per-request
  `_meta` envelope plus the `MCP-Protocol-Version` / `Mcp-Method` / `Mcp-Name` headers;
- **legacy** — `2025-11-25` and earlier: the `initialize` handshake with `Mcp-Session-Id` sessions.

`tests/dual-era.test.mjs` drives BOTH at once, with the official reference client of each
generation, and asserts they do not interfere.

## Automated suites — modern era (MCP 2026-07-28)

| File | Covers |
| ---- | ------ |
| `tests/modern-discover.test.mjs` | `server/discover` (supported versions, capabilities, `serverInfo`, cache hints), catalog and tool call with `resultType`, schema violation as `isError`, legacy regression on the same server |
| `tests/modern-headers.test.mjs` | Request-header contract: `Mcp-Name`/`Mcp-Method` against the body (`-32020`), unsupported version (`-32022`), the Base64 sentinel encoding |
| `tests/modern-meta.test.mjs` | `_meta` envelope validation (`-32602` when absent or incomplete), unknown method → `-32601` + HTTP 404, notification → HTTP 202 |
| `tests/modern-cache-hints.test.mjs` | `ttlMs` / `cacheScope` from `mcp.cacheHints` on every cacheable result, deterministic `tools/list` order, prompts and resources through the shared catalog core, `-32602` for an unknown resource |
| `tests/modern-subscriptions.test.mjs` | `subscriptions/listen`: acknowledgment first, `subscriptionId` correlation, delivery of the opted-in types only |
| `tests/modern-mrtr.test.mjs` | Multi round-trip requests: `input_required` → retry → completion, tampered `requestState` rejected, missing client capability degraded to `isError` |
| `tests/modern-tasks.test.mjs` | Tasks extension: advertisement, `CreateTaskResult`, polling, mid-flight input via `tasks/update`, cancellation, synchronous fallback without the extension |
| `tests/modern-observability.test.mjs` | `notifications/progress` gated by `progressToken`; `notifications/message` filtered by the request's own `logLevel` (absent ⇒ silence) |
| `tests/modern-stdio.test.mjs` | Dual-era stdio: a modern opening selects the v2 path, an `initialize` opening keeps the legacy one |
| `tests/template-examples.test.mjs` | The template's `example_confirm` (MRTR) and the `x-mcp-header` mirroring on `example_search` |

## Automated suites — transport contract and cross-era

| File | Covers |
| ---- | ------ |
| `tests/dual-era.test.mjs` | Both official reference clients against one endpoint, interleaved; session round-trip, stale session → HTTP 404, notification → 202, `GET`/`DELETE /mcp` |
| `tests/capabilities.test.mjs` | Conditional capability advertisement (in-memory transport) |
| `tests/sse-resumability.test.mjs` | Legacy SSE stream resumability (`Last-Event-ID`) |

## Automated suites — server behaviour

| File | Covers |
| ---- | ------ |
| `tests/error-codes.test.mjs` | Typed error classes `-32006` / `-32007` and the DB error mapping |
| `tests/scope-error.test.mjs` | Insufficient scope → `-32000` with `data.reason` (`-32004` is Timeout only) |
| `tests/error-sanitize.test.mjs` | Outward error sanitisation (no stack traces, no internal paths) |
| `tests/request-id.test.mjs` | `X-Request-Id` middleware and the W3C trace context from headers and from `_meta` |
| `tests/metrics.test.mjs` | Prometheus endpoint on and off |
| `tests/db-status.test.mjs` | Database status of `/health` and `/ready` through a switchable proxy: idle pool, refused and silent database, recovery; needs local PostgreSQL, skipped otherwise |
| `tests/deprecation.test.mjs` | `[DEPRECATED]` decoration and call-time warnings |
| `tests/completions.test.mjs` | `completion/complete` capability and result cap |
| `tests/binary-resource.test.mjs` | Binary resource `blob` encoding |
| `tests/prompt-resource-metadata.test.mjs` | Prompt and resource metadata fields |
| `tests/mask-sensitive.test.mjs` | `maskSensitive` helper |
| `tests/tasks-lifecycle.test.mjs`, `tasks-cancel`, `tasks-progress`, `tasks-capability` | Legacy-era task lifecycle |

## Automated suites — auth

| File | Covers |
| ---- | ------ |
| `tests/jwt.test.mjs` | Signed JWT generate/verify, expiry, tamper, audience, revocation, legacy tokens (`npm run test:jwt`) |
| `tests/jwt-v2.test.mjs` | jose-based verification paths |
| `tests/ip-check.test.mjs` | `parseIpList`, CIDR `isIpAllowed`, IP-restricted JWT (`npm run test:ip-check`) |
| `tests/oauth-endpoints.test.mjs` | OAuth discovery endpoints and `WWW-Authenticate` |
| `tests/agent-tester-auth-modes.test.mjs`, `agent-tester-ttl-refresh.test.mjs` | Agent Tester session auth |

## Helpers

| File | Purpose |
| ---- | ------- |
| `tests/helpers/spawn-server.mjs` | Boots the template server in a subprocess with a config override |
| `tests/helpers/modern-rpc.mjs` | Raw modern JSON-RPC calls (envelope + required headers) for wire-level assertions |

## Manual integration scripts

Run against a server that is already up (`npm run build && npm start`; port from
`config/default.yaml` → `webServer.port`, default 9876):

| File | Era | Covers |
| ---- | --- | ------ |
| `src/tests/mcp/test-http-modern.js` | modern | `server/discover` plus prompts, resources and tools through `McpModernHttpClient` (the official reference client) |
| `src/tests/mcp/test-http.js` | legacy | Handshake, prompts, resources, tools, auth headers via `McpHttpClient` |
| `src/tests/mcp/test-sse.js` | legacy | Deprecated HTTP+SSE transport (`GET /sse` + `POST /messages`) |
| `src/tests/mcp/test-stdio.js` | legacy | STDIO with a minimal in-file NDJSON client (spawns the server itself) |
| `src/tests/mcp/test-cases.js` | — | Shared prompt/resource/tool assertions used by the scripts above |
| `src/tests/mcp/sse/test-sse-npm-package.js` | legacy | Using `fa-mcp-sdk` as an npm package over SSE |
| `src/tests/utils.ts` | — | Shared test utilities |

## Independent conformance and hardening checks

Build first with `npm run build`, then run each file sequentially on Windows, stopping on a nonzero exit code:

```powershell
$files = @('modern-conformance', 'http-hardening', 'resource-serialization', 'package-hardening')
foreach ($name in $files) {
  node --test "tests/$name.test.mjs"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
```

`modern-conformance` checks flat modern task results, every task state and the nested final result with pinned
official schemas; it also tests malformed requests over HTTP and STDIO, multiple question rounds, duplicate
keys, complete-answer requirements, concurrent updates, capabilities and preservation of ordinary tool arguments.
`resource-serialization` checks legacy HTTP/STDIO strings, JSON objects and arrays, registration headers,
binary content and serialization errors. `http-hardening` checks exact origin matching, preflight, the explicit
disabled guard, authorization forms, custom-validator precedence, foreign tasks, disabled tasks and diagnostic
masking/disclosure. `package-hardening` packs synthetic personal settings, checks the actual archive and runs
the generator and TypeScript check using only the archive's SDK and templates. Its review artifacts remain
under `_tmp/package-hardening-*`; dependencies are resolved locally without downloading or changing them.

The worker helper clears inherited service configuration, uses temporary configuration and working directories,
copies only shared defaults, disables external service startup, allocates local ports and terminates its own
processes. Tests do not import personal configuration. Official schemas and original licenses are stored in
`tests/fixtures/mcp-2026-07-28/README.md`; validation needs no network. These targeted checks do not establish
complete protocol conformance. The legacy task suites verify that their nested `task`, `ttl` and `pollInterval`
formats remain unchanged. The supported runtime is Node.js 22.12 or later.

### Authorization compatibility matrix

| Input | Expected behavior |
| --- | --- |
| Basic / Bearer with mixed case and spaces or tabs | Supported |
| Bare token | Preserved for the bundled token generator and existing clients |
| Unknown multi-part scheme or extra credential parts | Rejected |
| Permanent token / JWT | Permanent-token lookup precedes JWT verification |
| Custom validator | Runs first, including on a nonstandard Authorization value |
| Authorization diagnostics by default | Entire value becomes `[masked]`, without token fragments |
| `MCP_DEBUG_SHOW_AUTHORIZATION=1` plus `DEBUG=token:auth` | Actual credentials are deliberately logged |
| Missing flag, `0`, `false`, arbitrary values | No disclosure |

The full-output flag alone does not turn diagnostics on. Use synthetic secrets for all diagnostic checks.
