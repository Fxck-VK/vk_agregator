Ниже — **максимальная production-архитектура** для агрегатора нейросетей во ВКонтакте. Я бы проектировал это не как “бота”, а как **AI Job Processing Platform**: платформа принимает сообщения из VK, превращает их в задачи, выбирает провайдера/модель, контролирует лимиты и деньги, получает артефакты — текст, фото, видео, аудио — и доставляет результат обратно пользователю.

> VK Mini App was retired on 2026-10-23. The website, browser VK ID and VK bot remain. Old Mini App routes, launch-auth and UI examples below are historical only. Current replacement and migration details: [retirement runbook](../docs/runbooks/VK_MINIAPP_RETIREMENT.md).

`/account/*` now requires existing verified account-session Bearer tokens; client VK IDs and launch params never authenticate it. Email proofs use the dedicated preserved `ACCOUNT_EMAIL_PROOF_SECRET`. Signed reference reads use the VK API host; new releases contain seven images. No data migration or provider/billing change accompanies retirement.

Сразу позиция: **основной backend — Go**. Python можно добавить отдельными worker’ами для локальной обработки медиа, ffmpeg-обвязки, ML-инструментов, но orchestration/backend/provider gateway/job processing лучше держать на Go.

> **Статус реализации:** этот документ описывает целевую production-архитектуру
> и архитектурные инварианты. Актуальное состояние кода, выполненные шаги,
> ограничения и ближайшие задачи см. в `.agents/state.json`, `TASKS.md` и
> `RUNBOOK.md`. Completed logs, plans and merge handoffs are summarized in
> `TASKS.md` and are not kept as separate active repo context by default.

---

Production website payments use default-off WEB_LIVE_PAYMENTS_ENABLED and an
independent WEB_LIVE_RECURRING_ENABLED opt-in. API and renewal worker share the
config-layer environment/merchant policy; DEV display settings never select
real-money credentials. NPD manual receipt mode omits the provider fiscal receipt
body while keeping verified buyer contact, identity, idempotency and ledger
checks. Operator NPD receipt issuance remains external/manual. No schema change.
# Current implementation addendum: app surfaces and backend core

The DEV presentation studio submits one account-owned web text Job per deck.
The worker uses GPT-6 Luna for the brief, DeepSeek V4.1 Flash for the scenario
and Luna for review. In presentation chat, the separately priced Luna turn
already supplies the brief. A verified topic is sufficient and defaults to
five slides. An explicit supported selection overrides the default.
The chat offers optional clarifications without another paid turn. It never
starts a deck on read. The account owner confirms the deck price and choices
on the generate request. The server verifies the latest turn, keeps its topic
and validates the optional audience, goal, style, slide count and notes as
untrusted input before creating the child job.
The server freezes the remaining two or three calls in one deck reservation.
Both DEV routes must be available. The worker holds one durable paid-submit
claim across all stages, keeps drafts in memory and checks the final slide
structure before the usual private artifact, moderation and delivery steps.
Historical turns retain their original readiness rules and paid jobs retain
their booked route. A retry after an interrupted history write uses
the durable provider result. The owner-only presentation read matches the original
job and exposes its status and saved answer. The studio can reopen a run by URL,
edit the assembled slides and export an editable PowerPoint in the browser.
New scenarios include one shot description and one speaker note per slide.
The worker checks for duplicate headings, repeated bodies, duplicate shots
and missing notes after review. Historical outlines remain readable.
The viewer and editable PPTX share scene coordinates. The notes master has
its own theme for desktop PowerPoint compatibility.

The deck reservation covers text only. Optional illustration batches use
the existing image job endpoints and the catalogue. The owner chooses a
model and reviews the complete prompt for each frame. Draft edits stay in
memory. A single frame can be ordered directly. A series requires approval
of every prompt and confirmation of the aggregate price. The prepared job
must match the reviewed prompt, model, output settings and cost before
activation. Each frame has its own server quote,
moderation and ledger reservation. Admission is sequential, rendering can
overlap. An interrupted or partially funded series may contain fewer frames.
The owner-only deck read returns stable per-slide preparation keys scoped
to the deck and existing web image jobs for this account. Failed or expired
preparations advance to a fresh key with a bounded retry chain. Reload only
polls and fetches results. Further activations require confirmation.
Full-size frame bytes stay in memory and reload from the account. Template
preferences remain tab-scoped.
Importing an outline into the studio does not create a job.
T01 uses the refined landing-variants/third renderer as the canonical homepage.
The original public-home stays isolated in its guarded comparison route; the incoming homepage from ba2001cd
uses isolated feature styles and frozen Russian data. Server-only comparison
routes require the existing trusted DEV release state, reject PROD/direct access
and retain noindex outside sitemap. Account routing and publication rules remain
unchanged. A third preview isolates original-layout components/CSS, reads current
Russian T01 copy and reuses contributor photos without modifying either source.
See ../web/platform/docs/landing-variants.md. The promotion is local only;
publication/noindex and account routing rules remain unchanged.

Release views share web/platform/release/features.json between the platform and
API. The existing DEV gateway authorizes a private preview preference; actual
production/unknown runtime always forces PROD. Flags only restrict existing
admission. Direct pages, catalogues, paid preparation and owned stored-job
activation/retry use server guards; historical reads and pricing stay intact.
The existing developer panel displays readiness and publication status without
changing data/merchant configuration. Catalogue snapshots and caches bind their
release view, avoiding cross-profile freshness or late-response reuse. API and
platform must be rebuilt together after registry edits. See docs/RELEASE_SCOPE.md.
Canonical browser authentication uses one localized `/login` UI with child
register/recover/reset/verify routes; `/login-v2` redirects to it. Shared
PasswordField/VerificationCodeField/RecoveryFlow implement password-first signup,
six-digit verification and reset-link navigation without credentials or PII in
history/localStorage. The selected left-media/right-form layout replaces the
old page and its presentation-specific code.

Homepage entry (2026-10-31): the public root uses a bounded no-store verified
profile read before a temporary localized workspace redirect. Cookies are only
lookup hints; absent/rejected/unavailable identity retains the guest landing.
An invisible client helper reuses serialized CSRF-protected session recovery,
then refreshes the server tree for a fresh profile check. Root responses are
private/no-store; other public routes and the local design preview stay public.
See web/platform/docs/locale-routing.md. Local implementation, not deployment.

Browser receipts use a dedicated ACCOUNT_BROWSER_AUTH_SECRET of at least 32
bytes when SMTP is enabled. Deployment preserves it in a private adjacent
<env-file>.browser-auth sidecar and reinjects it after every env upload. The
legacy ACCOUNT_EMAIL_PROOF_SECRET remains unchanged for stored email identity
hashes and proof compatibility; never rotate it to satisfy the AEAD guard.

The browserauth service coordinates purpose-separated AEAD receipts over
hash-only Redis challenges. New-browser password login requires email proof;
30-day browser trust remains bound to credential/binding versions and is
invalidated by security changes. The existing accountauth transaction rechecks
those versions before session/password writes. Atomic consumption and bounded
SET-NX restoration preserve one-use proof and retry behavior. Reset links carry
an opaque fragment token, exchanged for an HttpOnly proof cookie before status
checking and reset. Unknown-account reset requests use the same asynchronous
response. Remembered email/provider hints are presentation only.

