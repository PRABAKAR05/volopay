# QuoteFlow

QuoteFlow is a quotation, booking, and payment workspace for event-service businesses such as decorators and caterers. It gives a business one persistent workflow: create a quote manually or through an MCP client, edit it, publish a secure customer link, record customer acceptance, confirm an event date, and track payments.

## Product workflow

```text
MCP client creates draft -> owner edits -> owner publishes -> customer accepts
    -> owner confirms booking -> owner records payments
```

QuoteFlow stores the business records and applies financial and booking rules. It does not run AI inference and does not require AI-provider API keys. An MCP client such as Claude can call QuoteFlow's remote tools, but the application remains useful after that conversation ends.

## Architecture

```text
Next.js App Router UI + server actions
          |
          +-- Supabase Auth, Postgres, RLS, SQL RPCs
          |
          +-- /api/mcp (Streamable HTTP + bearer credential)
```

The database owns lifecycle transitions, totals, booking conflicts, and payment ceilings. Browser clients do not receive the Supabase service-role key.

## Stack

- Next.js 15, React 19, TypeScript, Tailwind CSS
- Supabase Auth and PostgreSQL
- Zod validation and integer-paise financial calculations
- Model Context Protocol TypeScript SDK using Streamable HTTP
- Vitest unit tests plus database and MCP integration scripts

## Local setup

Prerequisites: Node.js 22 or later, Docker Desktop for local Supabase, and the Supabase CLI.

```powershell
npm ci
Copy-Item .env.example .env.local
npx supabase start
npx supabase db reset
npm run dev
```

Populate `.env.local` with the local Supabase URL, anonymous key, and service-role key from `npx supabase status`. Keep this file private. Set `NEXT_PUBLIC_APP_URL=http://localhost:3000` for local development.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser-safe Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key for owner-scoped RPCs and MCP authentication |
| `NEXT_PUBLIC_APP_URL` | Canonical app origin used in public links and MCP responses |

`DATABASE_URL` is optional for integration tests; local Supabase defaults to port 54322. Demo seed values are described in `.env.example`.

## Commands

```bash
npm run lint
npm run typecheck
npm run test
npm run test:integration   # requires Supabase
npm run test:mcp           # requires Supabase and a running QuoteFlow app
npm run verify             # typecheck + unit + integration
npm run build
```

The current execution status is in [TASKS.md](TASKS.md). Read [docs/VERIFICATION.md](docs/VERIFICATION.md) before treating any local command as release evidence.

## MCP connection

QuoteFlow exposes a stateless Streamable HTTP endpoint at `/api/mcp`. Generate an MCP key on the Integrations page, keep it private, then configure an MCP-capable client:

```bash
claude mcp add --transport http quoteflow https://YOUR_APP_ORIGIN/api/mcp --header "Authorization: Bearer YOUR_MCP_KEY"
```

The available tools are `check_availability`, `create_quote`, and `get_quote_status`. Details and a verification procedure are in [docs/MCP_SETUP.md](docs/MCP_SETUP.md).

## Security model

- Authenticated owners are isolated through PostgreSQL RLS and owner-scoped service operations.
- Public quotes use unguessable tokens and a published snapshot; publishing locks editable content.
- MCP keys use 32 random bytes and are stored only as SHA-256 hashes. Regeneration and revocation invalidate old keys.
- Confirmed bookings are unique per owner and event date. Payment recording uses authoritative totals and concurrency controls.

## Deployment

Deploy to a HTTPS-capable Next.js host, configure the four runtime variables there, then apply the migration in `supabase/migrations/` to the target Supabase project. Never commit demo credentials or MCP credentials. The production checklist is in [docs/SUBMISSION.md](docs/SUBMISSION.md).

## Project documents

- [MCP configuration](docs/MCP_SETUP.md)
- [Demo script](docs/DEMO_SCRIPT.md)
- [Verification record](docs/VERIFICATION.md)
- [Submission handoff](docs/SUBMISSION.md)
