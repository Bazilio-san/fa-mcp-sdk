# Changelog

All notable changes to `fa-mcp-sdk` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.12.158] - 2026-12-19

### Fixed

- `/ready` no longer answers 503 and `/health` no longer reports `dbConnectionStatus: disconnected` for a healthy
  database once the pool has closed its idle connections. `getMainDBConnectionStatus()` now runs `SELECT 1` with a
  5-second limit and returns `'connected'`, `'error'` or `'db_not_used'`; the `'disconnected'` value is gone. The
  return type is exported as `TMainDBConnectionStatus`. New projects depend on `fa-mcp-sdk` version `^0.12.158`.

## [0.12.156] - 2026-12-17

### Changed

- Updated the Git author information in the repository history. New projects now depend on `fa-mcp-sdk` version
  `^0.12.156`. Runtime behavior is unchanged.

## [0.12.155] - 2026-12-17

### Added

- Set `mcp.tools.compactJson` to `true` to reduce the size of generated JSON text in tool results, errors and
  compatibility copies of structured results. The default preserves indentation and explicit text stays unchanged.

## [0.12.153] - 2026-12-04

### Removed

- `scripts/fcp.js` and the `edit-claude-files` skill; files under `.claude/` are edited with the ordinary tools.

### Changed

- `scripts/claude-2-agents-symlink.js` moves, removes and links skill folders itself instead of calling `fcp.js`.

## [0.12.152] - 2026-12-04

### Added

- Add `secrets:zip` and `secrets:unzip` scripts that move ignored local settings between workstations.
- Add ordered SSH routes (`server.connections`), `server.hostKeyAlias` and `git.useRemoteDeployKey` to deployments.
- Add `--refresh` to `deploy/srv.js install` to point an installed systemd unit at the current Node.js binary.
- Ship `config/CONFIG-RULE.md` with generated projects; their `AGENTS.md` already refers to it.

### Changed

- Provide deployment entry points as ES modules: `remote.js`, `srv.js`, `update-state.js`, `install-target-sdk.js`.
- Call `scripts/runtime/run-progress.js` during deployment only when the project provides it.
- Install an SDK upgrade with npm when the project has `package-lock.json`, and with Yarn otherwise.
- Select `npm ci` and `npm run cb` in `update.js` when the updated checkout contains `package-lock.json`.
- Pin Node.js 24.20.0 in the generated `.envrc`; `deploy` and `update.js` take the server's Node.js from it.
- Translate generated-project agent guidance and deployment messages into English.
- Update `af-db-ts` to 3.0.35.

### Fixed

- Stop requiring the missing `scripts/runtime/run-progress.cjs` during Docker and systemd deployments.
- Keep `FA-MCP-SDK-DOC/03-configuration.md` free of generator placeholders after `npm run update-sdk-docs`.
- Fail transport tests (`test:mcp`, `test:mcp-http`, `test:mcp-sse`) when a case fails or STDIO never initializes.
- Accept titles longer than 58 characters in the auto-update log.
- Retry temporary Git connection failures in `update.js` and report repository checks apart from deployments.
- Migrate an existing cron entry from `update.cjs` to `update.js` on the next update.

## [0.12.139] - 2026-11-07

### Changed

- Provide the deployment skill as `deploy` and update its paths throughout generated projects.
- Allow Claude Code to read local and private files in generated projects while denying the `Edit` tool for them.

## [Unreleased]

## [0.12.138] - 2026-11-07

### Breaking

- Require Node.js 22.12 or later for the SDK, generated projects, and their development tools.

### Added

- Export `TesterHeaderRequirement` from the package root for generated projects and custom integrations.
- Add a dedicated guide for issuing JWTs through the HTTP endpoint and verifying the resulting credential.

### Changed

- Make host systemd the default remote deployment mode; select Docker explicitly with `deployment.mode: docker`.
- Update MCP, OpenAI, JWT, YAML, PostgreSQL vector, web, and development dependencies to stable releases.

### Fixed

- Make remote uninstall remove the project checkout safely while preserving its separate deployment state.

## [0.12.132] - 2026-11-06

### Added

- Add optional `IUsedHttpHeader.isSecret` metadata and export `maskSecretHeaders` for project-declared headers.

### Security

- Keep Agent Tester secret header values out of `localStorage`, render them as password fields, clear them with the
  page connection, and mask them in diagnostics and service responses while forwarding them to the current MCP.