Default browser sessions are nonpersistent and capped at 24 hours; explicit
persistence uses configured lifetime (default 30 days). Refresh preserves stored
policy and short absolute expiry. API wiring disables the legacy password-only
`/account/password/login` route so it cannot bypass browser proof. No account,
billing, provider or deployment boundary moves into the frontend. See
[browser authentication contract](ACCOUNT_IDENTITY_CONTRACT.md#canonical-browser-authentication).
The implementation remains local; real mail/OAuth and live PostgreSQL evidence
are separate from unit/mock validation and have not been established by this work.

Permanent support IDs are database-owned account metadata. Migration000065
backfills a unique positive BIGINT identity; a trigger and irreversible rollback
preserve its mapping. AccountService formats EP-000123 in the authenticated
profile; the guarded operator lookup resolves it without requiring a legacy VK
user. UUID ownership, login verification and billing remain unchanged. See
[public account identity contract](ACCOUNT_IDENTITY_CONTRACT.md#permanent-public-account-id).

Release admission uses the same source-contract and deployment regression runner
in local preflight and CI. Source inventories, signed image identities and
exact-SHA quality/rollout gates are checked together. Independent signature
verification remains mandatory before deployment. Local stage receipts bind
commit, policy and runtime inputs; security results expire after 24 hours.
See [DEV release contract](runbooks/DEV.md).

Generated output images/videos/audio/documents and their variants have a persisted
two-calendar-month UTC deadline from the original creation time (migration 000061).
Database guards preserve earlier user deletion and prevent later previews from
extending retention. Existing maintenance consumes expires_at and physically purges
the blobs; text conversations, inputs and financial/job metadata stay separate.
See [generated file retention](DATA_RETENTION_POLICY.md#generated-file-lifetime-two-calendar-months).

Website file deletion uses authenticated, Origin/CSRF-protected
`DELETE /web/v1/artifacts/{id}`. An exact account-owned succeeded web output is
locked, checked for unfinished consumers, marked `deleted` and expired together
with its variants. Access is revoked before blob removal; job/message/ledger
metadata remains. A bounded immediate purge and existing expired-media maintenance
share idempotent object deletion and metadata cleanup. Maintenance retries explicit
expirations even when age-based retention is disabled. Public result reads expose
deleted outputs as safe tombstones without hiding other outputs; capture readiness
still requires every output ready and moderated. Parent row locks serialize job
input admission and complete variant writes against deletion. See
[user file deletion](DATA_RETENTION_POLICY.md#explicit-user-file-deletion).

Public brand metadata lives in `web/platform/branding/brand.json`. The website
imports it through `src/config/brand.ts`; the dependency-free Go package in the
same directory embeds it for verification and security-notice emails. Rebuild
both images after a rename. API images copy the shared package at build time;
email delivery does not read website files at runtime.

Website image cards request `image-artifacts/:id?preview=1`. The web-session
adapter authorizes the parent account, ready artifact, web job and moderated
completed result before every thumbnail read. `imagepreview` reuses the private
`thumbnail` artifact variant; a bounded first-view FFmpeg conversion saves it
through `artifactservice` into S3 with existing delivery-variant retention.
Same-artifact work is shared within an API process; the variant unique key
selects the canonical row across processes. Next remains an API proxy, with
the previous bounded Sharp path for offline fixtures and temporary preview
503s. Original reads and worker/provider/moderation/billing boundaries stay
unchanged. See [workspace loading](../web/platform/docs/preloading.md).
Workspace catalogue bootstrap starts only after verified identity. It streams a
shared pending read together with the last normalized non-personal snapshot;
selectors and raw adapters adopt the same result, with one authenticated browser
fallback on server failure. Server/browser freshness is 60 seconds; optional
validated sessionStorage presentation data is bounded to 15 minutes/1.5MB UTF-8,
cleared on logout/account transition, and never grants model or price authority.
Profile, balances and conversations do not use this catalogue cache. Local/DEV
read diagnostics retain only operation/source/outcome/duration in a 50-entry
in-memory ring; no identity, payload or remote telemetry. DEV static assets remain
gated on every private browser revalidation. See [loading checks](superpowers/plans/2026-11-01-workspace-loading.md).

Website invitations use webreferralservice and canonical account-owned codes,
without creating legacy VK users. Hashed browser intents expire after 30 days;
acceptance locks the intent/account and records eligible new accounts once.
The website reports real visit and registration counters, while website
activation/reward hooks use the approved first-payment policy v1 (see the local implementation section below). Legacy VK
activation excludes website relations. Google login/linking is disabled by
default with adapters/bindings retained; disabled providers cannot justify
removing the last usable login. See [website invitations](runbooks/WEB_REFERRALS.md).

Browser VK ID and Yandex login/link may initialize account-owned `display_name`
from the already authenticated provider response. Accountauth persists it only
after identity resolution/linking; the repository locks the account, rechecks the
owned verified VK/Yandex binding and never replaces an existing name. Accountservice exposes
this optional bounded text in the authenticated profile. The sidebar reuses it
without extra VK calls; login-method labels and ownership stay unchanged. See
[account identity contract](ACCOUNT_IDENTITY_CONTRACT.md#account-boundary).

Manual model testing on DEV uses `providermodels.RuntimeRegistry`, configured
once by API/worker bootstrap after config validation. The explicitly enabled
development flag adds priced text replies and text-input media candidates with pinned runtime
bindings and a public `dev-smoke` status. Static admission and the frozen legacy
baseline remain unchanged; production/loadtest reject this mode. A supplemental
pricing layer fills missing candidate keys, preserves primary prices and survives
DB refresh. Existing worker, Job, moderation and ledger boundaries still apply.
See [DEV manual smoke](runbooks/DEV.md#manual-model-smoke-on-dev).

Operational provider limits also apply at public catalog/resolver and adapter
boundaries: documented image counts, reference counts and Unicode prompt bounds
are rejected before Job creation/provider submission. These narrowing guards do
not renew frozen admission fingerprints or claim successful live verification.
Config readiness requires enabled routes to have their provider in the actual
worker provider set. Provider-selected Runway resolution retains an internal
tariff key while the public UI exposes no unsupported output-size choice.
See [current contract corrections](runbooks/MODEL_CATALOG.md#contract-corrections-2026-10-03).

Website music preparation has a bounded 128 KiB JSON transport limit in both
the Next proxy and Go handler, allowing the existing Unicode lyrics/arrangement
fields without raising other endpoint limits. Field validation remains strict.
Generated music/speech artifacts keep owner and moderation checks; byte responses
include safe UUID-based filenames with extensions matching stored MIME types.
Playback remains inline and supports Range; unknown documents stay attachments.
The music workspace and My Files share compact track players and the bounded
account-owned result cache. File navigation may preselect a source Job/track/time
for continuation but never prepares or activates paid work automatically.
DEV smoke additionally permits owned succeeded Suno V6/Wild/Mini task continuation;
uploads and other transforms stay closed. API/worker validate source ownership,
moderation, index and duration before the existing reserved-credit worker path.

The current implementation is a production-shaped modular monolith. It has one
shared backend core and two user-facing app surfaces:

```text
cmd/api
  -> internal/app/api.NewSharedCore
       repositories + billingservice + joborchestrator + commandrouter
  -> internal/app/vkbot.NewHandler
       mounts POST /webhooks/vk
  -> internal/adapter/inbound/websession
       mounts /web/v1/* with account session ownership
  -> admin, health, metrics, graceful shutdown

cmd/worker
  -> provider submit/poll
  -> artifact creation
  -> moderation
  -> VK delivery
  -> billing capture/release/refund
```

Surface modules are intentionally thin wiring layers:

- `internal/app/vkbot` owns VK text bot HTTP wiring: VK callback handler setup,
  VK control/profile clients, menu feature flags, Redis dialog mode,
  anti-spam and referral dependencies.
- `internal/app/api` is bootstrap-only glue for `cmd/api`: it groups shared
  repositories and shared services so `cmd/api/main.go` stays readable.

Backend core remains the source of truth:

- `internal/domain` defines entities, statuses and repository contracts.
- `internal/service/joborchestrator` creates jobs, reserves credits and writes
  outbox events.
- `internal/service/billingservice` owns ledger-backed balance changes.
- `internal/worker` owns provider calls, provider polling, artifact creation,
  moderation, delivery and capture/release/refund.
- `internal/adapter/provider` owns provider-specific clients. It must not know
  about VK delivery or billing.
- `internal/adapter/storage` persists durable state; Redis is queue/cache
  support, not billing truth.

Current production runtime map for VPS:

| Runtime | Public surface | Responsibility | Durable dependencies |
|---------|----------------|----------------|----------------------|
| `cmd/api` | Yes, behind Cloudflare/reverse proxy | VK Callback API `/webhooks/vk`, website `/web/v1/*`, protected admin/operator routes, `/health`, `/healthz`, private `/metrics` | Postgres, Redis, S3/MinIO for owner-checked artifact reads |
| `cmd/worker` | No | Consumes job streams, calls AI providers through adapters, polls async provider tasks, creates artifacts, runs moderation/scanning/media processing, performs delivery and billing capture/release | Postgres, Redis, S3/MinIO, provider credentials, VK delivery credentials |
| `cmd/worker` with `WORKER_MODE=maintenance` | No | Runs scheduled retention cleanup, job event cleanup, orphan/expired artifact deletion, provider payload redaction and daily analytics aggregate refresh without client transport involvement | Postgres, Redis, S3/MinIO |
| `cmd/provider-webhook` | Yes, HTTPS only behind Cloudflare/reverse proxy | YooKassa webhook intake `/billing/webhooks/yookassa`, webhook inbox dedup, async provider-verified payment processing and reconciliation | Postgres, payment provider credentials |
| Postgres | No | Source of truth for users, jobs, billing ledger, payment intents/events/refunds, artifacts metadata, conversations, referrals, inbox/outbox/dedup | Persistent disk, backups, migrations |
| Redis | No | Queues/streams, rate limits, VK dialog state, transient locks/cache | Persistent volume recommended; rebuildable from Postgres where possible |
| S3/MinIO | No public bucket | Binary artifacts: generated photos, videos, files, provider outputs and safe media variants. Ownership metadata stays in Postgres | Durable object storage and lifecycle policy |

Current VPS data contract:

- Postgres is the durable source of truth. In Docker production it uses the
  `postgres_data` named volume; managed Postgres can replace it by changing
  `DATABASE_URL`.
- Redis is a queue/cache/state accelerator. In Docker production it uses the
  `redis_data` named volume with AOF enabled, but billing/job truth must remain
  recoverable from Postgres.
- S3/MinIO stores binary artifacts only. In Docker production MinIO uses the
  `minio_data` named volume; managed S3-compatible storage can replace it via
  `S3_*` env. Endpoint, region and bucket addressing style are configurable.
  Buckets stay private; user-facing delivery uses owner-checked backend paths
  or short-lived signed URLs, never raw provider/storage URLs.
- Deployment supports two data-service modes. In single VPS mode the app
  compose stack is paired with `docker-compose.data.yml` for
  Postgres/Redis/MinIO. In external data services mode the same stateless app
  stack connects to external or managed Postgres/Redis/S3 through env only.
- Migrations are a separate startup step through `cmd/migrate` / the production
  `migrate` compose service. Runtime services must start only after migrations
  complete successfully.
- Backups cover Postgres and S3/MinIO first. Redis backups are optional and are
  not a substitute for Postgres/job-state recovery.
- Data retention is class-based and documented in
  docs/DATA_RETENTION_POLICY.md: financial/billing history is long-lived,
  prompts and conversation messages are bounded, provider raw payloads are
  avoided or short-lived/redacted, artifacts expire by product tier/type, and
  analytics are stored as aggregates rather than raw user content.
- Retention rollout is guarded by tests and operator dry-runs. Maintenance must
  not expose or delete financial audit rows (ledger_entries, balances,
  payment intents/events/refunds), must redact old conversation content rather
  than breaking conversation ordering, must refresh analytics through
  idempotent daily upserts, and must delete S3/MinIO objects only after
  Postgres marks artifact metadata as expired. Re-running maintenance must be
  safe.
- Production runtime images are taggable through `IMAGE_TAG`; backup tooling is
  tagged separately through `BACKUP_IMAGE_TAG`, so a runtime rollback can still
  take fresh backups before switching app containers.
- Rollback policy is backup-first and schema-conservative: runtime rollback may
  switch stateless containers to a previous image tag, but migration rollback is
  a separate reviewed operation. Never run schema rollback blindly, especially
  around billing, payments, referrals or artifacts.

Production routing must keep process boundaries explicit:

```text
vk.epifera.com/webhooks/vk                    -> cmd/api
vk.epifera.com/health                         -> cmd/api
vk.epifera.com/billing/webhooks/yookassa       -> cmd/provider-webhook
epifera.com/billing/webhooks/yookassa          -> cmd/provider-webhook (compat exact route)
```

`/metrics`, Grafana, Prometheus, Loki, Tempo, Alertmanager, storage consoles and
database ports must stay private. `/admin/*`, `/debug/*`, broad `/billing/*`
operator routes and internal health endpoints must not be exposed through public
hostnames. TLS may terminate at Cloudflare/nginx, but payment webhooks must
arrive at `cmd/provider-webhook` with HTTPS scheme headers preserved.

Cloudflare is the public HTTPS edge for the production VPS. Public DNS records
for `vk.epifera.com`, `app.epifera.com` and the optional root-domain YooKassa
compatibility route must be proxied and routed through Cloudflare Tunnel to the
reverse proxy. Cloudflare Access must stay disabled on VK callback and
YooKassa webhook routes. The exact YooKassa webhook location must forward
`X-Forwarded-Proto: https` / `Forwarded: proto=https` to
`cmd/provider-webhook`; broad `/billing/*` routes remain private/operator-only.

Production delivery pipeline:

```text
merge/push to main
  -> GitHub Actions "Docker Images"
  -> GHCR images tagged sha-<commit>
  -> GitHub Actions "Deploy Production"
  -> VPS docker compose pull/up through scripts/deploy/deploy-prod.*
  -> scripts/deploy/smoke-prod.*
  -> scripts/deploy/rollback-prod.* to previous image tag if deploy/smoke fails
```

The deploy pipeline is part of the architecture boundary. Runtime containers are
stateless and replaceable by image tag; Postgres, Redis and S3/MinIO carry
state. Automatic rollback is therefore limited to image/runtime rollback and
must not run schema rollback. Migration rollback requires a separate reviewed
backup-first operator decision.

Production observability runs as a private sidecar stack, not as a public
surface. `docker-compose.prod.yml` and `docker-compose.observability.yml` share
the explicit Docker network `COMPOSE_NETWORK_NAME` (`vk-ai-aggregator-prod` by
default). Prometheus scrapes private service names:

```text
api:8080/metrics
worker:9090/metrics
maintenance-worker:9091/metrics
provider-webhook:8082/metrics
postgres-exporter:9187
redis-exporter:9121
```

Blackbox probes check private readiness routes for `api`, `worker`,
`maintenance-worker`, `provider-webhook` and `reverse-proxy`; separate public probes assert
that `/metrics` is not exposed through public domains. Grafana, Prometheus,
Loki, Tempo, Alertmanager and raw `/metrics` endpoints must remain loopback,
VPN, SSH-tunnel or private-network only.

Production smoke is an operator workflow, not an application bypass. Safe smoke
scripts may only check public routing, health, website session rejection, exact
YooKassa webhook reachability with an invalid body, and blocked public
`/admin/*` / `/metrics` / broad `/billing/*` routes. Production smoke scripts
must use HTTPS public URLs by default; plain HTTP is only acceptable for local
reverse-proxy checks. Live smoke for VK `/start`, text/photo/video jobs, Mini
App authenticated balance, YooKassa `payment.succeeded`, worker completion and
artifact delivery must use the normal product flows. A payment redirect or
confirmation URL is never treated as payment proof; only provider-verified
webhook/reconciliation plus ledger top-up can complete a payment.

Current durable shared chat context:

- Web chat exposes its safe public text-model catalogue at authenticated
  GET /web/v1/chat-models (public items with server price/input/output limits,
  default_model_id, no-store). It shares textgeneration.Models with /text-models;
  only enabled paid models with valid pricing are exposed.
  POST /web/v1/conversations/{conversationID}/messages also accepts image and
  text-to-video models. Image options: image_quality, aspect_ratio, output_count;
  video options: resolution, duration_sec, aspect_ratio. The handler verifies
  the active Web conversation owner and resolves public choices through existing
  imagegeneration, productcatalog and pricingcatalog services. The orchestrator
  owns reservations and idempotency; workers own provider execution.
- GET /web/v1/video-models exposes enabled, priced text-to-video routes only.
  Reference-only video routes remain unavailable; web uploads currently serve
  the existing image-generation reference path only.
  Both selectors share one frontend catalogue adapter for text, image and video.
  Header selection opens a new-chat form; composer selection preserves the
  current conversation, its messages and draft. Model/options are frozen with
  the original idempotency key across submission retries.
- Web image references use POST /web/v1/input-artifacts?model_id=... with one
  multipart file, cookie authentication, Origin/CSRF and account rate limiting.
  MEDIA_REFERENCE_UPLOADS_ENABLED and configured object storage gate availability.
  PNG/JPEG bytes are decoded before storage (20 MiB, 4096 pixels per dimension).
  artifactservice owns account-scoped hash reuse and storage. Conversation
  messages accept reference_artifact_ids for enabled image models and validate
  ownership/state/bytes and counts before queuing. Existing workers sanitize
  and pass these inputs to providers. Text/video requests reject attachments.
  GET /web/v1/image-reference-quote resolves the reference count through the same
  pricing resolver. User-message input_images come from the persisted owned job;
  GET /web/v1/input-artifacts/{artifactID} authorizes private byte delivery.
  The Next proxy raises its 64 KiB cap to 21 MiB only for this upload endpoint.
  Local demo preview never fakes uploads or paid generation.
- Workers persist media prompts and assistant completion messages through the
  existing dialogcontext repository and job/role deduplication. Media providers
  receive the explicit prompt without text history. History attachments derive
  only from account-owned, succeeded and moderated results linked to that
  conversation. Provider Markdown cannot assign images or videos. Video bytes
  use the same ownership/moderation/storage-origin checks as images at
  GET /web/v1/video-artifacts/{artifactID}, including Range support.
- GET /web/v1/conversations/{conversationID}/jobs/{jobID} reports the status of
  an exact account-owned job linked to that active Web conversation. Media
  polling is bounded to 15 minutes and stops on terminal failures. A public job
  ID and baseline sequence in sessionStorage allow refresh recovery. This
  integration introduces no schema change or separate billing implementation.
- Website and VK bot text chat both use the same Postgres-backed conversation
  core: `conversations`, `conversation_messages`, `conversation_summaries` and
  `internal/service/dialogcontext`.
- VK bot chat uses `source=vk_bot`, scoped by backend `user_id` and `vk_peer_id`.
  Historical Mini App chat used `source=miniapp`, scoped by backend `user_id` and opaque
  `external_thread_id` / public `conversation_id`.
- `cmd/worker` is the only flow that prepares bounded prompt context, calls
  providers and stores assistant turns. `cmd/api`, VK inbound handlers and Mini
  App BFF handlers only create jobs/control responses and read owner-scoped
  history.
Current image-generation foundation:

- Image jobs use the same asynchronous Job -> worker -> provider -> Artifact
  flow as text and video jobs.
- `internal/domain` exposes provider-agnostic `ImageGenerationRequest` and
  `ImageGenerationResult` shapes for image adapters. Surface modules must not
  depend on provider-native request/response JSON.
- `cmd/worker` registers generation providers from `PROVIDER_CHAIN`. Public
  image model selection is catalog-owned; local env should not force stale
  `IMAGE_MODEL` / `IMAGE_SIZE` overrides.
- PoYo Seedream 4.5 is wired as a priced public image model through the PoYo
  adapter. Text-only uses `seedream-4.5`; optional reference images use
  `seedream-4.5-edit` with `image_urls`. Missing provider readiness or missing
  pricing keeps the model hidden/fail-closed.
- DeepInfra is active for text generation only in the current runtime.
  `IMAGE_PROVIDER=deepinfra` and `VIDEO_PROVIDER=deepinfra` are rejected by
  config validation; DeepInfra image/video env keys are legacy/test-only until
  a new catalog-backed route explicitly wires them.
- VK bot text-to-image UX is wired as a surface state, not a provider shortcut:
  `Создать фото` stores peer-scoped `photo_text` mode immediately, the next
  plain text creates an `image.generate` Job, and the API sends `НейроХаб
  рисует...` as a VK control placeholder. The extra `Фото по тексту` selection
  button is hidden while there is only one text-to-image mode.
- VK bot image modes accept optional user photos for reference-capable image
  models without adding a prominent reference-only menu item. Text-only
  generation stays unchanged. Photo+text creates an `image.generate` Job with
  owner-scoped input artifact IDs. Photo-only input asks the user to add a
  description and creates no job or ledger reservation.
- VK reference photos must be downloaded from VK, sniffed as JPG/PNG, bounded by
  size/dimensions, and persisted through `ArtifactService` as ready
  storage-backed input image artifacts before a job can be reserved. Raw VK
  attachment URLs are not passed to providers.
- `joborchestrator` owner-checks input artifact IDs before reservation. The
  worker resolves accepted reference artifacts into sanitized provider inputs
  and provider adapters enforce per-model caps and request fields. VK handlers,
  website API and `cmd/api` still do not call providers or construct
  provider-native payloads.
- VK bot text-to-video UX follows the same surface-state pattern: enabled route
  buttons store peer-scoped `video:*` dialog mode, the next plain text creates a
  `video_generate` Job, and the API sends `НейроХаб готовит видео...` as a
  control placeholder. Model/provider execution still belongs to `cmd/worker`
  and `internal/adapter/provider`; stale Sora/Kling/Seedance/Hailuo payloads are
  hidden and fall back to the main menu without Jobs.
- The current VK bot profile keeps reference-photo UX low-profile and allows
  100 free text-to-image attempts per user per 24h window through
  Redis-backed anti-spam quota (`VK_ANTISPAM_IMAGE_DAILY_LIMIT=100`) and a free
  `image_generate` price override.
- Image provider failures that reach terminal state release reserved credits
  before delivery and can produce a short VK failure notice; they must not be
  captured as successful billable delivery.
- VK bot and website handlers still only create jobs or control responses; they
  do not call OpenAI, DeepInfra, Gemini, Seedream or any other provider.

Current payment/top-up foundation:

- Payment top-ups are being added as backend-owned billing flows shared by VK
  Bot and the website, not as frontend-confirmed balance changes.
- `internal/domain/payment.go` defines payment-provider codes, payment products,
  payment intents, webhook inbox events, refunds and an explicit intent state
  machine. Late provider events must not roll a successful payment back to a
  canceled/failed state.
- Migration `000009_payments` adds `payment_products`, `payment_intents`,
  `payment_events` and `payment_refunds`. Intents snapshot `amount`, `credits`,
  `product_id` and `price_version`; webhook handling must not recalculate old
  payments from the current product catalog.
- Migration `000010_payment_product_catalog` seeds the initial active credit
  packages. VK Bot and the website must read top-up choices from this shared
  catalog instead of hardcoding separate per-surface packages.
- Migration `000011_payment_intent_receipt_snapshot` adds intent-level fiscal
  receipt snapshots: `receipt_description`, `vat_code`, `payment_subject` and
  `payment_mode`. YooKassa payment creation retries and manual refunds must use
  these intent fields so 54-FZ receipt items remain tied to the original product
  position even if `payment_products` later changes.
- Receipt contact fields (`receipt_email`, `receipt_phone`) are first-class
  columns for 54-FZ support. At least one contact is required before an intent
  can be stored.
- Payment webhook inbox deduplication is separate from ledger idempotency.
  Refund events carry `provider_refund_id` so multiple partial refunds for one
  provider payment do not collapse into one dedup key.
- `billingservice.GrantWith(ctx, repo, ...)` appends committed `topup` ledger
  entries through a supplied `BillingRepository`. Payment webhook processing
  must use a transaction-bound billing repository so marking the payment event
  processed, moving the intent to `succeeded` and posting the top-up commit
  atomically.
- `domain.PaymentProvider` is the payment-provider port. Payment services and
  processors must depend on this interface and normalized DTOs, not YooKassa
  HTTP request/response shapes. `internal/adapter/payment/mock` implements the
  port for tests/local development. `internal/adapter/payment/yookassa`
  implements real YooKassa HTTP calls with Basic Auth, short provider
  `Idempotence-Key` headers, kopeck/string amount conversion, redirect
  payments with `capture: true` by default, a protected operator-only
  `capture: false` smoke path for `waiting_for_capture -> canceled`,
  54-FZ receipt data, refunds and webhook normalization.
  `internal/adapter/payment.NewProvider` selects the adapter from
  `PAYMENT_PROVIDER`.
- `internal/service/paymentservice` owns payment-intent lifecycle creation. It
  validates the trusted user, active product, receipt contact and caller
  idempotency key; creates a local intent with price and 54-FZ receipt
  snapshot; calls
  `domain.PaymentProvider.CreatePayment`; persists `provider_payment_id`,
  provider status and `confirmation_url`; and returns safe DTOs without raw
  YooKassa/provider payloads. It also owns protected product-catalog lifecycle
  rules: product create/update/disable operations validate RUB-only positive
  packages, normalize 54-FZ receipt defaults, and increment `price_version`
  when future intent snapshots would change. Existing payment intents are never
  recalculated from the mutable product catalog row.
- `cmd/api` exposes protected operator payment routes under `/billing/*`:
  `GET /billing/payment-products`, `POST /billing/payment-products`,
  `GET /billing/payment-products/{id}`, `PATCH /billing/payment-products/{id}`,
  `POST /billing/payment-products/{id}/disable`,
  `POST /billing/payment-intents`, `GET /billing/payment-intents/{id}` and
  `GET /billing/payment-history`. It also exposes protected manual operator
  actions `POST /billing/payment-intents/{id}/sync`,
  `POST /billing/payment-intents/{id}/cancel` and
  `POST /billing/payment-intents/{id}/refund`. These routes require
  `ADMIN_TOKEN` and fail closed when auth is missing. They may accept a trusted
  internal `user_id` from operator context but must not trust a public JSON
  body as identity. Only this protected operator create path may pass
  `capture: false` to create a two-stage YooKassa smoke intent; user-facing
  Website and VK Bot top-ups remain immediate-capture payments.
- The standalone web BFF exposes cookie-authenticated `/web/v1/payment-products`,
  `POST /web/v1/payments/intents` (Origin/CSRF, account-scoped idempotency and rate
  limit), and owner-scoped `GET /web/v1/payments/{id}`. It reuses
  `CreateAccountIntent` and the existing provider-verified webhook/ledger flow.
  Amounts and credits come from the server catalog; browser input contains only
  product code. The Account Layer supplies a verified account email to the receipt
  server-side, without exposing it to the browser; no verified email returns 422.
  The initial web rollout allows configured
  YooKassa test shops in development/staging only. AccountReturnURL derives from
  WEB_ORIGIN and includes a local payment ID for authenticated return-page status
  recovery. VK return URLs and the append-only ledger remain unchanged. See
  `docs/runbooks/BILLING.md` for configuration and smoke requirements.
- VK Bot top-up is a control path. When a server-side
  `VK_TOP_UP_RECEIPT_EMAIL` / `VK_TOP_UP_RECEIPT_PHONE` contact exists, it lists
  the shared products, creates the intent through
  `internal/service/paymentservice` and sends the safe payment link. Without a
  server receipt contact, the bot fails closed without creating an intent. Neither path
  calls YooKassa from the handler or mutates balance from a button click or
  provider redirect.
- `cmd/provider-webhook` owns payment provider webhook intake. It exposes
  `POST /billing/webhooks/yookassa` without VK launch auth, stores normalized
  raw YooKassa events (`payment.succeeded`, `payment.canceled`,
  `refund.succeeded`) in `payment_events`, accepts duplicate retries as no-op
  and returns `200` quickly. In production it rejects non-HTTPS requests before
  parsing provider JSON. Direct TLS, `X-Forwarded-Proto: https`,
  `Forwarded: proto=https` and Cloudflare `CF-Visitor` HTTPS scheme are accepted
  so TLS termination can live at the reverse proxy, but the raw HTTP origin
  must not be publicly reachable. Async processing then fetches unprocessed events,
  verifies current provider state through `domain.PaymentProvider.GetPayment`,
  checks amount/currency against the intent snapshot, applies the intent state
  machine and posts idempotent ledger top-ups only for verified successful
  captured payments through
  `billingservice.GrantWith(ctx, txBillingRepo, ...)` in the same transaction
  that marks `payment_events.processed_at`. The same process also runs a
  reconciliation loop for stale `provider_pending` / `waiting_for_user`
  provider-backed intents and applies the same verified state-machine/ledger
  path as webhooks. Reconciliation is the recovery path when a success/cancel
  webhook is lost; late or repeated webhooks become idempotent no-ops after the
  same ledger key has already been applied. If the user closes the provider
  payment page and YooKassa still reports `waiting_for_user`, the intent stays
  unpaid and no credits are granted until a later verified provider status
  changes it.
- Payment success must use an internal ledger idempotency key shaped like
  `topup:<provider>:<provider_payment_id>`. Provider webhook dedup keys stay
  separate and refund webhook dedup keys must include `provider_refund_id`.
- Late provider states such as `payment.canceled` must not roll a succeeded
  intent back to canceled/failed. Verified stale events are marked processed as
  no-op.
- Manual refunds are MVP full-refund operator actions. They require an
  `X-Idempotency-Key`, only operate on `succeeded` intents and refuse to call
  the money provider when the user's current credit balance cannot cover the
  purchased credits. They also scan the ledger from newest entries back to the
  exact `topup:<provider>:<provider_payment_id>` entry and refuse when any
  committed or pending negative movement exists after that top-up. This is a
  conservative MVP substitute for lot/FIFO attribution: if credits may have
  been used, the money refund is blocked. Refund debits and provider-failure
  compensation are ledger entries; balance is never mutated directly. If the
  provider refund call fails after the internal debit was recorded, the service
  posts an explicit compensating ledger adjustment, marks the refund failed, and
  emits refund rollback metrics. If compensation itself fails, the operator
  action returns an error and `payment_refunds_total{result="rollback_failed"}`
  is the alert path.
  Operator refund request bodies accept only `reason`; amount/partial/automatic
  fields are rejected instead of being ignored. Provider refund responses must
  match the full intent amount and currency, otherwise the internal refund debit
  is compensated and the refund is marked failed.
  Partial/automatic refunds remain blocked until lot/FIFO attribution can prove
  which top-up credits were spent.
- Payment metrics include `payments_created_total`,
  `payments_succeeded_total`, `payments_canceled_total`,
  `payment_webhooks_total`, `payment_webhook_security_denials_total`,
  `payment_webhook_processing_errors_total`, `payment_topups_total`,
  `payment_refunds_total` and `payment_reconciliation_mismatches`.
- Runtime config exposes `PAYMENT_PROVIDER=mock|yookassa` and YooKassa env
  placeholders. `PAYMENT_PROVIDER=yookassa` must fail closed without shop id,
  secret key and return URL.
- Partial refund attribution, automatic refund webhook balance reversal and live
  YooKassa smoke are follow-up work. Payment redirects themselves still must not
  grant credits.

Actual request flows:

```text
VK text bot:
VK Callback API -> /webhooks/vk -> internal/app/vkbot
  -> internal/adapter/inbound/vk
  -> commandrouter/joborchestrator/billingservice
  -> outbox/Redis Stream
  -> cmd/worker -> provider/artifact/moderation/delivery/billing capture
```


Where to add features:

- New VK bot command/menu behavior: start in `internal/adapter/inbound/vk` and
  related command/router/service tests. Only touch `internal/app/vkbot` when the
  command needs new wiring dependencies or feature flags.
- New business rule, price, balance, job transition, provider choice or
  moderation rule: implement it in backend core (`internal/domain`,
  `internal/service`, `internal/worker`, provider/storage adapters as
  appropriate), not in a surface module.

Provider API architecture:

- `internal/adapter/provider/*` implements the provider adapter contract:
  capabilities, estimate, submit, poll, cancel when supported, normalized
  `domain.ProviderErrorClass` errors, idempotent submit behavior where the
  adapter can guarantee it, and sanitized raw metadata.
- `internal/service/providermodels` is the central static provider/model
  registry. It owns public model IDs, provider model IDs, feature flags,
  readiness requirements, route specs, request limits, active/disabled pricing
  keys and static media contract classes. It stores config/env names only; it
  does not read env values and does not call providers.
- `internal/service/modelcatalog` resolves public website/VK model choices
  from the registry. Public catalogs expose public IDs and display constraints,
  not provider names, model codes or provider model IDs.
- `internal/service/videorouter` derives route specs from the registry and
  rejects client-supplied provider/model fields before paid submit.
- `internal/service/productcatalog` combines registry readiness metadata,
  backend config and `pricingcatalog` display estimates. Pricing remains
  backend-owned and fail-closed.
- `cmd/worker` builds default provider media contracts from
  `providermodels.ProviderMediaContracts` plus runtime media config. It still
  accepts validated `config.MediaProviderContracts` as an override/extension.
  Output aspect matching remains exact by default. The explicit
  `OutputMayRoundAspect` contract flag accepts verified raster rounding only
  within both 16 pixels on one axis and a symmetric 2.5% aspect deviation.
  It is enabled for eleven APIMart models with observed output evidence. MiniMax
  H3 Max uses an output-only exception for exactly 832x480 mapped to allowed
  16:9 instead of loosening the general tolerance. Input aspect admission,
  other output checks, moderation and billing are unchanged.
  See [output aspect rounding](VIDEO_GENERATION.md#output-aspect-rounding).

Add a provider:

1. Implement the adapter under `internal/adapter/provider/<provider>`.
2. Cover it with shared contract tests in
   `internal/adapter/provider/providertest`.
3. Normalize provider statuses and errors into domain types; keep
   provider-native response details inside the adapter.
4. Add readiness metadata to `providermodels` using env/config names only.
5. Wire construction only in `cmd/worker`; API/VK/website surfaces must remain
   provider-free.
6. Run provider tests and the provider security scans before enabling the
   provider.

Add a model or route:

1. Add model/route metadata in `internal/service/providermodels`.
2. Add pricing product keys in `pricingcatalog`, or disabled pricing keys when
   the route must remain fail-closed.
3. Let `modelcatalog`, `videorouter`, `productcatalog` and worker media
   contracts derive from the registry.
4. Add tests that prove public DTOs hide provider internals, unconfigured
   providers fail closed, and unsafe video media fields are rejected before
   submit.

Provider security gate:

```bash
go test ./internal/adapter/provider/... ./internal/worker ./internal/service/... ./cmd/api ./cmd/worker -count=1
go test ./... -count=1
git diff --check
rg -n "internal/adapter/provider" cmd/api internal/adapter/inbound internal/app -g "*.go"
rg -n "Authorization|Bearer |OPENAI_API_KEY|DEEPINFRA_API_KEY|APIMART_API_KEY|POYO_API_KEY|RUNWAYML_API_SECRET"
rg -n "provider_native_payload|raw provider|private artifact|prompt body|launch params"
```

Every `rg` match must be reviewed. Accept only env var names, placeholders,
fake test literals, adapter auth-header construction and sanitizer tests. Do
not commit secret values, prompt bodies, raw provider payloads or private media
URLs.

Forbidden shortcuts:

- Do not call providers from `internal/app/*`, `cmd/api`, VK inbound handlers or
  website API handlers.
- Do not mutate balances outside `billingservice` and ledger-backed storage.
- Do not trust frontend state for balance, pricing, job status, ownership,
  moderation or identity.
- Do not expose raw provider/model names to users when public UX requires the
  `ChatGPT` alias.
- Do not log launch params, prompt bodies, tokens, secrets, PII or private
  artifact URLs.

---

# 1. Главная идея архитектуры

Не должно быть такого:

```text
VK handler -> вызвать Kling/OpenAI/Gemini -> дождаться -> отправить пользователю
```

Это сломается на первом же видео/таймауте/429/рестарте сервера.

Правильная модель:

```text
VK Event
  -> Inbound Event
  -> Command
  -> Job
  -> Workflow
  -> Provider Task
  -> Artifact
  -> Delivery
  -> User Notification
```

То есть **любое действие пользователя превращается в Job**.

Текст — это короткий job.
Генерация фото — средний job.
Генерация видео через Kling/Veo/Runway/Pika/etc — долгий job.
Multi-step сценарий “сначала картинка, потом оживить картинку в видео, потом upscale” — это workflow из нескольких job/activity.

---

# 2. Почему архитектура должна быть именно такой

У тебя будут разные классы нейросетей:

```text
Text:
  - OpenAI
  - Gemini
  - Claude
  - Mistral
  - локальные LLM, если потом появятся

Image:
  - OpenAI image models
  - Gemini / Nano Banana
  - Midjourney-like API через посредников
  - Stable Diffusion / ComfyUI, если свой GPU

Video:
  - Kling
  - Veo
  - Runway
  - Pika
  - Luma
  - другие text-to-video / image-to-video сервисы

Audio:
  - TTS
  - STT
  - music generation
  - lip sync / voiceover

Post-processing:
  - upscale
  - watermark
  - resize/crop
  - transcode
  - compression
```

У провайдеров разные форматы API: OpenAI Responses API умеет работать с text/image inputs и создавать text/JSON outputs; OpenAI image generation доступна через Images API или Responses API; Google описывает Nano Banana как native image generation в Gemini API, где можно работать с текстом, изображениями, видео или их комбинацией; Kling в developer API имеет разделы для video workflows, включая Text-to-Video и Image-to-Video. Значит, тебе нужен **единый provider abstraction layer**, а не прямые вызовы из бизнес-логики. ([OpenAI Platform][1])

---

# 3. Максимальная схема системы

```text
                         -----------------------¬
                         ¦        VK User        ¦
                         L-----------T-----------
                                     ¦
                                     Ў
---------------------------------------------------------------¬
¦                         EDGE LAYER                            ¦
¦  CDN/WAF, TLS, rate limit by IP, bot protection, ingress logs  ¦
L------------------------------T--------------------------------
                               ¦
                               Ў
---------------------------------------------------------------¬
¦                    VK INBOUND GATEWAY                         ¦
¦  Callback API / Long Poll / VK event verification / idempotency¦
L------------------------------T--------------------------------
                               ¦
                               Ў
---------------------------------------------------------------¬
¦                    COMMAND ROUTER                             ¦
¦  parses message, attachments, buttons, commands, user state    ¦
L------------------------------T--------------------------------
                               ¦
                               Ў
---------------------------------------------------------------¬
¦                    JOB ORCHESTRATOR                           ¦
¦  creates jobs, validates quota, reserves credits, starts flow   ¦
L---------------T----------------------------T------------------
                ¦                            ¦
                Ў                            Ў
      --------------------¬        ---------------------¬
      ¦  WORKFLOW ENGINE   ¦        ¦   EVENT BUS / LOG   ¦
      ¦ Temporal / custom  ¦        ¦ Kafka / Redpanda    ¦
      L---------T----------        L----------T----------
                ¦                             ¦
                Ў                             Ў
---------------------------------------------------------------¬
¦                    WORKER POOLS                               ¦
¦  text workers / image workers / video workers / media workers  ¦
L---------------T----------------------T------------------------
                ¦                      ¦
                Ў                      Ў
---------------------------¬   --------------------------------¬
¦     PROVIDER GATEWAY      ¦   ¦       MEDIA PIPELINE           ¦
¦  OpenAI/Gemini/Kling/etc  ¦   ¦ download, scan, resize, ffmpeg ¦
L---------------T-----------   L---------------T----------------
                ¦                              ¦
                Ў                              Ў
---------------------------------------------------------------¬
¦                    STORAGE LAYER                              ¦
¦ Postgres, Redis, S3/MinIO, ClickHouse, Vector DB, audit logs   ¦
L------------------------------T--------------------------------
                               ¦
                               Ў
---------------------------------------------------------------¬
¦                    DELIVERY SERVICE                           ¦
¦  upload photo/video/doc to VK, messages.send, retry, status    ¦
L------------------------------T--------------------------------
                               ¦
                               Ў
                         ------------¬
                         ¦  VK User  ¦
                         L------------
```

---

# 4. Главные сервисы

## 4.1. Edge Gateway

Отвечает за внешний вход:

```text
- TLS
- reverse proxy
- request size limit
- базовый rate limit
- WAF
- IP allow/block rules
- health checks
- access logs
```

Стек:

```text
Cloudflare / Nginx / Traefik / Envoy
```

Для VK callback endpoint нужно быстро принимать запрос и не делать тяжёлую работу в HTTP handler. Это общий принцип webhook-архитектуры: например, OpenAI в своей документации по webhooks прямо рекомендует быстро отвечать 2xx и выносить нетривиальную обработку в background worker; также webhook-события могут ретраиться и иногда приходить дублями, поэтому нужна idempotency. ([OpenAI Platform][2])

---

## 4.2. VK Inbound Gateway

Это отдельный сервис/модуль, который знает только VK.

Задачи:

```text
- принять Callback API event;
- принять `message_new` и `message_event` для callback-кнопок меню;
- проверить group_id / secret / confirmation;
- сохранить raw event в inbound_events;
- создать idempotency key;
- быстро ответить VK;
- передать событие дальше в Command Router;
- не вызывать нейросети;
- не списывать деньги;
- не отправлять долгие ответы.
```

VK Callback API при первичной настройке требует подтверждение сервера, а для остальных событий обычно ожидается быстрый ответ `ok`; это поведение также описано в документации/SDK VK Callback API. ([packagist.org][3])

Пример ответственности:

```text
POST /webhooks/vk/{group_id}

1. Read raw body.
2. Validate source.
3. Parse event.
4. Save inbound event.
5. Enqueue event.
6. Return confirmation/ok.
```

---

## 4.3. Command Router

Он превращает сообщение пользователя в команду.

Примеры команд:

```text
/text.ask
/image.generate
/image.edit
/video.generate
/video.image_to_video
/video.extend
/audio.tts
/balance
/cancel
/status
/help
```

Он решает:

```text
- что хотел пользователь;
- есть ли вложения;
- какой режим выбран;
- какой provider/model нужен;
- нужно ли уточнение;
- можно ли запускать задачу;
- нужно ли показать меню/кнопки.
```

Важно: Command Router **не вызывает AI API напрямую**. Он создаёт нормализованный `Command`.

---

## 4.4. User / Identity Service

Browser account integration (2026-10-04): websession owns cookie/Origin/CSRF authentication for login, recovery, identity linking and session management. The shared account adapter exposes narrow internal action/recovery entrypoints; browser token-returning routes remain excluded. accountoauth owns external authorization-code exchange and verified assertions. Redis stores browser-bound, one-use OAuth transactions with a 10-minute TTL. OIDC checks nonce and provider-scoped JWKS material. Credentials remain server-side; UI availability comes from /web/v1/auth/methods. Configuration: docs/runbooks/BROWSER_ACCOUNT.md.
Yandex browser login uses confidential authorization code + PKCE S256 and the same one-use browser/account binding. The adapter checks the authenticated profile's client_id, reduces its stable case-sensitive id to a verified Account Layer assertion, and discards the token. Both server credentials and HTTPS are required to advertise Yandex and count it in last-login guards. Migration 000058 extends only identity/audit provider constraints; downgrade refuses existing Yandex records without deleting data. Setup and real-login verification: [browser account runbook](runbooks/BROWSER_ACCOUNT.md#yandex-id-browser-setup).

Target account identity architecture is defined in `docs/ACCOUNT_IDENTITY_CONTRACT.md`. `account_id` is the future canonical owner of billing, jobs, artifacts, conversations and referrals. `vk_user_id`, Telegram ID, email, phone, Google, Apple and password credentials are identity bindings only. Current implementation is in VK compatibility mode: `IdentityResolver` is wired through SharedCore and both VK Bot and VK Mini App resolve verified VK identities through it. Business storage now has additive account ownership columns for jobs, payments, artifacts, conversations, referrals and billing ledger surfaces, while repository reads/writes remain compatible with legacy `user_id` during the rollout.

Хранит пользователей VK и их состояние.

```text
users:
  id
  vk_user_id
  first_seen_at
  last_seen_at
  status
  locale
  timezone
  risk_level
  created_at

vk_conversations:
  id
  vk_peer_id
  user_id
  last_message_id
  current_mode
  current_scene
  created_at
```

Зачем:

```text
- баланс;
- лимиты;
- история;
- подписка;
- бан;
- антиспам;
- настройки качества;
- выбранная нейросеть по умолчанию.
```

---

## 4.5. Conversation Service

Отвечает за контекст диалога.

Для текстовых моделей это важно:

```text
- хранить историю;
- резать историю по токенам;
- делать summary;
- хранить system prompt;
- хранить mode/persona;
- отделять личные диалоги от групповых чатов.
```

Хранилища:

```text
Postgres:
  canonical history

Redis:
  hot context cache

Vector DB / pgvector:
  long-term memory / retrieval, если нужно
```

---

## 4.6. Prompt Service

Не надо хранить промпты прямо в коде.

Нужен отдельный слой:

```text
prompt_templates:
  id
  code
  version
  modality
  system_prompt
  user_prompt_template
  provider_specific_params
  safety_rules
  created_at

prompt_runs:
  id
  job_id
  template_id
  template_version
  final_prompt
  variables_json
  created_at
```

Зачем:

```text
- A/B тесты промптов;
- версионирование;
- откат;
- разные промпты для OpenAI/Gemini/Kling;
- аудит, почему результат был таким;
- настройка без переписывания кода.
```

---

## 4.7. Model Catalog Service

Это очень важный компонент для агрегатора.

Он хранит не “OpenAI/Gemini/Kling” как строки в коде, а полноценный каталог моделей и возможностей.

```text
providers:
  id
  code              -- openai, google, kling, runway
  display_name
  status            -- active, degraded, disabled
  base_url
  auth_type
  created_at

models:
  id
  provider_id
  code              -- gpt-5.5, gemini-3.1-flash-image, kling-v2...
  display_name
  modality          -- text, image, video, audio
  operation         -- generate, edit, image_to_video, upscale
  status
  quality_tier
  latency_tier
  created_at

model_capabilities:
  model_id
  supports_text_input
  supports_image_input
  supports_video_input
  supports_audio_input
  supports_text_output
  supports_image_output
  supports_video_output
  max_prompt_chars
  max_images
  supported_aspect_ratios
  max_duration_sec
  supports_negative_prompt
  supports_seed
  supports_webhook
  supports_polling
```

Почему это нужно: Google, например, описывает несколько Nano Banana моделей с разным назначением: `gemini-3.1-flash-image` как high-efficiency модель, `gemini-3-pro-image` как professional asset production, и `gemini-2.5-flash-image` как speed/efficiency вариант; такую разницу нельзя нормально поддерживать строками в коде. ([Google AI for Developers][4])

---

## 4.8. Job Orchestrator

Это центр системы.

Он делает:

```text
- создаёт job;
- валидирует пользователя;
- проверяет баланс;
- резервирует кредиты;
- выбирает workflow;
- ставит задачу в очередь;
- меняет статусы;
- публикует события;
- обрабатывает cancel/status/retry;
- гарантирует idempotency.
```

Пример job:

```text
jobs:
  id
  user_id
  vk_peer_id
  command_id
  operation_type       -- text_generate, image_generate, image_edit, video_generate
  modality             -- text, image, video, audio
  provider_id
  model_id
  status
  priority
  idempotency_key
  correlation_id
  input_artifact_ids
  output_artifact_ids
  cost_estimate
  cost_reserved
  cost_captured
  error_code
  error_message
  created_at
  updated_at
  expires_at
```

Статусы:

```text
received
validated
rejected
awaiting_payment
credits_reserved
queued
dispatching_provider
provider_submitted
provider_pending
provider_processing
provider_succeeded
provider_failed
postprocessing
result_ready
delivering
succeeded
failed_retryable
failed_terminal
cancelled
expired
refunded
```

---

## 4.9. Workflow Engine

Для максимальной архитектуры я бы использовал **Temporal** или аналогичный workflow engine.

Почему: видео-задачи могут жить минуты, десятки минут, иногда дольше. Там есть много шагов:

```text
1. скачать входное изображение;
2. проверить безопасность;
3. подготовить prompt;
4. зарезервировать деньги;
5. отправить задачу в Kling;
6. сохранить provider_task_id;
7. ждать webhook или polling;
8. скачать видео;
9. проверить файл;
10. перекодировать;
11. загрузить в VK;
12. отправить сообщение;
13. списать деньги;
14. записать аналитику.
```

Если сервер упал на шаге 7 или 10, процесс должен продолжиться, а не потеряться. Temporal описывает workflow execution как durable/reliable/scalable function execution, а retry policy — как настройки повторов после ошибок в workflow/activity. ([Temporal Docs][5])

Для Codex это тоже удобно: можно давать ему конкретные workflow:

```text
Implement ImageGenerationWorkflow
Implement VideoGenerationWorkflow
Implement ProviderPollingWorkflow
Implement DeliveryWorkflow
Implement BillingReservationWorkflow
```

---

## 4.10. Provider Gateway

Это слой, который изолирует весь проект от хаоса внешних AI API.

```text
Provider Gateway
  +-- openai_adapter
  +-- google_gemini_adapter
  +-- kling_adapter
  +-- runway_adapter
  +-- pika_adapter
  +-- local_comfyui_adapter
  L-- mock_provider_adapter
```

Бизнес-логика не должна знать, как именно Kling принимает `image_url`, как Gemini возвращает inline image bytes, как OpenAI отдаёт output item, или как конкретный провайдер называет статус.

Внутри проекта должен быть единый контракт.

Пример Go-интерфейса:

```go
type Provider interface {
    Name() ProviderName
    Capabilities(ctx context.Context) ([]Capability, error)

    Estimate(ctx context.Context, req ProviderRequest) (CostEstimate, error)

    Submit(ctx context.Context, req ProviderRequest) (ProviderTask, error)
    Poll(ctx context.Context, task ProviderTaskRef) (ProviderTaskStatus, error)
    Cancel(ctx context.Context, task ProviderTaskRef) error
}
```

Для webhook-провайдеров:

```go
type WebhookProvider interface {
    Provider
    VerifyWebhook(ctx context.Context, headers http.Header, body []byte) error
    ParseWebhook(ctx context.Context, body []byte) (ProviderWebhookEvent, error)
}
```

---

# 5. Provider Gateway должен уметь не просто “вызвать API”

Его реальные обязанности:

```text
- нормализация request/response;
- provider-specific auth;
- provider-specific retry;
- provider-specific rate limits;
- circuit breaker;
- timeout policy;
- fallback policy;
- cost estimation;
- idempotency;
- polling;
- webhook verification;
- download output artifacts;
- provider health tracking;
- mapping provider error -> internal error.
```

OpenAI rate limits, например, могут считаться по RPM, RPD, TPM, TPD, IPM и другим метрикам, а также различаться по модели и проекту; поэтому лимиты нельзя размазать по worker’ам, их надо централизовать в Provider Gateway/Rate Limit Service. ([OpenAI Platform][6])

---

# 6. Provider Router

Отдельный компонент, который выбирает, куда отправить задачу.

Вход:

```text
operation_type: video_generate
input: text + image
user_tier: pro
quality: high
latency_preference: normal
budget_limit: 100 credits
aspect_ratio: 9:16
duration: 10 sec
provider_preference: auto
```

Выход:

```text
provider: kling
model: kling-video-pro
fallbacks:
  1. runway
  2. pika
  3. google_veo
```

Факторы выбора:

```text
- поддерживает ли модель нужную операцию;
- цена;
- ожидаемая latency;
- текущие rate limits;
- provider health;
- качество;
- user tier;
- региональные ограничения;
- доступность webhook/polling;
- лимит длительности видео;
- лимит aspect ratio;
- лимит входных изображений.
```

Важно: fallback должен быть **явным**. Если пользователь выбрал именно Kling, ты не должен молча отправлять в другую модель. Если пользователь выбрал “авто”, можно делать fallback.

---

# 7. Media Pipeline

Это отдельная подсистема, потому что фото/видео быстро становятся самой тяжёлой частью.

```text
Media Pipeline
  +-- media_ingest_worker
  +-- media_scan_worker
  +-- image_preprocess_worker
  +-- video_preprocess_worker
  +-- media_transcode_worker
  +-- thumbnail_worker
  +-- artifact_packager_worker
  L-- vk_upload_worker
```

## Что делает Media Pipeline

```text
- скачать вложение из VK;
- проверить MIME type;
- проверить размер;
- вычислить sha256;
- сохранить оригинал в S3/MinIO;
- сделать preview/thumbnail;
- удалить EXIF, если нужно;
- привести картинку к требованиям provider API;
- скачать результат от provider;
- перекодировать видео через ffmpeg;
- сделать fallback-формат;
- подготовить файл для VK;
- сохранить artifact metadata.
```

Текущий backend foundation хранит только безопасные media facts:
`size_bytes`, `duration_ms`, `width`, `height`, `codec`, `container`,
`bitrate_bps`, `probe_status`. Нельзя сохранять raw ffprobe output, private
storage paths, provider payloads, prompts или PII в artifact metadata.
`cmd/worker` выполняет ffprobe-проверку generated video artifacts перед
delivery/capture, если `MEDIA_PIPELINE_ENABLED=true`, затем создает bounded
MP4/H.264 `vk_video` variant через ffmpeg, повторно probes variant и delivery
загружает в VK именно этот variant. В production без media pipeline video jobs
fail-closed; в local/dev при выключенном pipeline video artifacts помечаются
`probe_status=skipped`.

Таблицы:

```text
artifacts:
  id
  owner_user_id
  job_id
  kind                 -- input, output, intermediate
  media_type           -- image, video, audio, text, document
  mime_type
  storage_bucket
  storage_key
  public_url
  sha256
  size_bytes
  width
  height
  duration_ms
  codec
  container
  bitrate_bps
  probe_status        -- unknown, pending, passed, failed, skipped
  status
  created_at

artifact_variants:
  id
  artifact_id
  variant_type         -- original, preview, vk_photo, vk_doc, vk_video, thumbnail
  storage_key
  mime_type
  size_bytes
  width
  height
  duration_ms
  codec
  container
  bitrate_bps
  probe_status
```

---

# 8. VK Delivery Service

Это отдельный сервис, который знает, как правильно доставить результат во ВКонтакте.

VK `messages.send` имеет `random_id`, который используется как уникальный идентификатор, чтобы избежать повторной отправки сообщения; также VK attachment передаётся отдельным параметром. Для фото в личное сообщение VK использует цепочку `photos.getMessagesUploadServer` > upload > `photos.saveMessagesPhoto`. Для доставки сгенерированного mp4 есть два режима. `VK_VIDEO_DELIVERY_MODE=doc` использует цепочку `docs.getMessagesUploadServer` > upload `file` > `docs.save` и отправляет результат как `doc...` attachment через community token (`VK_ACCESS_TOKEN`). `VK_VIDEO_DELIVERY_MODE=video` использует `video.save` через отдельный user token (`VK_VIDEO_ACCESS_TOKEN`) и отправляет `video...` attachment, который VK отображает в диалоге встроенным плеером. Group-token не подходит для `video.save`, поэтому режим `video` требует user token с правом `video`; если задан `VK_VIDEO_UPLOAD_GROUP_ID`, владелец user token должен иметь права загрузки видео в этом сообществе. ([GitHub][7])

Delivery Service делает:

```text
- отправить "принял задачу";
- отправить "генерация началась";
- отправить "ещё работаю";
- загрузить фото как VK photo attachment;
- загрузить видео как VK video или document;
- отправить файл;
- редактировать product/control сообщения меню через VK `messages.edit`, если UX требует менять активное меню вместо отправки нового сообщения;
- подтверждать callback-кнопки через VK `messages.sendMessageEventAnswer`, чтобы клиент не оставлял кнопку в состоянии загрузки;
- обработать ошибки VK;
- не отправить дубль;
- сохранить delivery status.
```

Таблицы:

```text
deliveries:
  id
  job_id
  user_id
  vk_peer_id
  type              -- message, photo, video, doc
  status            -- pending, uploading, sent, failed, retrying
  vk_random_id
  vk_message_id
  attachment
  error_code
  created_at
  updated_at

vk_uploads:
  id
  artifact_id
  delivery_id
  upload_type       -- photo_message, doc_message, video
  status
  upload_server_url_hash
  vk_owner_id
  vk_media_id
  vk_access_key
  attachment_string
```

---

# 9. Очереди и event bus

Для максимальной архитектуры я бы разделил **task queues** и **event log**.

## Task queues

Для задач, которые надо выполнить:

```text
queue.text.generate
queue.image.generate
queue.image.edit
queue.video.generate
queue.video.poll
queue.media.preprocess
queue.media.transcode
queue.vk.delivery
queue.billing.capture
queue.billing.refund
queue.moderation.input
queue.moderation.output
```

## Event bus

Для событий системы:

```text
event.inbound.received
event.command.created
event.job.created
event.job.status_changed
event.provider.task_submitted
event.provider.task_completed
event.artifact.created
event.delivery.sent
event.billing.reserved
event.billing.captured
event.billing.refunded
event.moderation.rejected
event.provider.rate_limited
event.job.failed
```

Практичный production-вариант:

```text
Temporal:
  long-running workflows

Kafka / Redpanda:
  event log, analytics, audit, async projections

Redis:
  cache, rate limit, short locks

RabbitMQ / NATS JetStream:
  можно использовать как task queue, если не хочешь все задачи тащить через Kafka
```

Kafka официально поддерживает репликацию данных по partition/topic, а типичный production replication factor часто равен 3; Redis Streams поддерживает consumer groups; RabbitMQ имеет Dead Letter Exchange для сообщений, которые нельзя обработать. Это всё применимо к твоей системе, потому что AI-задачи будут падать, ретраиться и иногда уходить в DLQ. ([Apache Kafka][8])

---

# 10. Почему нельзя делать одну очередь на всё

Плохая схема:

```text
queue.jobs
```

Проблема:

```text
- video job может висеть 10 минут;
- text job должен отвечать быстро;
- image job средний;
- delivery job зависит от VK;
- polling job зависит от provider;
- transcode job грузит CPU;
- billing job должен быть строгим и быстрым.
```

Правильнее:

```text
text workers:
  много, быстрые, низкая latency

image workers:
  среднее количество, controlled concurrency

video workers:
  мало, дорогие, долгие, строгие лимиты

poller workers:
  отдельный пул, не блокирует generation workers

media workers:
  CPU-heavy, autoscale по queue depth

delivery workers:
  отдельные лимиты под VK API
```

---

# 11. Billing / Credits / Ledger

Для такого сервиса биллинг нельзя делать полем `balance` и `balance -= 10`.

Нужен ledger.

```text
credit_accounts:
  id
  user_id
  currency          -- credits, rub, stars, internal
  balance_cached
  created_at

ledger_entries:
  id
  account_id
  job_id
  type              -- topup, reserve, capture, release, refund, adjustment
  amount
  status            -- pending, committed, cancelled
  idempotency_key
  reason
  created_at

credit_reservations:
  id
  account_id
  job_id
  amount
  status            -- reserved, captured, released, expired
  expires_at
  created_at
```

Правильный flow:

```text
1. Estimate cost.
2. Reserve credits.
3. Start job.
4. If success -> capture.
5. If provider failed before useful output -> release/refund.
6. If partial result -> capture partial or refund by policy.
```

Пример:

```text
User asks video generation.
Estimated cost: 80 credits.
System reserves 80.
Kling returns success.
System captures 80.
Delivery fails temporarily.
No refund yet, because artifact exists.
VK delivery retries.
```

---

# 12. Pricing Service

Цены не должны быть захардкожены.

```text
pricing_rules:
  id
  provider_id
  model_id
  operation_type
  user_tier
  base_price_credits
  per_second_credits
  per_image_credits
  per_token_credits
  markup_percent
  active_from
  active_to
```

Нужно учитывать:

```text
- себестоимость provider API;
- retry cost;
- failed task policy;
- cashback/refund;
- разные тарифы пользователей;
- premium queue;
- скидки;
- бесплатные лимиты;
- лимит дневных генераций.
```

---

# 13. Rate Limit Service

Должны быть разные лимиты.

```text
User limits:
  - запросов в минуту;
  - генераций фото в день;
  - генераций видео в день;
  - одновременных активных job;
  - максимальная длительность видео.

Provider limits:
  - RPM;
  - TPM;
  - IPM;
  - concurrent jobs;
  - daily spend cap;
  - per-model cap.

VK limits:
  - messages send rate;
  - upload rate;
  - anti-spam delay.

System limits:
  - queue depth;
  - CPU transcode slots;
  - storage bandwidth;
  - total daily spend.
```

Таблицы:

```text
rate_limit_buckets:
  key
  limit_type
  capacity
  refill_rate
  current_tokens
  updated_at

provider_limit_state:
  provider_id
  model_id
  rpm_remaining
  tpm_remaining
  ipm_remaining
  reset_at
  observed_at
```

---

# 14. Moderation / Safety Service

Для VK-агрегатора это обязательно, особенно если будут фото/видео.

Нужно проверять:

```text
Input:
  - текст пользователя;
  - прикреплённые фото;
  - прикреплённые видео;
  - ссылки;
  - prompt injection;
  - запрещённый контент;
  - попытки deepfake/NSFW/несовершеннолетние/обман.

Output:
  - сгенерированное изображение;
  - сгенерированное видео;
  - текстовый ответ;
  - metadata provider-а;
  - watermark/labeling, если требуется.
```

Результаты:

```text
moderation_results:
  id
  job_id
  artifact_id
  stage             -- input, output
  decision          -- allow, block, review, sanitize
  categories_json
  provider
  raw_response_json
  created_at
```

Инвариант: **ничего не отправлять пользователю, пока output moderation не прошёл.**

---

# 15. Admin Panel

Без админки ты не сможешь нормально управлять системой.

Нужны разделы:

```text
Users:
  - баланс;
  - история job;
  - бан/разбан;
  - риск;
  - лимиты.

Jobs:
  - статус;
  - provider task id;
  - attempts;
  - input/output artifacts;
  - retry/cancel/refund.

Providers:
  - health;
  - latency;
  - error rate;
  - spend;
  - лимиты;
  - включить/выключить модель.

Billing:
  - ledger;
  - refunds;
  - manual adjustments.

Prompts:
  - версии;
  - A/B tests;
  - откат.

Moderation:
  - rejected jobs;
  - manual review;
  - audit trail.

System:
  - queues;
  - DLQ;
  - feature flags;
  - incident mode.
```

---

# 16. Observability

Production без observability — это слепой проект.

Нужны:

```text
Logs:
  - structured JSON logs;
  - correlation_id;
  - job_id;
  - user_id hash, не raw PII;
  - provider;
  - model;
  - status;
  - error_code.

Metrics:
  - requests per second;
  - job latency by modality;
  - provider latency;
  - provider error rate;
  - queue depth;
  - active jobs;
  - spend per provider;
  - delivery failures;
  - moderation reject rate;
  - billing mismatch count.

Tracing:
  - VK inbound -> job -> provider -> artifact -> delivery;
  - trace_id в каждом сервисе;
  - spans на внешние API вызовы.

Alerts:
  - provider error rate > threshold;
  - queue depth growing;
  - VK delivery failures;
  - billing capture failed;
  - artifact download failed;
  - DLQ not empty;
  - daily spend cap near limit.
```

Current production observability minimum:

```text
Health/readiness:
  - cmd/api: /health, /healthz, private /metrics;
  - cmd/worker: /healthz, private /metrics;
  - cmd/provider-webhook: /health, /readyz, /healthz, private /metrics.

Visible failures:
  - worker down -> WorkerDown / WorkerReadinessDegraded;
  - YooKassa webhook not processed -> ProviderWebhookDown,
    ProviderWebhookReadinessDegraded, PaymentWebhookBacklog;
  - Postgres/Redis unavailable -> API readiness degraded, exporter alerts;
  - jobs accumulating -> queue depth/oldest age metrics and DLQ alerts.

Security:
  - public /metrics is blocked by reverse proxy;
  - PublicMetricsExposed alerts if a public metrics route returns 2xx;
  - logs and dashboards must not expose secrets, prompts, raw provider payloads,
    private artifact URLs or raw payment payloads.
```

OpenTelemetry — vendor-neutral observability framework для traces/metrics/logs, Prometheus хранит метрики как time series с labels, а Kubernetes HPA может масштабировать workload по CPU/memory/custom metrics. Это хорошо ложится на твою задачу: worker’ы можно масштабировать по queue depth и provider backpressure, а не только по CPU. ([OpenTelemetry][9])

---

# 17. Storage Layer

## Postgres

Главная транзакционная база:

```text
- users
- conversations
- commands
- jobs
- job_attempts
- provider_tasks
- artifacts metadata
- billing ledger
- deliveries
- moderation results
- outbox events
- idempotency keys
```

## Redis

```text
- cache;
- rate limit buckets;
- short locks;
- hot job status;
- session state;
- temporary provider limit state.
```

## S3 / MinIO

```text
- original user images;
- generated images;
- generated videos;
- thumbnails;
- intermediate files;
- provider raw outputs;
- exports.
```

## Kafka / Redpanda

```text
- immutable event log;
- analytics events;
- projections;
- audit stream;
- async integrations.
```

## ClickHouse

```text
- analytics;
- cost reports;
- provider performance;
- user behavior;
- funnel analysis;
- latency reports.
```

## OpenSearch / Loki

```text
- logs search;
- incident debugging;
- error aggregation.
```

## Vector DB / pgvector

```text
- long-term memory;
- semantic search over user history;
- prompt examples;
- generated asset search.
```

---

# 18. Idempotency

Это один из главных production-инвариантов.

Ты должен ожидать, что:

```text
- VK пришлёт событие повторно;
- пользователь нажмёт кнопку два раза;
- provider webhook придёт два раза;
- worker упадёт после вызова provider API, но до записи в БД;
- delivery отправит сообщение, но не успеет сохранить статус;
- retry создаст повторную попытку.
```

Поэтому нужны idempotency keys.

```text
idempotency_keys:
  key
  scope             -- inbound_event, job_create, provider_submit, vk_delivery
  resource_type
  resource_id
  status
  created_at
  expires_at
```

Примеры ключей:

```text
vk_event:{group_id}:{event_id}
job:{user_id}:{message_id}:{command_hash}
provider_submit:{job_id}:{attempt_no}
vk_delivery:{job_id}:{delivery_type}
billing_capture:{job_id}:{reservation_id}
```

Инвариант: **любая внешняя операция должна быть безопасна при повторе.**

---

# 19. Outbox / Inbox pattern

Для серьёзного backend это обязательно.

Проблема:

```text
1. Ты записал job в Postgres.
2. Потом хотел отправить event в Kafka.
3. Между этими действиями сервис упал.
4. Job есть, event потерян.
```

Решение:

```text
В одной транзакции:
  - записать job;
  - записать outbox_event.

Потом отдельный publisher:
  - читает outbox_events;
  - публикует в Kafka/queue;
  - помечает published.
```

Таблица:

```text
outbox_events:
  id
  aggregate_type
  aggregate_id
  event_type
  payload_json
  status
  attempts
  next_attempt_at
  created_at
  published_at
```

Для входящих webhook/provider events — `inbox_events`, чтобы дедуплицировать вход.

---

# 20. Видео workflow на примере Kling

Kling-like video flow:

```text
User sends:
  "Сделай видео: девушка идёт по ночному Токио, 9:16, 10 секунд"

System:
  1. VK Inbound Gateway сохраняет сообщение.
  2. Command Router определяет video_generate.
  3. Job Orchestrator создаёт job.
  4. Billing резервирует credits.
  5. Provider Router выбирает Kling.
  6. Workflow запускает VideoGenerationWorkflow.
  7. Provider Gateway отправляет task в Kling.
  8. Сохраняется provider_task_id.
  9. Poller/Webhook Receiver ждёт завершения.
  10. Media Pipeline скачивает video artifact.
  11. Output moderation проверяет результат.
  12. Transcode worker готовит формат для VK.
  13. VK Delivery загружает видео/документ.
  14. Billing capture.
  15. User получает результат.
```

Kling developer API документирует отдельные video generation направления, включая Text-to-Video и Image-to-Video, поэтому для таких провайдеров нужно проектировать именно асинхронный provider task lifecycle, а не обычный request/response. ([kling.ai][10])

---

# 21. Text workflow

Текст можно делать быстрее, но я всё равно рекомендую приводить его к job-модели.

```text
User:
  "Напиши пост для VK"

Flow:
  1. inbound event
  2. command: text_generate
  3. job created
  4. credits reserved
  5. text worker calls provider
  6. result saved
  7. delivery sends text
  8. billing capture
```

Можно добавить fast path:

```text
Если задача дешёвая и быстрая:
  - handler создаёт job;
  - worker берёт почти мгновенно;
  - пользователь видит ответ через 1-5 секунд.
```

Но даже fast path не должен обходить:

```text
- idempotency;
- billing;
- logs;
- moderation;
- job status.
```

---

# 22. Image workflow

```text
User sends:
  "Сделай фото в стиле luxury ad"

Flow:
  1. Save inbound event.
  2. Parse command.
  3. Create image_generate job.
  4. Reserve credits.
  5. Build prompt from template.
  6. Choose provider/model.
  7. Submit to provider.
  8. Receive image bytes/url.
  9. Save artifact to S3.
  10. Moderate output.
  11. Prepare VK photo variant.
  12. Upload via VK photo message upload.
  13. Send message with attachment.
  14. Capture credits.
```

Для Gemini/Nano Banana важно, что ответ может содержать как текстовые части, так и inline image data; в Google docs для Go-примера результат проходит по `Content.Parts`, где часть может быть `Text` или `InlineData`. Это ещё один аргумент за нормализованный artifact layer. ([Google AI for Developers][4])

---

# 23. Multi-stage workflow

Пример сложного продукта:

```text
"Сделай аватар, потом оживи его в видео, потом добавь музыку"
```

Workflow:

```text
ImageGenerationWorkflow
  -> ImageModerationActivity
  -> ImageUpscaleActivity
  -> ImageToVideoWorkflow
  -> VideoModerationActivity
  -> AudioGenerationActivity
  -> MuxAudioVideoActivity
  -> DeliveryWorkflow
```

В БД это не один job, а дерево:

```text
workflow_runs:
  id
  root_job_id
  status
  current_step
  created_at

jobs:
  image job
  upscale job
  video job
  audio job
  mux job
  delivery job
```

---

# 24. Provider errors

Нужно сразу сделать нормальную классификацию ошибок.

```text
provider_error_classes:
  - rate_limited
  - auth_failed
  - insufficient_provider_balance
  - invalid_request
  - content_rejected
  - provider_overloaded
  - provider_timeout
  - provider_internal_error
  - task_not_found
  - output_download_failed
  - unsupported_capability
```

Retry policy:

```text
rate_limited:
  retry with backoff, respect reset time

provider_overloaded:
  retry or fallback

invalid_request:
  no retry, mark failed_terminal

content_rejected:
  no retry, maybe refund by policy

provider_timeout:
  poll again or retry submit only if idempotency safe

auth_failed:
  disable provider key, alert

insufficient_provider_balance:
  disable provider account, alert finance
```

---

# 25. Circuit Breaker

Provider Gateway должен временно отключать провайдера, если он деградирует.

```text
provider_health:
  provider_id
  model_id
  status              -- healthy, degraded, open_circuit, disabled
  error_rate_5m
  p95_latency_5m
  rate_limit_state
  last_success_at
  last_failure_at
```

Правило:

```text
Если Kling даёт 50% ошибок за 5 минут:
  - перевести модель в degraded;
  - новые auto jobs отправлять в fallback;
  - exact-provider jobs ставить в очередь или показывать пользователю предупреждение;
  - alert в Telegram/Slack.
```

---

# 26. Security

Обязательные компоненты:

```text
- secrets manager;
- API keys только в env/secret storage;
- запрет логирования provider keys;
- raw webhook body сохранять аккуратно;
- signature verification для provider webhooks;
- idempotency для webhook-id;
- RBAC для админки;
- audit log для ручных действий;
- PII minimization;
- encryption at rest для чувствительных данных;
- signed URLs для S3;
- malware scan для входящих файлов;
- лимит размера upload;
- content-type sniffing, не верить MIME из запроса;
- SSRF защита при скачивании URL от provider;
- egress allowlist для provider domains.
```

OpenAI webhooks используют signing secret и заголовки для проверки происхождения запроса; в документации также указано, что webhook endpoint должен дедуплицировать возможные дубликаты по `webhook-id`. Это хороший шаблон и для любых других provider webhooks. ([OpenAI Platform][2])

---

# 27. Deployment architecture

Максимальный production вариант:

```text
Kubernetes cluster

Namespaces:
  prod
  staging
  monitoring
  data
  security

Deployments:
  api-gateway
  vk-inbound-gateway
  command-router
  job-orchestrator
  provider-gateway
  provider-webhook-receiver
  text-worker
  image-worker
  video-worker
  poller-worker
  media-worker
  delivery-worker
  billing-worker
  admin-api
  admin-frontend

Stateful:
  Postgres cluster
  Redis cluster
  Kafka/Redpanda
  Temporal
  MinIO/S3 external
  ClickHouse
  Prometheus
  Grafana
  Loki/OpenSearch
```

Scaling:

```text
api-gateway:
  scale by RPS

vk-inbound-gateway:
  scale by inbound events/sec

text-worker:
  scale by queue.text.generate depth

image-worker:
  scale by queue.image.generate depth and provider limits

video-worker:
  scale by active video jobs and provider concurrency

media-worker:
  scale by CPU and queue.media.transcode depth

delivery-worker:
  scale by queue.vk.delivery depth and VK rate limits
```

---

# 28. Репозиторий для Codex

Я бы делал monorepo на Go.

```text
ai-vk-aggregator/
  AGENTS.md
  README.md
  Makefile
  docker-compose.yml
  go.mod
  go.sum

  cmd/
    api/
    vk-inbound/
    worker/
    provider-webhook/
    admin-api/
    migrate/

  internal/
    app/
      api/
      worker/
      admin/

    domain/
      user/
      conversation/
      command/
      job/
      workflow/
      provider/
      artifact/
      billing/
      moderation/
      delivery/

    service/
      commandrouter/
      joborchestrator/
      providerrouting/
      billingservice/
      moderationservice/
      deliveryservice/
      mediaservice/

    adapter/
      inbound/
        vk/
      provider/
        openai/
        google/
        kling/
        mock/
      storage/
        postgres/
        redis/
        s3/
      queue/
        kafka/
        rabbitmq/
        nats/
      workflow/
        temporal/
      delivery/
        vk/

    platform/
      config/
      logger/
      metrics/
      tracing/
      errors/
      idempotency/
      outbox/
      ratelimit/
      security/

  migrations/
    001_init.sql
    002_jobs.sql
    003_billing.sql
    004_artifacts.sql

  api/
    openapi.yaml
    asyncapi.yaml

  docs/
    architecture.md
    adr/
      0001-use-go.md
      0002-use-postgres.md
      0003-use-temporal.md
      0004-provider-abstraction.md
      0005-billing-ledger.md

  deployments/
    docker/
    k8s/
    helm/

  test/
    integration/
    fixtures/
```

---

# 29. AGENTS.md для Codex

Codex нужно сразу ограничить архитектурными правилами. OpenAI в своих рекомендациях по Codex прямо советует давать задаче цель, контекст, ограничения и критерий готовности; для повторяемых правил используется `AGENTS.md`, куда стоит записывать layout, команды сборки/тестов, conventions и definition of done. ([OpenAI Разработчики][11])

Пример `AGENTS.md` для этого проекта:

```md
# AGENTS.md

## Project

This repository is a Go backend for a VK AI aggregator.
The system is an AI job processing platform, not a simple chatbot.

## Architecture rules

- Do not call AI providers directly from VK handlers.
- All user requests must become Jobs.
- All external inbound events must be idempotent.
- All provider calls must go through internal/adapter/provider.
- All VK API calls must go through internal/adapter/delivery/vk.
- Billing must use ledger entries and reservations; never mutate balance directly without ledger.
- Media files must be stored as Artifacts before delivery.
- Workers must be safe to retry.
- Provider adapters must not know about VK delivery or billing.
- Delivery service must not know provider-specific API details.
- Use context.Context for request-scoped cancellation and timeouts.
- Do not log secrets, tokens, raw provider keys, or full PII.

## Commands

- Run tests: go test ./...
- Run lint: golangci-lint run
- Format: gofmt -w .
- Run migrations locally: go run ./cmd/migrate up
- Run local stack: docker compose up -d

## Done means

- Code compiles.
- Tests pass.
- Public behavior is covered by tests.
- New DB changes include migrations.
- New provider adapters include mock tests.
- New workers are idempotent and retry-safe.
```

Codex также умеет читать `AGENTS.md` из глобального и project scope, а более близкие к текущей директории инструкции имеют больший приоритет; это удобно, если ты хочешь отдельные правила для `provider/kling`, `billing` или `delivery/vk`. ([OpenAI Разработчики][12])

---

# 30. Как дробить задачи для Codex

Не давай Codex задачу:

```text
Сделай мне весь агрегатор нейросетей.
```

Это плохой prompt.

Давай так:

```text
Задача 1:
Создай domain-модели Job, JobStatus, Artifact, ProviderTask.
Не подключай внешние API. Добавь unit tests.

Задача 2:
Реализуй Postgres repository для Job.
Используй транзакции. Добавь миграцию. Добавь integration tests.

Задача 3:
Реализуй idempotency service.
Нужны методы GetOrCreate, MarkCompleted, MarkFailed.

Задача 4:
Реализуй provider interface и mock provider.
Никаких OpenAI/Kling пока.

Задача 5:
Реализуй JobOrchestrator.CreateJob:
- validate command
- reserve credits через интерфейс Billing
- create job
- write outbox event
- return job id

Задача 6:
Реализуй VK inbound handler:
- parse raw event
- validate group
- save inbound event
- enqueue command
- return ok
```

Codex docs рекомендуют для сложных задач сначала просить план; там же описан Plan mode для сложных/неоднозначных изменений. Для такого проекта это критично: сначала план и affected files, потом код. ([OpenAI Разработчики][11])

---

# 31. Доменный контракт

Вот какие сущности должны быть центральными:

```text
User
Conversation
InboundEvent
Command
Job
WorkflowRun
ProviderTask
Artifact
Delivery
LedgerEntry
ModerationResult
OutboxEvent
```

Связи:

```text
InboundEvent -> Command -> Job -> ProviderTask -> Artifact -> Delivery
                         -> LedgerEntry
                         -> ModerationResult
                         -> OutboxEvent
```

Главный invariant:

```text
Пользовательский запрос не считается выполненным, пока:
  - job.status = succeeded;
  - output artifact сохранён;
  - delivery.status = sent;
  - billing capture выполнен;
  - audit event записан.
```

---

# 32. Внутренний API между сервисами

Даже если сначала будет один Go-монолит, контракты надо проектировать как service boundaries.

Примеры internal APIs:

```text
POST /internal/jobs
GET  /internal/jobs/{id}
POST /internal/jobs/{id}/cancel
POST /internal/jobs/{id}/retry

POST /internal/provider/submit
GET  /internal/provider/tasks/{id}
POST /internal/provider/webhooks/{provider}

POST /internal/artifacts
GET  /internal/artifacts/{id}/download-url

POST /internal/delivery/vk
GET  /internal/delivery/{id}

POST /internal/billing/reserve
POST /internal/billing/capture
POST /internal/billing/release

POST /internal/moderation/check
```

Для внешней админки:

```text
GET /admin/jobs
GET /admin/jobs/{id}
POST /admin/jobs/{id}/retry
POST /admin/jobs/{id}/refund
POST /admin/providers/{id}/disable
POST /admin/users/{id}/ban
```

---

# 33. Что должно быть в OpenAPI / AsyncAPI

## OpenAPI

```text
- admin API;
- internal service APIs;
- health endpoints;
- provider webhook endpoints;
- billing endpoints.
```

## AsyncAPI

```text
- event.job.created
- event.job.status_changed
- event.provider.task_completed
- event.artifact.created
- event.delivery.sent
- event.billing.captured
```

Codex будет гораздо лучше писать код, если контракты есть заранее.

---

# 34. Максимальный production stack

Я бы выбрал так:

```text
Language:
  Go

API:
  net/http + chi или connect-go/gRPC для internal

DB:
  PostgreSQL

Cache / locks / rate limit:
  Redis

Workflow:
  Temporal

Event bus:
  Kafka / Redpanda

Object storage:
  S3-compatible storage / MinIO

Analytics:
  ClickHouse

Search/logs:
  Loki или OpenSearch

Metrics:
  Prometheus + Grafana

Tracing:
  OpenTelemetry + Tempo/Jaeger

Deployment:
  Docker + Kubernetes + Helm

Secrets:
  Vault / cloud secret manager / sealed-secrets

CI/CD:
  GitHub Actions

Admin frontend:
  React + TypeScript

Media:
  ffmpeg workers

Optional Python:
  media/ML workers only, not core orchestration
```

---

# 35. Какие сервисы делать отдельными, а какие можно держать модулями

На старте можно держать в одном Go repo и даже в одном binary несколько режимов:

```text
go run ./cmd/api
go run ./cmd/worker --queue=image
go run ./cmd/worker --queue=video
go run ./cmd/provider-webhook
go run ./cmd/admin-api
```

Но архитектурно разделить boundaries сразу.

Физически отдельными сервисами в production:

```text
- vk-inbound-gateway
- job-orchestrator
- provider-gateway
- provider-webhook-receiver
- worker pools
- delivery-service
- admin-api
```

Можно оставить модулями внутри одного приложения:

```text
- prompt service
- command router
- pricing service
- model catalog
```

Пока они не стали большими.

---

# 36. Самые важные инварианты для Codex

Вот это я бы держал в `docs/architecture.md` и `AGENTS.md`.

```text
1. VK handlers never call providers.
2. Provider adapters never call VK.
3. Billing is append-only ledger.
4. Every external operation has idempotency key.
5. Every worker is retry-safe.
6. Every job status transition is explicit.
7. Every media file is an Artifact.
8. Every provider response is normalized.
9. Every delivery attempt is persisted.
10. Every webhook is deduplicated.
11. Every provider failure maps to internal error class.
12. Every long operation is asynchronous.
13. No raw secrets in logs.
14. No direct balance mutation without ledger entry.
15. No user output before moderation passes.
```

---

# 37. Что делать первым, но с максимальной архитектурой в голове

Не строить сразу 25 микросервисов. Строить **production-shaped modular monolith**:

```text
Phase 1:
  - Go monorepo
  - Postgres
  - Redis
  - S3/MinIO
  - VK inbound
  - Job model
  - Provider interface
  - Mock provider
  - VK delivery
  - Billing ledger skeleton

Phase 2:
  - OpenAI provider
  - Gemini/Nano Banana provider
  - image artifact pipeline
  - moderation
  - admin jobs page

Phase 3:
  - Kling provider
  - video workflow
  - polling/webhook receiver
  - ffmpeg transcode
  - delivery as VK video/doc

Phase 4:
  - Temporal
  - Kafka events
  - provider health/circuit breaker
  - ClickHouse analytics
  - advanced rate limits
  - k8s autoscaling

Phase 5:
  - multi-provider routing
  - fallback
  - A/B prompts
  - premium queues
  - subscriptions
  - full admin panel
```

То есть код можно начинать проще, но **границы должны быть как у production-системы**.

---

# 38. Итоговая архитектурная формула

Твой проект должен быть таким:

```text
VK AI Aggregator =
  VK Bot Gateway
  + AI Job Platform
  + Provider Gateway
  + Media Pipeline
  + Billing Ledger
  + Delivery System
  + Moderation Layer
  + Observability
  + Admin Control Plane
```

Самая важная мысль:

```text
Не "пользователь написал -> мы вызвали нейросеть".
А "пользователь создал управляемую, оплачиваемую, отслеживаемую, возобновляемую AI-задачу".
```

Для такого проекта **Go — правильный основной язык**. Python подключать точечно, когда реально понадобится ML/media tooling. Финальная production-архитектура должна строиться вокруг `Job`, `ProviderTask`, `Artifact`, `Delivery`, `LedgerEntry` и `WorkflowRun`.

---

# 39. Implementation Addendum: Shared VK Referral

Реферальная система для VK должна быть общей для VK Bot и VK Mini App, потому что обе поверхности находятся внутри одной социальной сети и используют одну backend-идентичность пользователя.

Базовая модель:

```text
referral_codes:
  id
  user_id
  code
  created_at
  updated_at

referrals:
  id
  referrer_user_id
  referred_user_id
  referral_code
  source: vk_bot | vk_miniapp
  status: registered | activated | rewarded
  reward_status: pending | applied
  first_seen_at
  activated_at
  rewarded_at
  created_at
  updated_at
```

`referral_events`:

```text
id
referral_id
referrer_user_id
referred_user_id
referral_code
event_type: link_opened | registered | activated | rewarded | first_generation | first_payment
source: vk_bot | vk_miniapp | null
idempotency_key
metadata
created_at
```

`status` — основной funnel-state для нового referral lifecycle. `reward_status`
временно сохраняется как совместимое legacy-поле для staged rollout billing
reward flow; старые `reward_status=applied` мигрируются в `status=rewarded`.
`referralservice.Apply` только регистрирует связь (`registered`) и не
начисляет бонус. `referralservice.Activate` переводит приглашённого пользователя
в активированное состояние и начисляет signup rewards через billing ledger
idempotency keys; повторный `Activate` является no-op после `rewarded`.
Rollout-флаг `REFERRAL_REWARD_ON_ACTIVATION=false` временно отключает только
ledger reward, сохраняя переход в `activated`; после включения флага повторный
`Activate` безопасно доначисляет pending reward один раз.
VK Bot вызывает `Apply`, а затем `Activate` только на явных start/menu control
paths (`/start <code>`, `старт`, кнопка `Начать`, `Показать меню`). Первый
случайный текст может починить onboarding, но не активирует referral reward.
Mini App вызывает `Apply`, а затем `Activate` из authenticated
`/miniapp/referral/accept` после успешной загрузки приложения с `ref`; источник
остаётся `vk_miniapp`, повторные открытия не создают повторных ledger entries.
MVP referral analytics считает `registered_count`, `activated_count`,
`rewarded_count` из `referrals.status`; `referral_events` зарезервирован для
следующих шагов воронки (`link_opened`, `first_generation`, `first_payment`) и
не должен использоваться для раскрытия списка приглашённых.

Operator/admin referral view живёт только под защищённым `/admin/referrals/*`.
Он отдаёт safe DTO с агрегатами по публичному referral code и списком
подозрительных кодов по порогам, но не раскрывает `vk_user_id`, internal UUID
или список приглашённых пользователей. Ручная отмена/заморозка бонусов пока
зарезервирована как future flag и не выполняет мутаций.

Инварианты:

- один internal user имеет один стабильный публичный referral code;
- VK Bot и VK Mini App используют одни и те же таблицы и `referralservice`;
- `/start <code>`, VK Callback `ref` и кнопка share являются control-flow и не создают billable `Job`;
- self-referral запрещён;
- один invited user может быть привязан только к одному referrer;
- бонусы за приглашение начисляются только через append-only billing ledger с idempotency key;
- referral code не должен раскрывать `vk_user_id` или internal UUID;
- Mini App referral endpoint сначала проверяет VK launch params и только потом применяет и активирует referral code.
- VK Bot и Mini App referral analytics показывают только агрегированные счётчики, без PII приглашённых пользователей.

[1]: https://platform.openai.com/docs/api-reference/responses "Responses | OpenAI API Reference"
[2]: https://platform.openai.com/docs/guides/webhooks "Webhooks | OpenAI API"
[3]: https://packagist.org/packages/vkcom/vk-php-sdk?utm_source=chatgpt.com "vkcom/vk-php-sdk"
[4]: https://ai.google.dev/gemini-api/docs/image-generation "Gemini API  |  Google AI for Developers"
[5]: https://docs.temporal.io/workflow-execution?utm_source=chatgpt.com "Temporal Workflow Execution overview"
[6]: https://platform.openai.com/docs/guides/rate-limits "Rate limits | OpenAI API"
[7]: https://raw.githubusercontent.com/VKCOM/vk-api-schema/master/messages/methods.json "raw.githubusercontent.com"
[8]: https://kafka.apache.org/documentation/?utm_source=chatgpt.com "Introduction | Apache Kafka"
[9]: https://opentelemetry.io/docs/?utm_source=chatgpt.com "Documentation"
[10]: https://kling.ai/document-api/apiReference/model/textToVideo?utm_source=chatgpt.com "Text-to-Video API"
[11]: https://developers.openai.com/codex/learn/best-practices "Best practices – Codex | OpenAI Developers"
[12]: https://developers.openai.com/codex/guides/agents-md "Custom instructions with AGENTS.md – Codex | OpenAI Developers"

## Qwen Image 3.0 image route (2026-09-08)

The public `qwen_image_3` model maps to APIMart `qwen-image-3.0` through the
existing image resolver, trusted Job snapshot and worker adapter. Its independent
`FEATURE_APIMART_QWEN_IMAGE_3_ENABLED` flag defaults to false. Provider readiness
and an exact active tariff are required before public catalog exposure.

The initial public route generates one image at 1K or 2K, with up to three
backend reference artifacts and no prompt rewriting. The standard model is never
replaced with Pro. The shared artifact storage, output moderation, owner checks,
account history and append-only reserve/capture/release lifecycle apply unchanged.
Static pricing version 5 adds two exact Qwen keys at 15 internal credits each;
existing Jobs keep their stored price and route snapshots. Runtime pricing rows
and environment values are not mutated by this implementation.

This route reuses existing APIMart submit/poll recovery. Durable pre-submit intents
and recovery of a process crash between upstream acceptance and saving task_id
remain separate work; the new model does not establish that guarantee.
See [Qwen DEV configuration](runbooks/DEV.md#qwen-image-30-configuration).

## Grok Imagine image routes (2026-09-08)

The public `grok_image_1_5` and `grok_image_2_0` routes use the existing resolver,
Job snapshot, APIMart worker and moderated Artifact pipeline. Independent feature
flags and exact enabled tariffs gate exposure. Static pricing version 6 adds one
`standard` key at 10 internal credits per model. For Grok 2.0 the user selected
public pricing at $0.015 despite the API documentation listing $0.08; actual
provider cost remains unverified. Existing Job pricing snapshots are retained.

Both routes generate one image. Grok 1.5 accepts up to one backend reference;
2.0 accepts text only. Model-specific aspect ratios travel in safe catalog DTOs
and are enforced against the trusted registry. Public `standard` is not a pixel
resolution: the worker omits resolution for 1.5 and sends `quality` for 2.0.

Grok 2.0 uses versioned HTTP 202/data.id submission. Its adapter replays transient
or in-progress submits with identical body/key/version and respects Retry-After
within a bounded window. An unresolved outcome maps to the non-retryable
`provider_submit_indeterminate` class, preventing automatic fresh paid attempts.
This does not close the process-crash window before saving the provider task;
durable pre-submit intents remain separate B2 work.

See [Grok DEV configuration](runbooks/DEV.md#grok-imagine-image-configuration).

## Gemini Omni video routes (2026-09-12)

`video_gemini_omni_1_1_flash` and `video_gemini_omni_1_1_flash_ext` map to separate
APIMart native model ids through the existing asynchronous video pipeline.
Flash omits upstream duration, while its immutable 10-second pricing dimension
selects a fixed retail estimate; output contracts accept provider-selected
3-10s. EXT accepts 4/6/8/10s and only 0/1/3 reference images. Public metadata
includes automatic duration and allowed reference counts; provider costs stay
server-side. Video probes accept both orientations of 4K output.

Both routes use the durable paid-submit intent before network I/O, extending
the existing image/text claim to video. An unknown acceptance outcome cannot
trigger another paid submit after restart. Successful tasks retain owner-only
artifacts, moderation, ledger reserve/capture and normal delivery boundaries.
No provider calls move into API or client surfaces. Independent default-off
flags and exact active tariffs gate exposure. Static pricing version 12 adds
20 cost x3 tariffs, rounded up to five internal credits. There is no schema
change or automated production activation. See
[video contracts and pricing](VIDEO_GENERATION.md#gemini-omni-11-flash-and-flash-ext)
and [activation](runbooks/DEV.md#gemini-omni-video-configuration).

## Seedance 2.5 video route (2026-09-09)

`video_seedance_2_5` maps to APIMart `seedance-2.5` through the existing
Job/worker/Artifact pipeline. An independent opt-in flag and provider/key/pricing
readiness gate catalog exposure. The first release supports 5/10/15/30-second MP4
with native audio, 480p/720p/1080p, and up to four owned image references.
Multimodal roles and human-face asset approval are not exposed. Mini App validates
its public `video_resolution` option before quote/reservation; workers consume
immutable snapshots. Static catalog version 7 adds twelve x3 tariffs rounded up
to five internal credits. Actual APIMart token settlement can differ from the
preauthorization estimate, while user capture stays at the reserved price.

Seedance coalesces same-key submissions within the adapter process. Ambiguous
outcomes stop automatic fresh submits with `provider_submit_indeterminate`.
Accepted task IDs use durable worker polling; crash recovery before task ID
persistence remains the shared durable-intent gap. Auth, owner checks, output
moderation and ledger semantics remain shared.
See [video contract and prices](VIDEO_GENERATION.md#seedance-25) and
[DEV configuration](runbooks/DEV.md#seedance-25-configuration).
## Midjourney V7 Imagine contract (2026-09-09)

Public model `midjourney_v7` maps to APIMart Imagine through the existing image
Job pipeline. Worker submits `/v1/midjourney/generations` with version `7`,
quality `1`, a validated aspect ratio and speed `relax`/`fast`/`turbo`; the public
`image_quality` pricing dimension carries speed for this model. No provider-native
fields or prompt flags may override the trusted billing dimensions.

An Imagine invocation is one Job and one immutable price snapshot/capture.
All returned images are stored as owned Artifacts and moderated before delivery.
Poll stays on `/v1/tasks/{id}`. Mini App supports four owned reference images;
the existing standalone Web form supports text input. Other Midjourney actions
require separately priced Jobs and are not exposed.

The route is disabled by default. The APIMart submit helper shared with Seedance
coalesces requests in-process and stops ambiguous paid resubmissions. Midjourney
also claims a durable per-Job provider_tasks row before network I/O; only the
unique-key inserter submits. The accepted external ID updates that same row.
An unresolved claim after restart never triggers a second paid call: recovery
waits the call timeout plus one minute, then fails terminal and releases credits.
A provider-accepted outcome with no saved ID needs operator reconciliation.
Midjourney never allocates a second paid attempt inside the same Job. Other
provider retry policies and the database schema are unchanged.
See [Midjourney DEV configuration](runbooks/DEV.md#midjourney-v7-configuration).
### FLUX.2 Pro APIMart image route (2026-09-09)

Public `flux_2_pro` resolves to APIMart `flux-2-pro` behind
`FEATURE_APIMART_FLUX_2_PRO_ENABLED=false` by default. The first release is
text-to-image with one output and explicit 1MP/2MP/3MP/4MP tiers. Legacy K aliases,
references and arbitrary pixel dimensions are rejected. Static pricing catalog
version 9 adds 15/25/30/40 internal credits, provider cost x3 rounded up to five.
Web and Mini App use the same backend-owned quote and immutable Job snapshot.

The worker calls POST /v1/images/generations and polls GET /v1/tasks/{task_id}.
All output artifacts pass moderation before visibility and ledger capture.
The existing Midjourney durable submit claim is shared with FLUX.2: a unique
provider_tasks row precedes the network call; accepted task IDs update that row.
No schema migration is required. Midjourney idempotency keys remain unchanged.
An unresolved claim never starts another paid request after restart; after the
call deadline plus one minute it fails terminally and releases the reservation.
Operator reconciliation is required before manually retrying unknown outcomes.

Model-specific aspect ratio allowlists now govern image validation; FLUX.2 adds
9:21 without widening other models. Prepared Web replay compares the previously
validated public ratio and stored price. Mini App reference upload respects the
backend model capability and clears references on unsupported model selection.

See [FLUX.2 DEV configuration](runbooks/DEV.md#flux2-pro-configuration).


## Paid synchronous text models (2026-09-09)

Eleven paid text models use worker-only, explicitly pinned routes: ten through KIE and Claude Fable 5.1 through APIMart. A shared textapi adapter implements Responses, Messages, Gemini Chat Completions and APIMart Chat Completions; media adapters keep their existing contracts. Public catalogs and resolvers expose model IDs and fixed bounded reply prices. Pricing snapshots include TextModelID plus immutable input/output token caps; migration 000052 adds the text dimension to runtime pricing. The configured default chat and conversation-title route stay on their existing provider.

A unique provider_tasks submit intent precedes paid HTTP. ImmediateResult is transient; the worker saves text as a private Artifact and attaches it to the Job before checkpointing a terminal provider task. Recovery uses the saved artifact, repeats output moderation and delegates capture to the existing account-history delivery. An ambiguous response without a persisted artifact releases the reservation and never automatically starts a fresh paid submit. No raw response or inline text is stored in provider_tasks.

Model flags, provider credentials, exact prices and the matching KIE_TEXT_LIMITS_VERIFIED or APIMART_TEXT_LIMITS_VERIFIED gate must all be ready. Verification gates are independent; all new model flags default to false. Static pricing version 11 adds the eight new models with cost times three rounded up to five credits. Unconfirmed native output-limit semantics keep rollout disabled. See docs/runbooks/KIE_TEXT_MODELS.md for contracts, prices, tests and rollout gates.


Additional APIMart text candidates are available only in the explicitly enabled
DEV smoke runtime, with dated evidence and bounded reply quotes. The September 29
extension adds 13 exact IDs. Qwen 3.8 Max uses /v1/responses with a combined
reasoning/output cap; other new routes use Chat Completions. Tools, explicit
cache creation and attachments remain closed. Worker submit intent, artifact
checkpointing, moderation and ledger semantics are unchanged. These candidates
remain draft until live admission; see docs/runbooks/MODEL_ONBOARDING.md.

## Signed video references for APIMart Motion Control

Mini App video uploads are authenticated and probed in cmd/api before private input
artifact storage. Worker-owned providerreference URLs expire after one hour and
are bound to the active Job, owning account and reference artifact. A dedicated
HMAC key authenticates GET/HEAD/Range at /provider-references/ on the Mini App
host; object storage remains private. API serves bytes without calling AI providers.
Billing duration is derived from persisted probe metadata at estimate, creation and
worker submission. Kling audio uses a separate quality=audio price key; all new
Kling/Veo routes use immutable pricing and durable paid-submit claims. See
docs/VIDEO_GENERATION.md and docs/runbooks/DEV.md for contracts and deployment.

## GPT Image 2.5 and Seedream 5 image contracts (2026-09-13)

Four APIMart image routes reuse asynchronous Jobs, owned Artifacts, moderation,
ledger reservations/capture and durable per-Job submit claims. Pricing v14 adds
GPT Flare/Sunburst, Seedream Lite and Pro. Quotes bind output count, reference
count and (for GPT) aspect ratio to immutable snapshots. Orchestrator and worker
validate these dimensions before any paid submission; retries retain old prices.
GPT uses the provider size/quality token table plus a fixed bounded text-input
estimate; public GPT references remain closed pending an input-token bound.
Pro quotes include the published extra-reference surcharge. Unexpected output
counts fail without capture; recovery can continue from already stored artifacts.
Provider-native params and channel metadata cannot override the priced shape.
See [image rollout and pricing](runbooks/DEV.md#gpt-image-25-and-seedream-5-images).

APIMart Kling 3.0 Turbo and MiniMax H3 use stable public video aliases and
worker-only async submission/polling with durable per-Job submit intents.
The public contract accepts text and at most one owned first-frame image;
multimodal references and provider-native callbacks remain closed. Pricing
catalog v15 covers all documented duration/resolution combinations, applying
provider cost x3 rounded up to 5 internal credits before reservation. Output
contracts accept inherited first-frame aspect ratios and portrait/2K media.
See docs/VIDEO_GENERATION.md for parameter bounds, tariffs and rollout flags.
## Model capability onboarding (2026-09-14)

`internal/service/modelcontract` owns the internal typed admission contract for
text, image, video and audio operations. Provider documentation, declared versus
enabled input capabilities, limits, valid output combinations and verification
reports are bound to the exact provider/version and registry fingerprint.
`providermodels.Registry.Validate` rejects new/changed definitions without a ready
contract. Runtime config validation and product catalog construction enforce the
same check before providers can be enabled. JSON contracts and hashed report files
are embedded from `providermodels/onboarding/approved`; no live requests occur in
validation, startup or CI.

The frozen `onboarding/legacy.json` baseline preserves 43 existing definitions as
`legacy-unverified`, without claiming newly verified capabilities. A changed
fingerprint requires onboarding; adding or refreshing exemptions is forbidden.
Public display capabilities and the migration of all frontend consumers remain
separate work. Admission records never expose provider endpoints, IDs or reports
through public DTOs. Pricing remains owned by pricingcatalog, and provider calls
remain worker-only. See [mandatory workflow](runbooks/MODEL_ONBOARDING.md).

## Unified web model catalog (2026-09-14)

This section supersedes the pending-public-migration note in Model capability
onboarding above. productcatalog.WorkspaceCatalog owns the safe web projection
of public model names, descriptions, categories, typed operations and priced
runtime options. The authenticated GET /web/v1/models is no-store and excludes
private provider routing/evidence. Registry/provider adapters, pricing snapshots,
job ownership, moderation, idempotency and ledger writes retain their owners.

The frontend uses one strict parser and shared in-memory catalog loader. Header,
conversation, new chat, full catalog, home, image generator and file tools use
that response; old modality loaders are pure projections. Pickers curate only
IDs and cap each category at five; the full catalog does not. Runtime settings
are validated combinations, including aspect-dependent image prices and sparse
video duration/resolution options. Server validation remains authoritative.

The local UI fixture is generated offline from the same builder, with a CI drift
check. It is not provider availability evidence. Unknown inputs remain disabled;
reference-required routes are excluded from the text-only web submission path.
The 43 frozen legacy definitions remain legacy-unverified; paid live verification
and later web upload/audio execution are not implied by this migration.
See [catalog ownership and checks](runbooks/MODEL_CATALOG.md) and
[existing-model evidence matrix](runbooks/model-onboarding/existing-models-2026-09-14.md).

## Typed model capabilities (2026-09-14)

The provider registry is split by purpose into registry_text.go,
registry_image.go, registry_video.go and registry_audio.go. ImageLimits and
VideoLimits are distinct types; the audio catalog is explicitly empty until
real audio products have pricing and worker support.

Capabilities expose two independent profiles: api (verified provider contract
subset, with unknown fields preserved) and application (implemented request
contract). Input support uses supported/unsupported/unknown; null bounds mean
unverified, never unlimited. Image aspect ratio, resolution, detail and speed
are separate. Video duration mode, duration/resolution restrictions, audio,
first/last frame roles and accepted media are explicit.

The registry remains the source for request limits. Public API projections add
capabilities without exposing native identifiers, readiness configuration,
provider credentials or costs. Projections narrow application options to their
interface and current pricing: Mini App image requests produce one square image;
web image requests currently accept no references. API metadata never enables
an unimplemented input or bypasses feature flags, pricing, artifact ownership,
moderation, reservations, worker dispatch or idempotency.

The inventory command cmd/model-catalog produces JSON or the task-scoped
MODEL_CAPABILITIES.md report from the same registry. It performs no network or
provider calls. Source evidence is kept beside the capability definitions.

## Shared catalog and capability integration (2026-09-14)

WorkspaceCatalog attaches API/application metadata to each public model. All
web projections preserve it, and ModelSelector renders it without extra network
requests. Application fields follow the priced controls of the same web route.
Metadata does not grant model admission or enable uploads.

Admission uses a stable v1 fingerprint codec alongside purpose-specific runtime
limits; the frozen legacy baseline is unchanged. Legacy missing image ratios
resolve to existing adapter bounds in public copies, without enabling new
provider features. Web submission, authorization, ownership, billing and worker
boundaries are unchanged by this merge.

## Music workspace and pending APIMart media (2026-09-16)

The web music workspace uses account-owned audio_music Jobs, a dedicated audio
stream, prepared confirmation expiry, and the existing ledger lifecycle. API
prepares/activates Jobs; workers own Suno native actions, durable submit intents
and music-prefixed task polling. Transforms resolve owned, succeeded source Jobs
and original one-based track indexes. Partial artifact checkpoints preserve
associations; complete checkpoints resume moderation/delivery without resubmit.

Audio inputs are private Artifacts checked by content and ffprobe. Workers issue
expiring Job-bound provider-reference URLs through the signed gateway. Results
are served to the authenticated owner after completion and moderation; private
storage/provider URLs never reach the browser. Gateway startup requires music
admission, the exact runnable DEV Suno upload routes or the existing Motion Control flag plus valid signing configuration.

HappyHorse 1.0/1.1, SkyReels V4 Fast/Std and Suno V6/Wild/Mini have native adapters,
dated facts, draft contracts and cost-times-three candidate quotes. They remain
outside active bindings and runtime tariffs. The catalog can display them as
pending-verification with all operations disabled. Required real output evidence
cannot be replaced by an implementation or feature flag. Video application
hydration is text-only: native frame/Omni/edit adapter modes do not enable web
inputs. The frozen legacy baseline is unchanged. See runbooks/MODEL_CATALOG.md.

## Additional APIMart media and synchronous speech (2026-09-20)

Wan 3.0, Vidu Q3 Pro, Imagen 4.0 and Lyria 3.5 extend the pending candidate
catalog with dated API facts and separate application capabilities. Lyria uses
Flow Music generation/polling; Suno-only actions and source transformations
cannot consume Lyria Jobs. Candidate quotes preserve the existing x3 policy.

Account-owned audio_tts/audio_stt Jobs use /web/v1/speech-jobs prepare/activate
and the existing ledger, outbox, moderation and account-history finalization.
TTS produces audio; STT produces text from an owned, inspected private audio
Artifact. Worker reads input bytes; API/BFF never calls the provider. Audio
uploads reuse the private music-inputs path. Output routes enforce ownership
and completed moderation before returning bytes.

The synchronous speech adapter returns transient bytes/text without persisting
raw provider responses. Worker stores private output Artifacts and records their
IDs before the terminal provider checkpoint. Recovery reuses that checkpoint;
ambiguous paid submissions cannot automatically replay. Prepared confirmation
expiry covers TTS/STT through additive migration 000054.

Whisper-1 is manually runnable only in DEV (2026-10-19), using the explicitly
approved retail policy of 25 credits per started minute, capped at 8 minutes.
The owned MP3/WAV input is probed and limited to 25,000,000 bytes. Its exact
duration and immutable minute quote are persisted in the Job and rechecked
before activation and worker submission. This is an internal-credit price,
not an inferred APIMart audio tariff. Unknown provider cost is explicit in
CostEstimate; it is not a free routing quote and cannot bypass video spend caps.
GPT-4o Mini TTS stays disabled; static/production admission stays unchanged.
See runbooks/MODEL_CATALOG.md for application limits and remaining rollout gates.

## MP3 downloads from links

The website workspace submits account-owned `audio_download` jobs to
`POST /web/v1/audio-download-jobs`. The web session checks Origin, CSRF,
idempotency and the account rate limit. Jobs reserve and capture zero stars.
Only links to supported YouTube videos and SoundCloud tracks are accepted.

A dedicated Redis stream and worker use yt-dlp, Node.js and ffmpeg to convert
one source per job, with a source duration of at most 20 minutes and an output
of at most 20 MiB. Production requires the OpenAI artifact scanner; the
worker stores the MP3 privately, records the moderation verdict and finalizes
the job through the account-history outbox. The website polls
`GET /web/v1/audio-download-jobs/{id}` and downloads through
`GET /web/v1/audio-download-artifacts/{id}`. Both reads require the owning
session; download also requires a successful job and an approved MP3 artifact.

The downloader returns bounded source title/artist metadata with the MP3.
The worker checkpoints a normalized `download_filename` in job parameters
before artifact storage, so recovery retains the display name. The owned
download endpoint uses that filename in Content-Disposition. SoundCloud
names contain the track title and artist (uploader when artist is missing);
YouTube names contain the video title. Both end in ` epifera.com.mp3`.
Legacy jobs without source metadata use `audio epifera.com.mp3`.

## Platform localization ownership (2026-09-16)

`web/platform/src/i18n` owns UI dictionaries, formatting and locale resolution. All UI URLs use `/ru` or `/en`; `src/proxy.ts` validates the prefix, overwrites the page-locale request header and rewrites to the shared internal App Router tree. Server dictionaries use this header; the root client boundary follows URL/history. Shared Link/router adapters own localized navigation. The stable route tree preserves draft, model and File/blob state during locale switches. The `neirohub-locale` cookie remembers preference only for legacy unprefixed redirects; it never overrides a localized URL and is not account identity or authorization. There is no mutable process-global language.

Public canonical URLs, reciprocal hreflang and sitemap derive only from configured server-side `WEB_ORIGIN`, required in production. Private/login pages remain noindex, private pages session-checked. API, callbacks, health and assets retain technical URLs. Safe auth returns retain only allowlisted navigation identifiers; legacy payment return URLs remain compatible. Full route contract: `web/platform/docs/locale-routing.md`.

Catalog IDs, capabilities, prices and cached payloads remain language independent. The frontend accepts optional `description_translations` on catalog models and resolves editorial copy at the presentation boundary. Existing API descriptions retain a source-language fallback. Error state uses codes/parameters, while user conversations, prompts and filenames preserve their original content. Billing and provider admission contracts are unchanged.

Implementation, adding languages and verification: `web/platform/docs/localization.md`.

Unknown localized page URLs use the dynamic, noindex `[...missing]` route with the existing workspace frame and a 404 in its content area. Its layout may show account/history only after the normal server session check; otherwise it renders the guest frame. Root not-found fallback and missing technical resources perform no account reads, keeping public-page fallback payloads free of private session data. See `docs/WEB_PLATFORM_ROUTE_BOUNDARIES.md`.


### Web workspace preloading (2026-09-20)
The file library includes video outputs through authenticated, no-store
`GET /web/v1/video-jobs` and `GET /web/v1/video-jobs/{id}/result`. Listing uses
bounded account-owned web video pages; completed result reads retain the existing
artifact ownership and output-moderation gates. The browser renders owned video
bytes through `/web/v1/video-artifacts/{id}` with the shared media player.
History reads never submit providers, reserve credits or capture released holds.

The web shell streams before identity resolution; only an authenticated /me unlocks private content. Balance and conversation navigation load independently in account-owned resources. A normalized, non-personal model catalog may be cached for 60 seconds and seeded into a shared client provider; authorization failures and user data are never shared. Catalog seed wait is bounded to 200 ms. Private history, file-result metadata and drafts remain client-owner scoped. Backend acceptance, availability and billing remain authoritative. Private image previews reuse artifact authorization and verified storage redirects, constrain input/processing, omit shared byte caches, and preserve original URLs for viewing/download. Public ImageJob geometry is explicitly projected without worker fields. Contract and tests: web/platform/docs/preloading.md.

## Remembered outer DEV access (2026-09-29)

The DEV web gateway uses a separate signed 30-day cookie, not account identity.
Nginx retains htpasswd verification only on /__dev/login, then passes a private
issuer proof to a server-only Next route. Every ordinary path uses auth_request
for the cookie check. Only document navigation redirects to login; unauthenticated
background requests return 401 without WWW-Authenticate. Upstream account 401
responses are preserved without triggering the outer browser password dialog.

The existing DEV htpasswd entry remains secret and is supplied only at runtime
to Nginx and the platform server. Domain-separated SHA-256 derivation provides
an issuer proof and a distinct HMAC signing key. Credential rotation revokes all
outer sessions; ordinary revalidation never extends their fixed expiry. Internal
routes are publicly blocked, issuer headers stripped, login rate-limited and
shared caching disabled for this protected host. Missing configuration fails
closed. Account sessions, CSRF, artifact ownership, billing and provider boundaries
are independent and unchanged. Production has no DEV overlay or gate secret.
Operations and verification: docs/runbooks/DEV.md#remembered-browser-dev-access.
## Workspace read recovery (2026-09-29)

Browser reads use shared account-session recovery; writes are not replayed.
Web Locks/IndexedDB serialize cookie rotation and logout across tabs. Go session
rotation atomically revokes and replaces a refresh session; storage failures are
503, distinct from invalid/expired credentials (401). Private history/media
caches remain memory-only. The approved exception is up to 20 conversation-list
metadata rows (id/title/timestamps, 24-hour TTL) in account-scoped browser storage,
restored only after server identity confirmation and cleared on logout/account
change/confirmed expiry. No credentials, message bodies or attachments are stored.
Read retries preserve visible data and pause offline/hidden. BFF/Go failures
share a generated request ID and sanitized stage/status/duration diagnostics.
See web/platform/docs/preloading.md for the implemented contract and checks.
Web image references now use the account-owned /web/v1/input-artifacts route:
PNG/JPEG content is decoded and bounded to 20 MiB and 4096 pixels per side.
The image catalog advertises uploads only when storage dependencies, model
readiness and reference pricing are available. Owner checks and reference-count
quotes remain server-owned; pending media candidates stay disabled. BFF body
limits are separate for image multipart uploads and music/speech audio uploads.
Music and speech UI use the same locale provider as the workspace; switching
language preserves drafts, prepared Jobs and retry keys without resubmission.

The October 2 DEV video expansion reuses the owned input path for Vidu Q3
Standard/Mix, whose generation requires 1-7 images. Both API and worker check
ownership, count, image geometry and exact Job binding. Other new video routes
remain text-only. Gemini Omni Flash Preview chooses output duration (3-10s);
its fixed retail quote uses the 10s ceiling, with the existing reservation and
capture lifecycle. The UI labels this automatic duration/fixed price, and the
provider receives no duration parameter. No actual-duration settlement is implied.
These routes remain unverified DEV candidates; see
[model catalog](runbooks/MODEL_CATALOG.md#video-pricing-and-dev-wiring-checked-2026-10-02).

Email registration (2026-10-04): accountregistration owns delivered six-digit email challenges and browser-bound, one-use Redis proofs (10-minute TTL). Exact-Origin public websession routes request/verify/create; availability is server-configured. accountauth validates/hashes credentials; an atomic AccountRegistrationRepository writes account, verified email, password and audit. Stable server proof-derived account IDs make transient storage/session/cookie-preparation retries safe without password overwrite. Existing identity owners cannot be replaced or merged. Resend uses the existing server-only STARTTLS SMTP adapter; secrets stay in runtime env. Local preview performs no delivery or writes. Configuration and live smoke requirements: docs/runbooks/BROWSER_ACCOUNT.md.

Authenticated password changes (2026-10-04): accountauth requires current-password confirmation before replacing an existing verifier. Initial setup inserts only when no credential exists; confirmed replacement and legacy hash upgrades use AccountCredentialRepository conditional writes to prevent stale proof from overwriting concurrent changes. AccountService exposes only optional password_set metadata to select profile actions. Cookie principal, Origin and CSRF checks remain authoritative; email-code recovery retains session revocation. See docs/runbooks/BROWSER_ACCOUNT.md.

Backup email recovery (2026-10-04): additional verified email identities resolve to the existing account and its shared password. Profile linking still requires a cookie principal, Origin/CSRF and code confirmation. Recovery uses accountlink.VerifyEmailRecoveryCode to verify proof without invoking identity linking; accountauth rechecks current email ownership before replacing the password. A concurrent unlink must not be reversed by recovery. No new identity type, credential or database migration is introduced. See docs/runbooks/BROWSER_ACCOUNT.md.

Browser password login and accepted email registration confirm the cookie principal through no-store /web/v1/me before full document navigation to a validated localized workspace path. Cookie writes share the cross-tab session lock; confirmation retries do not replay credential or registration writes. Bounded waits and PII-free diagnostic stages correlate browser failures with proxy/backend request UUIDs; password login preserves 401/429/503 error families. See docs/runbooks/BROWSER_ACCOUNT.md.

Single backup email (2026-10-05): accounts accept at most two email bindings. AccountService exposes creation-ordered verified email_role (primary/backup/additional for retained legacy extras). Email add, backup replacement and unlink serialize on the same account lock. Replacement keeps identity ID/creation order and commits address plus unlink/link audit atomically, after a purpose-bound code proof. A captured binding version rejects stale replacement tabs and removed/promoted targets. Cookie routes enforce Origin/CSRF; raw addresses and versions remain server-only. Recovery stays proof-only and account-wide password/session semantics are unchanged.

Recovery/unlink safety (2026-10-05): accountauth routes PostgreSQL password recovery through the credential repository's transaction, locking the account before rechecking verified email ownership, credential update, session revocation and reset audit. This shares the unlink/replacement account lock and rolls back all security writes on failure. Memory tests hold the identity mutex across security writes; unsupported guarded recovery fails closed.

Password and proof security (2026-10-05): accountlink atomically consumes the exact validated email/phone/recovery/backup challenge; Redis or memory failures cannot authorize it, and stale readers or delivery cleanup cannot delete a replacement. accountauth uses a password-security transaction that rechecks the verified email binding and exact credential before login session issuance. Password mutation, identity unlink/replacement and refresh rotation serialize on the account lock. Credential, audit, session revocation and security notices commit together; a browser mutation preserves only its active server-established session, while recovery/legacy mutation revoke all. Security notices enter a private transactional outbox (migration 000055), with verified recipient snapshots and bounded leased SMTP delivery outside the transaction. Delivery failures retry without changing the successful security response. Fixed templates and logs contain no credentials or raw recipient data; sent snapshots expire after one day, pending snapshots after seven days. See docs/runbooks/BROWSER_ACCOUNT.md.

## Provider audio reference format (2026-10-21)

Worker-signed audio reference paths use the inspected MP3/WAV/AAC extension.
The extension is covered by HMAC; GET, HEAD and ranges retain ownership, Job
binding, active-status and expiry checks. Existing MP4 video paths stay valid.
DEV domain assembly also migrates the provider-reference public origin.


## Human support mail (2026-10-22)

The human support mailbox support@epifera.com runs in a separate epifera-mail
Compose project on the current VPS. Docker Mailserver owns SMTP, IMAP and mail
data; Roundcube is its HTTPS client. Mailbox credentials and DKIM private keys
stay outside Git and website runtime configuration. Transactional website mail
continues through the existing Resend adapter on notify.epifera.com. Operations,
client settings and remaining delivery gates: docs/runbooks/SUPPORT_MAIL.md.
The editable skin extends Elastic. A separate Deploy Mail UI workflow packages
canonical brand assets and deploys a versioned Compose overlay, recreating only
webmail with HTTPS/asset verification and rollback. Mail-only edits do not build
the application images; mail data and the website release remain independent.


### Website legal documents and consent (2026-10-23)

Public legal templates are shared by the Go API and a server-only web renderer.
Runtime-only operator fields, publication state and reviewed text bind immutable
revision snapshots. Cookie-owned, CSRF-protected writes append account legal
events under the same account lock as identity changes. Optional marketing binds
the exact verified primary-email version, never enrolling a replacement address.
Withdrawal and account security remain accessible across revision changes or
publication pauses. The later registration-only notice described below replaces
the former API legal action gate; preview/drafts create no synthetic consent. No marketing
sender, recurring billing, provider calls or storage relocation are introduced.
Runtime/release contract: docs/runbooks/WEB_LEGAL.md.

## Automatic public sitemap (2026-10-24)

Public page publication policies live beside implemented routes. Startup/build
 discovery generates static imports for sitemap and shared canonical/robots
 metadata; the standalone runtime does not scan source files or crawl itself.
Only published, indexable, currently admitted locale paths enter the map.
Editorial samples without public renderers, private routes and legal runtime
 requisites remain excluded. See the public publication contract in
`web/platform/docs/locale-routing.md` and `docs/WEB_PLATFORM_ROUTE_BOUNDARIES.md`.
## Registration-only legal notice (2026-10-24)

Signup shows a small linked continuation notice. Ordinary login/recovery and
workspace actions have no separate legal wall, confirmation dialog or API 428
gate. Email signup validates the displayed exact revision before completion,
records it against the proof-owned account before issuing cookies, and derives
retry idempotency from the server proof. OAuth signup keeps the notice in the
existing one-use browser-bound transaction; callback query values cannot replace
it. Ordinary OAuth resolve-or-create remains supported without inventing evidence.
Existing accounts are never automatically marked accepted. Historical snapshots,
authentication, Origin/CSRF, ownership, billing and job idempotency remain intact.
Marketing is a separate voluntary profile preference, never granted by signup.
Runtime and current behavior: docs/runbooks/WEB_LEGAL.md.


## Subscription and attributable star lots (2026-10-27, local)

The versioned economycatalog policy owns five fixed-day offers and dated model
price facts. Its deterministic public JSON projection supplies pricing/checkout;
unknown variants and research-only model entries never enable provider admission.
Complete catalogue policy2026102802 assigns108 existing model/route decisions:
104 paid, one sponsored chat and three unavailable TTS/Hailuo routes. Compatible
retail-policy20261028 references apply only when the complete quote covers nominal
provider cost at the cheapest paid subscription star price; otherwise stored cost
is multiplied by3 and rounded once up to5 stars. New active top-ups cannot undercut
that income ratio. Approved runtime operator tariffs retain their explicit basis.
New quotes freeze policy version and economic_basis; historical Jobs, intents and
reservations do not reprice. Provider floors/conversions/spend guards remain intact.
The video resolver uses the same runtime catalogue; conflicting legacy supplied
route estimates fail before reservation. GPT price_by_count maps apply shared input
once and are authoritative in both UI consumers. Text remains a bounded fixed reply.
New SunoV6 non-Max paid-track Jobs freeze a minimum-one-playable-track condition;
all extra alternatives are preserved free. Later pricing changes cannot invalidate it.
Photoshoot/slides/seller calculators remain separate until workflows are admitted.
The mandatory model check includes the whole-catalogue offline economic audit.
Local development quotes with references are a generated public-total matrix from
the same image resolver, paired with the preview catalogue and checked together.
The browser simulator only looks up totals; accepted simulated Jobs freeze them.
Top-up UI compares returned amount/currency/stars before checkout navigation;
mismatches refresh packages and require a new user click with a fresh attempt.
Contract: docs/runbooks/MODEL_ECONOMY.md. Complete current inventory:
docs/research/epifera-economy-2026-10-28.md.

Account-native subscription intents snapshot the plan, next offer, period and
explicit renewal choice. Provider-verified settlement commits subscription state,
immutable ledger grant and expiring credit lot in one payment transaction. Private
provider method IDs never enter website DTOs. Renewal uses a durable per-cycle
intent, rechecks cancellation under the account/subscription lock, and cannot
blindly resubmit ambiguous operations beyond provider idempotency retention.
Immediate CreatePayment success stays pending until authenticated verification.
Provider-verified unsuccessful renewals atomically update past-due/retry state
with payment status and inbox acknowledgement. The canonical policy v1 permits
only authenticated unpaid insufficient_funds cancellations to retry: minimum24h,
window14 days from first failure, at most14 failures including the first. New
checkout opt-in snapshots that version; legacy/missing consent never expands.
The private JSON state retains policy, failure count, deadline and next attempt;
no new migration is required. Each proved failure has one durable next intent/key
at the original cycle price, while ambiguous outcomes retain their binding.
Current-time owner-locked deadline checks, monotonic/fenced backoff and owned
first-receipt retirement prevent late/burst or duplicate submits. Cancellation,
other reasons and exhaustion stop further charges. Only the exact pending/previous
paid-intent pair can change state; amount/currency/unpaid proof is mandatory.
Newer checkouts, paid periods and explicit cancellation remain intact. Recovery
grants once and resets retry state; a late paid outcome cannot revive expired
renewal permission. Existing renewal_at exposes the actual next attempt only.

Credit lots attribute purchased, subscription, bonus and legacy funds. Earliest
expiry reservations, capture/release and signed adjustments preserve the ledger
sum. Expiry removes only unreserved remainder; already-created holds may finish,
and late release cannot resurrect expired credits. Filtered spendable reads are
immediate; cleanup is bounded. Verified full subscription refunds revoke only
that grant's unused remainder and matching access/renewal. Partial subscription
refunds require operator handling and are not silently acknowledged.

The web exposes only account-owned subscription/balance DTOs and cookie/Origin/
CSRF protected checkout/cancel. Existing test-shop gates remain; production money,
merchant recurring readiness and release are separate. Operational contract and
explicit gaps: docs/runbooks/BILLING.md#subscription-economy-local-implementation-2026-10-27.

### Older top-up refund after subscription reversal (2026-10-29, local)

The conservative top-up refund scan may exclude a committed adjustment only
through SubscriptionRefundReversalReader, an optional transaction-bound storage
proof. PostgreSQL binds the exact stored debit to a fully unused subscription
grant/lot, immutable purchase snapshot and processed provider-verified full refund,
with the same canonical owner/account and current denomination. Proof and debit
run under the canonical owner lock. Missing or incomplete attribution fails
closed; storage failures abort. Actual spend, holds, partial source revocation,
ordinary expiry and other debits keep their previous guards. Non-expiring-only
balance admission, bounded scan, operator/full-only policy, ledger idempotency
and provider-failure compensation are unchanged. No migration, HTTP surface,
frontend layout or new provider path is introduced. Operations and regressions:
docs/runbooks/BILLING.md#local-test-shop-verification-2026-10-29.


## Public template content catalogue (2026-10-29)

All 24 public template types use the existing components through `web/platform/src/content/templates/render.tsx`. Reviewed Russian JSON records own canonical paths, metadata, publication and named immutable template sources; explicit bindings reach child components without DOM rewriting or a browser-wide content catalogue. New records resolve through the existing catch-all before the original safe 404. Course lessons and help articles derive child routes from their parent data. Billing and legal adapters retain their authoritative runtime catalogues, and editor data cannot override them. The build admission validates data, media and route ownership. Published/index records feed sitemap automatically, with URL-count/size sharding for large inventories. No provider, auth, ledger or private artifact boundary changes. See `web/platform/docs/public-content-authoring.md`.


## Website referral first-payment rewards (2026-10-31)

Account-native source=web rewards use provider-verified immutable evidence, not client metadata. Policy v1 grants 50 permanent bonus stars to the inviter 24 hours after each invited account first pays; test/mock and historical settlements do not qualify. Any successful partial/full refund cancels or reverses all 50 with append-only ledger attribution, preserving held allocations and recording spent/held debt without touching purchased/subscription lot provenance. One reward per invitee; deterministic keys and canonical wallet-lock order make parallel maintenance safe. Payment settlement commits proof atomically; refund proof commits before the separate principal-refund path. Provider-webhook minute maintenance and worker cleanup call one bounded PostgreSQL processor. Summary API exposes policy and no-PII counters. Apply migration 000066 before new writers; code rollback retains proof and schema. Details: docs/runbooks/WEB_REFERRALS.md. Local implementation is not a DEV deployment.


## Account purchase and star history (2026-10-31)

GET /web/v1/billing/history is an account-native no-store read projection over ledger movements, stored payment orders and authenticated refund facts. Cookie principal ownership applies to every SQL branch and related-object join; there is no legacy user fallback. Owner-bound versioned keyset cursors use immutable created_at/source/UUID. Payment credits appear once and only when committed; pending holds and zero releases are not final debits. Historical denominations convert through the domain function; prices come from stored orders. Verified successful refund evidence supersedes stale manual status/amount while money refunds and ledger star corrections remain separate facts. DTOs omit raw metadata/reasons/keys, provider IDs, contacts and task contents. The profile keeps only account-keyed component memory, cancels/discards obsolete session reads, preserves rows on pagination errors and labels local preview explicitly. This path performs no financial mutation or provider call and adds no migration; existing schema through 000066 is required. See docs/runbooks/WEB_ACCOUNT_HISTORY.md. Local implementation is not a DEV rollout.


## First-tariff promotions

Promotion configuration and revisioned first-purchase policy belong to internal/service/promotionservice. PostgreSQL migration067 adds campaign/configuration, reserved/consumed usage and durable audited mutation records. Account locks precede promotion locks; a payment-insert guard covers account and legacy writers. Existing payment transactions freeze the charged amount while retaining full plan and regular renewal snapshots; verified settlement consumes the promotion atomically with the star grant. Refunds preserve consumption and first-purchase history. The website quote is account/session scoped and never a billing authority. Protected admin UI and assistant HTTP CLI use the same permission/idempotency/audit boundary, never direct SQL. See docs/runbooks/BILLING.md and docs/OPERATOR_UI.md.


### DEV website Motion Control transport (2026-11-13)

The development website selectively exposes the existing Kling Motion Control
route when owned input storage and video probing are wired. One account-owned
PNG/JPEG and one private MP4/MOV are submitted through the conversation Job API.
Server-probed video duration determines the immutable tariff/reservation; client
duration cannot reduce it. The existing worker signs job-bound reference reads,
submits the provider task and delivers moderated artifacts to account history.
Production and the production release view remain closed. No provider calls move
into the API, and no schema, admission baseline or ledger semantics change.
See docs/VIDEO_GENERATION.md and docs/runbooks/DEV.md for limits and verification.
