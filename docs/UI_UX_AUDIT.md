# QuoteFlow UI/UX audit

Date: 2026-12-23

## Scope inspected

- Next App Router routes: authentication, dashboard, bookings, integrations, quotation editor/detail, and public quotation acceptance.
- Shared shell, forms, document, payment, MCP-token and shadcn/Base UI primitives.
- Existing global CSS, Motion dependency, and the Hallmark, Impeccable, Stageshow and frontend-design guidance.

## Baseline findings

1. The original surface language mixed a blue SaaS palette with slate/emerald/violet utility classes. This weakened product identity and made customer-facing and owner-facing views feel unrelated.
2. Dashboard, bookings, integrations and the editor relied on repeated rounded cards, uppercase micro-labels and icon containers. Financial and operational priority was therefore unclear at a glance.
3. Form controls were visually small, and shared primitives used broad transitions or translucent overlays. Keyboard focus existed, but there was no single durable motion and focus system.
4. The public quotation had the right information but read like an application screen instead of a prepared customer document.
5. Authentication carried promotional decorative copy and visual effects that were not necessary to complete an account task.
6. The existing design had mobile-aware utility classes, but no verified, system-wide responsive review at the requested breakpoints.

## Direction adopted

QuoteFlow will use an **event operations ledger** system: warm paper surfaces, ink typography, deep teal for committed actions and confirmed state, gold for attention, and red only for destructive state. Operational queues, tables, document sections and tabular financial figures create hierarchy; cards are reserved for bounded tasks rather than every group.

## Constraints preserved

- All Supabase authentication, server actions, MCP contracts, lifecycle rules, financial arithmetic, customer acceptance and booking-conflict checks remain unchanged.
- No new AI service, mock records, fake connection state, or client-side financial authority is introduced.
- Motion is limited to user-triggered state changes and respects reduced-motion preferences.

## Verification plan

Run lint, typecheck, unit tests, integration tests, MCP tests, production build, browser console checks and responsive screenshots after all page updates land. Unauthenticated screens can be browser-tested directly; protected owner workflows require the isolated test data flow.

## Current evidence

- `npm run lint` — passed.
- `npm run typecheck` — passed.
- `npm run test` — 27 tests passed.
- `npm run verify` — 34 integration checks passed, including RLS, booking conflicts, payment limits, published snapshots and MCP-token security.
- `npm run build` — passed with the production route-manifest compatibility guard.
- Hallmark static sweep — 30 remaining style-floor findings. These are tracked cleanup work in legacy booking, integration, MCP-key and quote-detail markup; they are not represented as a pass.
- Browser review — authentication route was inspected, but the browser surface is currently serving a stale cached local page while the local port cannot be enumerated from the verification environment. Fresh visual evidence for the latest build remains blocked until that local browser/server boundary is refreshed.