## [0.12.110] - 2026-11-06

### Added

- Parse `x-on-behalf-of-user` consistently for every HTTP MCP path and expose `onBehalfOf.raw`, `username`,
  optional `domain`, and canonical `normalized` values to tool, prompt, resource, and dynamic catalog handlers.

### Changed

- Accept signed JWTs without a non-empty `sub`; such tokens keep `payload.user` as an empty string while signature,
  expiration, issuer, audience, identifier revocation, optional IP restrictions, and expected-user checks remain active.

## [0.12.109] - 2026-11-06

### Fixed

- Normalize npm command paths and repository metadata so npm 11 preserves the `fa-mcp` and `fa-mcp-sdk`
  executable commands in the published package.

## [0.12.108] - 2026-11-06

### Added

- Accept one or several trusted values in `webServer.auth.jwtToken.expectedIssuer`, and add the explicit
  `allowAnyIssuer` compatibility mode for deployments that deliberately skip only JWT issuer validation.

### Changed

- Require Node.js 20 or later, matching the MCP v2 runtime dependencies and generated projects.
- Correct modern Tasks extension results to flat metadata with `ttlMs` and `pollIntervalMs`, and empty
  update/cancel acknowledgements. Clients relying on the previously incorrect `result.task` or `ttl` shape
  for revision `2026-07-28` must migrate. Legacy task formats remain unchanged.

### Fixed

- Validate task messages, versions, capabilities and routing headers before accessing or changing tasks.
- Validate complete answer sets, prevent question-key reuse and duplicate execution, preserve safe protocol
  errors and disable unsupported progress/log notifications during background task execution.
- Preserve business arguments named `inputResponses` and `requestState` in the modern test client.
- Serialize object and array resource text as JSON across both protocol generations.
- Keep the generated JWT key placeholder quoted so default project settings remain valid YAML.

### Security

- Exclude personal local configuration from npm archives while preserving the generator template.
- Mask Authorization diagnostics by default; retain deliberate full output through
  `MCP_DEBUG_SHOW_AUTHORIZATION=1` while the corresponding diagnostics are enabled.
- Reject unknown multi-part authentication schemes and extra credential parts, retaining explicit bare-token
  compatibility and custom-validator precedence. Compare allowed origins exactly instead of using a regex.

## [0.12.107] - 2026-11-04

### Added

- Add the `deploy-new-project` skill to generate, build, start, and verify a project from a configuration file.

## [0.12.106] - 2026-11-04

### Changed

- Document direct HTTP access to a generated server inside a trusted network without a reverse proxy.

## [0.12.105] - 2026-11-04

### Added

- Add offline conformance tests against the official MCP `2026-07-28` schemas, including multi-round input and tasks.
- Add named deployment profiles with per-installation settings, rules, and remote lifecycle commands.

### Changed

- Move canonical skills to `.agents/skills`; generate `.claude/skills` and `.qwen/skills` links to that directory.
- Consolidate deployment settings in `configs/<alias>/config.yaml` and keep the tracked branch in `project.branch`.
- Preserve project-local skills and private deployment profiles when updating the SDK.

### Fixed

- Require Node.js 20 and correct modern Tasks results for MCP `2026-07-28`, including update and cancellation shapes.
- Preserve business arguments named `inputResponses` and `requestState` in the modern test client.
- Serialize object and array resources as JSON, and keep the generated JWT key placeholder valid YAML.

### Security

- Exclude private local settings from npm archives and mask Authorization diagnostics by default.
- Reject malformed authentication schemes, compare allowed origins exactly, and preserve custom-validator priority.

## [0.12.97] - 2026-11-04

### Added

- Add `modelConfig.reasoningEffort` to control model reasoning effort.
- Export `TLoggingLevel` from the `fa-mcp-sdk` package root.

### Changed

- Use Responses API by default in Agent Tester; select `modelConfig.api: 'chat-completions'` for compatibility.
- Preserve Responses API output items, including tool calls and encrypted reasoning, across conversation turns.
- Set `config.agentTester.openAi.defaultModel` and `config.headlessTester.defaultModel` to `gpt-6.1-terra`.
- Send `temperature` to the model only when explicitly provided in `modelConfig`.
- Update the corporate implementation standard for MCP protocol revision `2026-07-28`.

