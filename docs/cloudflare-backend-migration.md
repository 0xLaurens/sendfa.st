# Cloudflare backend migration assessment

Researched **2026-11-15**, against repository **d366e6f** and current official documentation. Research only; no deployment or implementation changes. No tracked research/docs convention exists (only root `README.md`), so this report introduces `docs/`.

## Recommendation

**Use a small TypeScript Worker plus one SQLite-backed Durable Object (DO) per room, accepting hibernatable WebSockets.** Keep file bytes on browser-to-browser WebRTC data channels. This fits the backend's coordination workload and avoids retaining a Linux process for mostly idle signaling. Cloudflare explicitly recommends DOs for coordinating WebSockets and its hibernation API for idle connections. [Workers WebSockets][ws] · [DO WebSockets][hib]

This is a **signaling rewrite with a small frontend handshake change**, not a lift-and-shift of Go. If retaining Go is the overriding requirement, Containers is viable but has less attractive idle-resource and recovery characteristics. Neither option automatically improves restrictive-network connectivity: **the repository has STUN only, not TURN**.

## What exists today

- Fiber listens on port 7331; `/api/websocket` handles upgrades and `/api/health` returns 200 ([routes](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/server/routes.go#L11-L26), [server](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/server/server.go#L17-L33)).
- Rooms, users, and connections are process-local maps; empty rooms are deleted after 60 seconds, canceled on rejoin. Process loss loses all rooms ([room store](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/store/room_store.go#L18-L28), [users](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/service/user.go#L20-L30), [cleanup](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/service/room.go#L63-L124)).
- Every new connection gets a fresh UUID identity and OS-derived `device_name`. The server routes SDP/ICE, overwrites `payload.from`, and verifies sender room membership ([connection lifecycle](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/handler/websocket.go#L36-L58), [relay](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/handler/message.go#L49-L78)). File metadata and bytes use the WebRTC data channel ([webrtc.ts](../frontend/src/lib/webrtc.ts#L18-L71)).
- Both clients build the generic socket URL from `PUBLIC_WS_PROTOCOL` / `PUBLIC_WS_HOST`; receiver already knows its room ID but does not include it in the handshake ([sender](../frontend/src/components/LandingFileZone.svelte#L21-L26), [receiver](../frontend/src/components/FileReceiver.svelte#L32-L39), [env example](../frontend/.env.example)). Astro already targets Cloudflare; the frontend Worker config has a compatibility date and `nodejs_compat`, **no DO binding** ([Astro](../frontend/astro.config.mjs#L9-L21), [frontend Worker config](../frontend/cloudflare.config.ts)).
- Signaling is operationally coupled to transfers: socket close calls `closeAllWebRtcConnections()`, then retries after one second when a room ID exists. A fresh `IDENTITY` triggers existence check/rejoin. Thus signaling disconnects can interrupt an otherwise P2P transfer ([socket.ts](../frontend/src/lib/socket.ts#L47-L57), [identity handling](../frontend/src/lib/socket.ts#L89-L135)).

## Routing and protocol compatibility

**Critical seam:** today the client opens `/api/websocket`, receives `IDENTITY`, then sends either `REQUEST_ROOM` or `ROOM_EXISTS` → `JOIN_ROOM`. The room becomes known *after* upgrade ([socket.ts](../frontend/src/lib/socket.ts#L89-L123)).

A room DO must be selected **before** accepting its socket. Cloudflare exposes attachment/acceptance APIs, not an API to transparently move an already accepted socket between DOs. Therefore choose explicitly:

1. **Recommended: room-aware upgrade.** Allocate/create a room before sender connection (for example, a small HTTP creation endpoint); receiver includes its existing room UUID in the WebSocket URL. Worker validates and forwards upgrade to the named room DO. Preserve `/r/<uuid>` links. Only explicit creation initializes room metadata; probing/joining an unknown DO name must not create a logically valid room.
2. **Compatibility bridge: one global DO.** Preserve existing connection-first protocol and keep every room in one coordinator. Simple but creates a shared bottleneck/failure domain; use only if measured traffic and an explicit compatibility requirement justify it.
3. **Broker/session DOs plus room DOs.** Keep old wire protocol by relaying messages between socket owners and room owners. More routing, lifecycle, and billing complexity; do not choose merely to avoid a small frontend change. Outbound WebSockets are not hibernatable. [DO socket ownership/API][state] · [hibernation limits][hib]

Retain the existing JSON envelope and response shapes where possible: `IDENTITY`; `ROOM_CREATED {room}`; `ROOM_EXISTS {roomId,exists}`; `ROOM_JOINED {room,users}`; `USER_JOINED` / `USER_LEFT`; and `{type,payload}` SDP/ICE relays. Preserve UUID strings, `room.user_count`, `user.device_name`, sender exclusion in broadcasts, and server-derived `from` ([handlers](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/handler/message.go), [room shape](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/types/room.go#L15-L20), [user shape](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/types/user.go#L10-L15), [notifier](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/service/notifier.go#L25-L57)). Initial creation/join ordering needs explicit agreement; current `USER_JOINED` makes existing peers initiate offers ([socket.ts](../frontend/src/lib/socket.ts#L138-L143)).

Do not accidentally emit `IDENTITY` again on DO wake-up: it is a **new browser-connection** event, not a constructor event. Define unsupported-message/error and `LEAVE_ROOM` behavior explicitly; the current client has no `ROOM_LEFT` handler. Make repeated joins/leaves idempotent rather than carrying forward the unconditional `uint8` count increments/decrements ([room.go](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/types/room.go#L38-L54)).

## Hibernation, state, and recovery

- Accept via `ctx.acceptWebSocket()`, handle `webSocketMessage` / close / error, and rebuild membership from `ctx.getWebSockets()` plus serialized attachments. Hibernation keeps sockets connected but discards ordinary JS fields and reruns the constructor. Attachments survive only as long as the socket, are limited to 16 KiB, and must be reserialized after mutation. Store identity, device label, membership and any session metadata there—not SDP history or file data. [Hibernation][hib] · [State API][state]
- Persist only the minimal room lifecycle record needed after all sockets disappear: created/valid status, room UUID, expiration deadline and schema version. A DO address alone is not proof a room exists. Use SQLite-backed storage and a **durable alarm**, not `setTimeout`, for the 60-second empty-room grace period. Rejoin cancels expiry; alarm rechecks membership/deadline and deletes metadata/storage idempotently. Alarms are at-least-once with retries. Pending JS timers prevent hibernation; a future durable alarm permits sleeping between events. [Hibernation][hib] · [Alarms][alarms]
- Hibernation is not reconnect or disaster recovery. Attachments are not a durable substitute for room metadata after disconnect. Runtime updates/crashes can still disconnect clients; current DO docs say code adoption after hibernation can preserve connections, but forced updates disconnect them. Test the chosen update strategy and retain reconnect handling. [DO updates explanation][hib] · [Worker connection lifetime][ws]
- Choose whether transfers should survive signaling loss. Keeping existing behavior means documenting transfer interruption; changing it requires frontend work to distinguish temporary signaling loss from actual peer departure, reset stale user lists, and renegotiate safely. Do not promise resumable file transfers from DO persistence.
- If a browser heartbeat is needed, use an application message handled by `setWebSocketAutoResponse()` to avoid waking the DO. Protocol ping/pong is automatic, but browser JS cannot directly send those frames. No application heartbeat exists in the current socket manager. [State API][state] · [WebSocket standard][spec]

Minimal durable metadata changes the README's “server persists no state” claim; review privacy text and retention before implementation ([README](../README.md#L26-L27)).

## Runtime choice

Workers supports JS/TS directly and Go through WebAssembly, **not as a native Linux Go server**. Fiber's listener, socket pointers, goroutines/timers and process-global stores cannot simply be uploaded; a Go/Wasm approach still needs Workers/DO API integration. For this small coordination service, TS is the lower-complexity recommendation; share frontend-compatible types and contract tests rather than introducing a Wasm bridge. `nodejs_compat` does not make Workers a Go runtime. [Supported languages][languages] · [existing listener](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/server/server.go#L30-L33)

Prefer an independently deployable signaling Worker initially; preserve the existing Astro frontend deployment and change its public socket configuration to `wss` plus the chosen hostname. Same-origin `/api/*` routing is also possible, but must deliberately coexist with Astro routes/build output. Production DNS/account configuration is not present in the inspected source.

## Security, CORS, and abuse controls

Current routes do **not** attach the JWT `Protected` helper; there is no explicit origin allowlist or rate limiter in application setup. Anonymous access is the implemented model, not authenticated accounts ([routes](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/server/routes.go), [server](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/server/server.go), [unused auth helper](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/auth/auth.go#L39-L56)).

Recommended controls:

- Validate path, method, upgrade, allowed browser `Origin`, room ID and optional room-scoped admission token **before** forwarding to a DO. Origin checking is not identity authentication: non-browser clients can supply their own headers. Decide whether knowing the UUID link is sufficient capability or whether expiring signed room tokens are required.
- WebSocket authorization is not solved by adding CORS headers. Browser `WebSocket(url, protocols)` has no arbitrary `Authorization` header parameter; choose secure cookies or a short-lived ticket, and avoid logging tickets/room capabilities. For any new cross-origin HTTP creation/TURN endpoint, explicitly handle allowed origins, methods and OPTIONS; prefer same-origin where practical. [Browser API/handshake standard][spec] · [Cloudflare HTTP CORS example][cors]
- Enforce membership for **every** room mutation/broadcast, not only SDP/ICE. In particular, existing `CANCEL_DOWNLOAD` broadcasts to the supplied room without verifying sender membership ([handler](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/handler/message.go#L185-L191)). Validate recipient membership and overwrite claimed identity.
- Rate-limit upgrades, creation/existence probes, joins and credential issuance at the Worker; enforce per-socket message/byte rates and room occupancy in the DO. WAF inspects the opening request, **not subsequent WebSocket frames**. Workers rate-limiting bindings are approximate and per location, not strict global quotas; use DO counters where strictness matters. [WAF/WebSockets][network] · [Rate limiting][ratelimit]
- Set a small signaling-message limit, reject unexpected binary frames, bound JSON/SDP complexity and broadcast fan-out, and avoid logging SDP/ICE or file metadata. Rate limiting and budget controls complement—not replace—these application checks.

## Limits and cost dimensions

Public USD list prices checked on the research date; recheck before purchase. Included usage is **account-wide**, potentially shared with the Astro frontend. Free quotas are hard failure thresholds, not assurances that production traffic fits. Traffic volume, concurrency, room lifetime, CPU/message cost, abuse levels and current account plan are unknown; **no defensible monthly total can be calculated**.

| Dimension | Free | Workers Paid |
| --- | --- | --- |
| Workers | 100,000 requests/day; 10 ms CPU/invocation | Minimum $5/month/account; 10M requests/month then $0.30/M; 30M CPU-ms/month then $0.02/M CPU-ms |
| DO compute | 100,000 request units/day; 13,000 GB-s/day | 1M request units/month then $0.15/M; 400,000 GB-s/month then $12.50/M GB-s |
| SQLite DO storage | 5M rows read/day; 100,000 written/day; 5 GB total | 25B rows read/month then $0.001/M; 50M written/month then $1/M; 5 GB-month then $0.20/GB-month |

Sources: [Workers pricing][wp] · [DO pricing][dp]. SQLite-backed DOs are available on **both Free and Paid**; a paid plan is not intrinsically required for this design.

Budget model: Worker upgrade/create/health requests and CPU **plus** DO upgrades/RPC/HTTP calls, incoming WebSocket messages at the documented **20:1 billing ratio**, alarms, active duration at the allocated 128 MB, and storage operations/retention. Outgoing DO WebSocket messages are uncharged; idle hibernation-eligible time is not duration-billed. Plain `ws.accept()` instead of the hibernation API can bill the entire connected interval. Alarm scheduling and deletion affect storage writes; paid usage rounds up billable units as documented. Workers has no additional egress charge; do not generalize that to Containers or TURN. [Pricing details][dp] · [Workers pricing][wp]

Operational ceilings: 32,768 hibernatable sockets per DO (not a practical occupancy target), 32 MiB received WebSocket message limit, roughly 1,000 requests/second **soft** limit per single-threaded object. Apply much smaller application caps; one room per DO isolates room load but does not remove account quotas. [State API][state] · [DO limits][limits]

Collect room creations/day, upgrades/reconnects, peak sockets/room, incoming signaling counts, active handler time, cleanup/storage operations and failure rates before choosing Free vs Paid. Configure alerts/spending limits and test their outage consequences; include observability in budgeting (Workers Logs pricing changes on December 1, 2026). [Workers pricing][wp] · [DO pricing][dp]

## STUN/TURN: separate decision

Both peer constructors configure **only** `stun:stun.l.google.com:19302`; there are no TURN URLs, credentials or relay service in the inspected code ([offer](../frontend/src/lib/webrtc.ts#L105-L114), [answer](../frontend/src/lib/webrtc.ts#L134-L141)). Moving signaling to Cloudflare leaves ICE and file-byte routing unchanged; it does not solve networks that require relay.

Optional later work: Cloudflare Realtime TURN supplies UDP/TCP/TLS relay endpoints and STUN. Keep its long-lived key server-side and issue short-lived per-user credentials through an abuse-controlled endpoint; update **both** peer constructors. TURN relays encrypted WebRTC traffic rather than making the Worker a file proxy, but changes the “no intermediate server” claim and adds a bandwidth cost dimension. Current TURN docs list **$0.05/GB outbound to TURN clients** outside SFU-associated free usage; this app has no SFU, so do not assume that exemption. Per-allocation rate limits include approximately 50–100 Mbps and packet-rate caps, relevant to large-file throughput. Measure relay fraction, outbound bytes, credential TTL/refresh requirements and abuse before estimating cost. [TURN service][turn] · [Credential issuance][credentials]

## Alternative: retain Go with Containers

The [existing Dockerfile](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/Dockerfile) can be the starting point for a Linux/amd64 image, reached through a Worker and controlling DO; Cloudflare documents forwarding WebSocket upgrades directly to container ports. Preserve port 7331 and `/api/health`. This keeps Fiber and the existing wire protocol. [Containers][containers] · [WebSocket example][containerws]

However, current room state is local to **one process**. Generic load balancing across several containers would split participants; initially use one named instance, or redesign room-aware routing/state sharing. Container restart/rollout/sleep loses these maps and connections; disk is ephemeral by default and filesystem snapshots do not preserve live sockets. Verify cold start, health readiness, shutdown, reconnect and long-lived WebSocket inactivity behavior. Open sockets can keep the controlling DO active; this is **not** DO WebSocket hibernation of the Go process. Containers also do not expose arbitrary inbound TCP/UDP, so are not a straightforward self-hosted TURN replacement. [Lifecycle][containerlife] · [WebSocket example][containerws]

Containers requires Workers Paid. Budget provisioned memory-seconds and disk-seconds while running, active vCPU-seconds, regional network egress, **plus** Worker/DO usage and logs. Published included amounts are 25 GiB-hours memory, 375 vCPU-minutes and 200 GB-hours disk monthly; overage rates are $0.0000025/GiB-s, $0.000020/vCPU-s and $0.00000007/GB-s respectively. Egress rates/allowances vary by region. Keeping an idle Go service alive can therefore cost more than event-driven hibernating signaling; no workload-specific total is known. [Container pricing][cp]

## Phased plan and decisions before implementation

1. **Agree contract and constraints:** room-aware handshake vs compatibility bridge; room-capability/auth model; maximum peers/message size/rate; 60-second grace semantics; whether transfers must survive signaling loss; minimal persistence/privacy policy; domain and account plan. Decide separately whether TURN is required and its budget.
2. **Capture protocol tests first:** existing coverage is room/store unit tests ([service tests](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/service/room_test.go), [store tests](https://github.com/0xLaurens/sendfa.st/blob/bb38efa1c71f0199a5e1abb5bb6429223eeb8d2d/backend/store/room_store_test.go)), not socket contracts. Cover creation, existence, membership, offer ordering/relay, spoofed `from`, cross-room cancellation, malformed messages, duplicate join/leave and disconnect cleanup.
3. **Implement isolated staging Worker/room DO later:** SQLite namespace/binding/migration, room-aware creation/upgrade, attachments, durable cleanup, origin/auth and abuse controls. No KV/D1/R2 is needed merely for room coordination. Test actual eviction/wake, identity preservation, last disconnect → 60-second expiry, rejoin cancellation and alarm retries.
4. **Browser/end-to-end and failure tests:** multi-peer transfer, multi-network ICE, reconnect before/after expiry, stale roster replacement, sleep/wake, runtime/deployment disconnect during a large file and rate/budget exhaustion. If TURN is added, force relay and measure throughput/bytes.
5. **Measured cutover with rollback:** retain VPS during validation; roll out socket configuration/protocol together. Old process rooms do not magically exist in DOs—drain existing rooms or deliberately version routing/share links during overlap. Monitor setup success, reconnects, DO duration/storage and billing before retiring VPS.

No tests were run for this research-only change. Production traffic, Cloudflare account entitlements, DNS, deployed settings and actual spend were not inspected.

## Official sources

[ws]: https://developers.cloudflare.com/workers/runtime-apis/websockets/
[hib]: https://developers.cloudflare.com/durable-objects/best-practices/websockets/
[state]: https://developers.cloudflare.com/durable-objects/api/state/
[alarms]: https://developers.cloudflare.com/durable-objects/api/alarms/
[languages]: https://developers.cloudflare.com/workers/languages/
[wp]: https://developers.cloudflare.com/workers/platform/pricing/
[dp]: https://developers.cloudflare.com/durable-objects/platform/pricing/
[limits]: https://developers.cloudflare.com/durable-objects/platform/limits/
[ratelimit]: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
[network]: https://developers.cloudflare.com/network/websockets/
[cors]: https://developers.cloudflare.com/workers/examples/cors-header-proxy/
[spec]: https://websockets.spec.whatwg.org/
[turn]: https://developers.cloudflare.com/realtime/turn/
[credentials]: https://developers.cloudflare.com/realtime/turn/generate-credentials/
[containers]: https://developers.cloudflare.com/containers/
[containerws]: https://developers.cloudflare.com/containers/examples/websocket/
[containerlife]: https://developers.cloudflare.com/containers/concepts/architecture/
[cp]: https://developers.cloudflare.com/containers/platform/pricing/