### Fixed

- Preserve recent messages when compressing conversation history, without summarizing them twice.
- Reset conversation history when the model, provider address, access key or `modelConfig.api` changes.
- Report incomplete model responses and refusals as errors instead of treating them as successful answers.
- Move `@modelcontextprotocol/client` to runtime dependencies so modern MCP clients work in generated projects.
- Import `IPoolClientPg` from the public `af-db-ts` entry point to fix PostgreSQL type resolution.
- Generate a preformatted tool dispatcher so new projects pass `oxfmt --check`.

### Security

- Disable Responses API response storage with `store: false`.

## [0.12.83] - 2026-08-06

### Added

- **MCP protocol revision `2026-07-28`, served alongside the previous revisions on the same endpoint.**
  The server is dual-era: a request that carries the per-request `_meta` envelope (or the `server/discover`
  probe) is served statelessly by the official `@modelcontextprotocol/server@2` package, while a client that
  opens with `initialize` keeps the unchanged session-based path on `@modelcontextprotocol/sdk@1.29`. The same
  rule applies to stdio, where the era is decided from the connection's opening message and pinned for the
  process lifetime. Existing clients need no changes.
- **`server/discover`** — supported protocol versions, capabilities, `serverInfo` and cache hints in one call;
  a public method, like the other catalog listings.
- **Request-metadata contract of the modern era.** The `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name`
  headers are validated against the request body (`-32020` on disagreement), `_meta` envelope validation
  answers `-32602`, an unsupported version answers `-32022` with the supported list, and every result carries
  `resultType` and `_meta["io.modelcontextprotocol/serverInfo"]`.
- **Cache hints on catalog results** (`ttlMs` / `cacheScope`), configured by the new `mcp.cacheHints` section.
  `tools/list` is additionally returned in deterministic order in both eras, which improves client-side and
  LLM prompt caching.
- **`subscriptions/listen`** — the single long-lived notification stream of the modern era, with acknowledgment
  and `subscriptionId` correlation. New exported publisher `mcpNotify` (`toolsChanged`, `promptsChanged`,
  `resourcesChanged`, `resourceUpdated`); the existing `notifyResourceUpdated` also reaches modern subscribers.
- **Multi Round-Trip Requests (MRTR).** A tool handler returns `formatInputRequired({ inputRequests, state })`
  to pause a call and ask the user for confirmation or missing data; the client retries with the answers and
  the opaque `requestState` blob, and the handler resumes with `inputResponses` / `requestStatePayload`. The
  blob is HMAC-protected, bound to the method and the authenticated principal, and expires — configured by the
  new `mcp.mrtr` section. Multi-instance deployments must share `mcp.mrtr.stateSecret`.
- **Tasks as the official extension `io.modelcontextprotocol/tasks`** in the modern era: advertised in
  `server/discover`, methods `tasks/get` / `tasks/update` / `tasks/cancel`, mid-flight input through the MRTR
  cycle, and a task returned only to a client that declared the extension.
- **Per-request logging and progress.** Tool handlers get `log(level, data, logger?)` in
  `IToolHandlerParams`; in the modern era the threshold comes from the request's own
  `_meta.io.modelcontextprotocol/logLevel` (a request without it receives no log notifications at all), and
  progress flows on that request's own response stream. The W3C trace context is now also read from `_meta`.
- **`x-mcp-header` annotation** on tool input-schema properties, mirroring an argument into an
  `Mcp-Param-{Name}` HTTP header so gateways can route without parsing the body.
- **`McpModernHttpClient`** — a test client for the modern era built on the official
  `@modelcontextprotocol/client@2` (`discover()`, `listen()`, `callToolWithInput()` for the MRTR loop).
  `BaseMcpClient` gained `discover()` and a modern mode; `McpStdioClient` accepts `{ modern: true }`.
- **Template examples**: `example_confirm` (a destructive tool that confirms through MRTR) and an
  `x-mcp-header` annotated parameter on `example_search`.

### Changed

- **Corporate implementation standard rewritten as version 2.0** — an addendum over the MCP specification
  rather than a restatement of it: protocol requirements are normative by reference, the document carries only
  the corporate additions, and legacy-era rules live in a dedicated compatibility annex.
- **A schema violation in `tools/call` reaches the model as `result.isError = true`** with field-level
  diagnostics in the modern era, instead of a `-32602` protocol error. Structural defects of the request
  itself (unparseable body, missing `_meta`, unknown tool name) remain protocol errors, and the legacy path
  keeps its previous behaviour.
- **A tool's `outputSchema` is advertised to modern clients only when the deployment actually returns
  structured results** (`mcp.tools.answerAs: 'structuredContent'`) and the tool is not task-capable. Declaring
  the schema obliges the server to return conforming `structuredContent`, which the default `text` mode does
  not produce.
- **"Resource not found" is `-32602` in the modern era** (`-32002` is emitted only toward legacy clients).
- **The legacy `/sse` transport now runs the full request pipeline** — pagination, argument validation,
  deprecation decoration, metrics, scope checks and limits — instead of a reduced duplicate handler set.

### Fixed

- **Insufficient scope on `tools/call` answered `-32004`**, the code reserved for Timeout. It is now `-32000`
  with `data.reason: "insufficient_scope"`.
- **A request carrying an unknown or expired `Mcp-Session-Id` was served statelessly with HTTP 200**, hiding
  from the client that its session-scoped state (subscriptions, log level) was gone. It now answers HTTP 404
  telling the client to re-initialize.

## [0.12.52] - 2026-07-26

### Added

- **Live progress and cancellation in the Agent Tester Tool Tester.** New SSE endpoint
  `POST /agent-tester/api/mcp/call-tool-stream` streams progress events and a terminal result, `POST
  /agent-tester/api/mcp/cancel` aborts an in-flight call by client-supplied `callId`, and
  `TesterMcpClientService.callToolWithConfig` accepts optional `onProgress` and `signal` (forwarded to the MCP SDK
  with `resetTimeoutOnProgress`).
- **Arguments dialog for "Launch widget" in the Inspector tab.** The dialog (`at-widget-args-modal`) offers a JSON
  editor, a schema-driven skeleton generator, a `Validate` button and a collapsible schema view; arguments are shared
  with the Tool Tester through the same `localStorage` key.
- **`deploy` skill for generated projects.** Deploys, stops, restarts, updates and diagnoses the
  MCP server on a remote host as a self-contained systemd Docker container behind Caddy or nginx, with a once-a-minute
  in-container git auto-update; everything runs through `scripts/remote.cjs <subcommand>`.
- **Tool-owned UI resources in the template.** `ITemplateTool` accepts an optional `uiResources` array; `tools.ts`
  aggregates them into `templateUiResources`, which `start.ts` merges into `customResources`.
- Ready-made reverse-proxy configurations for generated projects: `deploy/CADDY/Caddyfile` and
  `deploy/NGINX/snippets/mcp-proxy.conf`, plus an expanded `sites-enabled/mcp-template.com.conf`.
- `update.cjs` now reports deploy outcomes over Telegram and SMTP (via `nodemailer`) and writes a one-line
  machine-readable verdict to `deploy__<project>__status.log` for external monitors.

### Changed

- **TypeScript 7 is now required.** The SDK and generated projects move to `typescript@^7.0.2`, and `baseUrl` plus
  `ignoreDeprecations` are dropped from both `tsconfig.json` files — TypeScript 7 removed `baseUrl` and rejects it
  with error `TS5102`. Projects that still list `baseUrl` must remove it (or add `paths` if they relied on it).
- `update.cjs` parses `deploy/config.yml` with the real `yaml` package instead of the previous line-by-line reader;
  notification settings live in nested `telegram: { botToken, chatId }` and `smtp: { from, host, port, user, pass }`
  blocks, while `branch` and `email` keep their flat form.
- Generated projects gain `nodemailer` and `yaml` as dependencies; toolchain bumped to `oxfmt@^0.60.0`,
  `oxlint@^1.75.0` and `@types/node@^26.1.1`.
- Documentation and the MCP Apps skills now recommend the referenced `_meta.ui.resourceUri` widget pattern over
  embedding the UI resource in the tool result; the note sits in `10-mcp-apps.md` §2 so it survives regeneration of
  the digest.
- Template `show_widget` switched to the referenced-widget pattern and returns `structuredContent`, while
  `example_tool` stays on the embedded pattern so the template demonstrates both.
- Template `example_long_task` accepts up to 100 steps with a refined timing simulation, and tool descriptions carry
  detailed usage examples.

### Removed

- `cli-template/deploy/docker/` (Dockerfile, Dockerfile.local, docker-compose.yml, `.env.example`,
  `config/local.docker.yaml`, README) — superseded by the `deploy` skill.
- Bundled subagent definitions under `cli-template/.claude/agents/` (architect, auditor, planner, scanner, worker,
  refactor, prd-writer, javascript-pro, typescript-pro, fa-mcp-sdk) — generated projects no longer ship them.

## [0.12.34] - 2026-07-24

### Added

- **Template demonstrates MCP Apps widgets.** `example_tool` now returns an interactive UI widget when the
  connected host supports MCP Apps (Agent Tester with the "Apps" toggle on); with Apps off it returns the
  plain text/JSON result, unchanged for non-UI clients. A new `show_widget` tool renders a demo widget in
  Apps mode and otherwise returns the exact instruction `To demonstrate the widget, enable Apps mode`, which
  its tool prompt tells the model to relay verbatim.

### Changed

- **Template tools reorganized: one tool = one file.** Each tool lives in `src/tools/<tool-name>.ts` (the
  tool's `name` with `_` replaced by `-`), holding its definition and handler together and exporting a
  self-contained `ITemplateTool` (`{ definition, handler }`, interface in `src/tools/tool.ts`). The thin
  `tools.ts` (registry) derives the `Tool[]` array and `handle-tool-call.ts` (dispatcher) routes each call by
  name; a helper shared by several tools (e.g. `widget-document.ts`) lives under a non-tool name. The
  convention is documented in `cli-template/AGENTS.md`, `FA-MCP-SDK-DOC/00-FA-MCP-SDK-index.md`,
  `FA-MCP-SDK-DOC/02-1-tools-and-api.md`, and the `create-mcp-wizard` skill.

## [0.12.33] - 2026-07-24

### Added

- **Agent Tester widgets can be detached into floating windows.** A widget frame now has a Windows-style
  title bar — `tool: <name>` label plus minimize (a bar), maximize (a square) and dock/undock (pin) controls.
  Undocking turns the frame into a floating window with a drop shadow that can be moved by its title bar and
  resized from any edge or corner; a placeholder is left in the conversation to re-dock it, and several
  widgets can float at once.

### Changed

- **Agent Tester renders HTML-formatted assistant answers with readable typography.** Headings, lists,
  paragraphs, blockquotes, inline/block code and tables in a bot bubble get compact, consistent spacing and
  theme-aware colours (light and dark) instead of the browser's default document styling.

## [0.12.29] - 2026-07-24

### Changed

- **`structuredContent` is no longer copied into `content` for MCP Apps UI clients** (it is UI-only data that
  must not enter the model context), so a tool may return it alone with an empty `content`; the mandatory-
  duplication requirement was dropped from the implementation standard (§ 9.5, § 12.2).

## [0.12.26] - 2026-07-24

### Added

- **`agentTester.openAi.defaultModel` and `agentTester.openAi.models` config keys.** The first seeds the
  Agent Tester chat UI's default model (stored in browser `localStorage` on first open); the second fills
  the model dropdown. Both are delivered to the UI via `GET /agent-tester/api/config` and are not secrets,
  so they are sent regardless of `agentTester.openAi.exposeToClient`.
- **`headlessTester.defaultModel` config key.** Sets the default LLM model for headless test runs
  (`POST /agent-tester/api/chat/test`) when the request omits `modelConfig.model`; overridable per request.

### Changed

- **Agent Tester default model and preset model list now come from server config instead of hardcoded
  client values.** The `LLM_PRESET_MODELS` array and the hardcoded default model in the Agent Tester UI
  script were removed; the UI seeds both from `GET /agent-tester/api/config`, and the headless service
  reads `headlessTester.defaultModel` from `appConfig`.

## [0.12.23] - 2026-07-24

### Added

- **`webServer.cors.enabled` config flag** (default `true`). When left at `true` the CORS origin guard
  stays on and the `webServer.originHosts` allow-list is enforced (unlisted `Origin` → HTTP 403). Set it
  to `false` to disable the guard: the server then sends `Access-Control-Allow-Origin: *` on every
  response and answers preflight requests, so public endpoints work when fetched cross-origin from
  sandboxed iframes (MCP Apps widgets) whose `Origin` is `null` or a dynamic host subdomain.

### Changed

- **Empty-`originHosts` production check now applies only while the CORS guard is enabled.** With
  `webServer.cors.enabled: false` the empty allow-list no longer aborts `initMcpServer()`; instead the
  server logs a startup warning that all origins are allowed and must be protected by network policy.

## [0.12.16] - 2026-06-19

### Added

- **Tool-prompt selection in the home-page catalog viewer.** The prompts modal now shows the
  `tool_prompt` row only when at least one tool has a non-empty prompt (the server probes every
  tool honestly). The row offers a `details / [select]` control: picking a tool from the dropdown
  fetches and displays that tool's prompt. The template wires example prompts for `example_tool`
  and `example_search` via the new `src/template/prompts/tool-prompts.ts`.

## [0.12.13] - 2026-06-19

### Added

- **`tool_prompt` built-in prompt.** Returns a prompt scoped to one MCP tool. Has a required `tool`
  argument; content comes from the new optional `McpServerData.toolPrompt` function (gets the tool
  name in `args.tool`). Without it, a stub returns an empty string. `agent_prompt` is unchanged.

## [0.12.12] - 2026-06-19

### Fixed

- **Stateless "view content" in the home-page catalog.** `resources/read` and `prompts/get` are now
  sessionless too, so clicking a resource/prompt no longer fails with `-32600`. The viewer parses
  both JSON and SSE responses.

## [0.12.11] - 2026-06-15

### Fixed

- **Streamable HTTP catalog discovery without a session.** Allow
  `tools/list`, `resources/list`, and `prompts/list` requests without `MCP-Session-Id` by routing
  them through a one-shot stateless Streamable HTTP transport. Stateful requests, including
  `tools/call`, still require `initialize` and a valid session; requests carrying an unknown
  `MCP-Session-Id` continue to be rejected as invalid sessions.

## [0.12.1] - 2026-06-08

Precise diagnostics for `tools/call` input-schema violations, plus a config switch to disable input
validation entirely.

### Added

- **Per-field validation diagnostics.** A
  `-32602 Invalid params` error now carries a precise English diagnostic instead of the bare
  `"Invalid params"`. `error.message` reads `Invalid params: <field>: <reason>; …` and `error.data`
  gains `errorCount` plus an `errors[]` array (up to 8 items) of `{ field, reason, message }`. The
  `reason` is a stable ajv keyword (`type`, `required`, `enum`, `pattern`, …). Diagnostics name the
  field and the violated constraint, and report the actual JS type for type mismatches, but never echo
  the offending value (§13.3). The same enrichment applies to `outputSchema` violations (`-32603`).
  Ajv now runs with `allErrors: true` and `verbose: true`.
- **`mcp.tools.validateInput`** config flag (default `true`; env `MCP_TOOLS_VALIDATE_INPUT`). Set
  `false` to skip server-side validation of `tools/call` arguments against `inputSchema` — useful when
  tools self-validate or in trusted internal deployments. Does not affect `outputSchema` validation.

## [0.11.7] - 2026-06-03

JSON-RPC response tracing for the Streamable HTTP transport — so a `-32xxx` error that previously
only surfaced on the client now leaves a meaningful trace on the server. Additive and off by
default for success traffic; error traces are always on.

### Added

- **JSON-RPC response tracing.** A response tee on `POST /mcp` and on the
  `GET`/`DELETE` session routes captures the outgoing payload and parses it into JSON-RPC messages.
  The parser auto-detects the response shape from the body (plain `application/json` object/array,
  or the `data:` frames of an `text/event-stream` SSE stream) rather than the `Content-Type` header,
  because Node has already cleared the outgoing headers by the time the response `finish`es. Every
  JSON-RPC **error** is logged unconditionally with its HTTP status, request id, `code`, `message`,
  and (truncated) `data`, alongside the originating request summary. Successful results are logged
  only under `DEBUG=mcp-rpc` as a one-line summary, to avoid dumping large tool payloads. Capture is
  capped at 256 KB per response to bound memory on long SSE streams (the line is marked
  `[capture truncated]` when the cap is hit), and trace logging is wrapped so it can never break the
  actual response.

## [0.11.6] - 2026-06-03

Detailed connection / handshake tracing and session-lifecycle logging for the Streamable HTTP
transport, to diagnose why a client gets `-32600` ("no valid session") with nothing on the server.
Per-request dumps are gated behind a debug switch; the key lifecycle events always log.

### Added

- **Handshake tracing and session-lifecycle logging.** Session creation,
  closure (by the client and on transport close), and the no-session rejection now always log,
  including the active-session count and a short (8-char) session id. The `-32600` rejection path,
  previously silent, now explains *why* the session was rejected — the client must send `initialize`
  first or echo a valid `mcp-session-id` header — and reports when the supplied session id is
  unknown or expired. Verbose per-request dumps (JSON-RPC method, id, session routing, protocol
  version, `Accept` / `Content-Type`, auth presence, client IP) are gated behind `DEBUG=mcp-handshake`
  so they do not flood the log on every tool call.

## [0.11.5] - 2026-06-03

### Fixed

- **Agent Tester: tools lost after a page reload.** When the page was reloaded while the backend
  kept the MCP server connection alive, the Tool Tester still worked but the Chat path sent
  `mcpConfig: undefined` to the LLM, so the model received zero tools (logs showed `Tools: 0` /
  `MCP Server: None`). On startup the UI now rebuilds `this.mcpConfig` (url, transport, headers,
  name, app mode) from the backend-held connection whenever the current server reports
  `isConnected`.

## [0.11.0] - 2026-05-29

Phase 7 — residual MAY-level capabilities + final §18 acceptance. Closes the remaining optional
(MAY) items of the MCP server implementation standard that fall within the SDK's
responsibility (WI-1 … WI-5).
The release is fully additive — new fields are optional and new capabilities are off by default, so
servers that do not use them are unaffected. No `[BREAKING]` or `[BEHAVIOUR]` entries.

### Added

- **`title` / `icons` on prompts** (WI-1, §10.5 MAY). `IPromptData` gains optional `title?: string`
  and `icons?: IIcon[]` (new `IIcon` type: `{ src; mimeType?; sizes? }`, exported from the barrel).
  Built-in prompts now carry a title (`agent_brief` → `Agent brief`, `agent_prompt` → `Agent
  prompt`); declared fields pass through `prompts/list` unchanged. Prompts without them serialize as
  before. The CLI template shows `title` + `icons`.
- **`size` / `icons` on resources** (WI-2, §11.3 MAY). `IResourceInfo` gains optional `size?: number`
  (bytes) and `icons?: IIcon[]` (`title?` existed since Phase 2). Built-in resources get a `title`
  (`doc://readme` → `README`, `project://version` → `Server version`). `resources/list` computes
  `size` from the content (UTF-8 byte length for text/objects, buffer length for blobs); lazy
  (function) content is not measured and simply omits `size`. An author-supplied `size` is preserved.
- **SSE stream resumability (opt-in)** (WI-3, §6 MAY). New `mcp.sse` config block (`resumability`
  default `false`, env `MCP_SSE_RESUMABILITY`; `maxStoredEvents` default `1000`, env
  `MCP_SSE_MAX_STORED_EVENTS`). When enabled, an in-memory `InMemoryEventStore`
  (exported from the barrel) is wired into the Streamable HTTP transport so a
  client reconnecting to `GET /mcp` with a `Last-Event-ID` header replays the events it missed. The
  store is a per-process ring buffer — it does not survive a restart and does not span instances.
  When disabled (default), the transport is created without an event store and behaviour is unchanged.
- **`maskSensitive` helper** (WI-4, §12.2). New helper (exported from the barrel,
  with the `IMaskRules` type) masks personal / sensitive data in tool results by explicit rules:
  field names (case-insensitive) and regular expressions applied at any depth, with a string or
  function replacement (supports partial masking like `4111********1111`). It never mutates the
  input and is **not** wired into the `tools/call` path — applying it and choosing the rules remains
  the server's responsibility, per §12.2. The CLI template shows its use.

### Tests

- New test suites cover prompt/resource metadata (WI-1/WI-2), SSE resumability (WI-3),
  and the `maskSensitive` helper (WI-4).

## Older releases

Earlier entries were split out of this file to keep it readable (progressive disclosure):

- [Versions 0.5.0 – 0.10.0](changelog/CHANGELOG-0.5.0-0.10.0.md) — releases from 2026-05-28 to 2026-05-29.
- [Versions 0.2.265 – 0.4.144](changelog/CHANGELOG-0.2.265-0.4.144.md) — releases up to 2026-05-27.
