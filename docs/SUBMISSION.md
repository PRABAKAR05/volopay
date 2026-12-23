# Submission handoff

Fill this document only after the corresponding item has been verified.

| Item | Status | Value / evidence |
| --- | --- | --- |
| Live HTTPS URL | Not deployed | — |
| Demo-account credentials | Not prepared | Keep private; do not commit here. |
| Remote MCP endpoint | Not deployed | — |
| Claude connection | Not verified | Requires a real authenticated Claude session. |
| Source repository URL | Not published | Local Git repository initialized only. |
| Demo video URL | Not recorded | — |

## Production checklist

1. Provision a dedicated Supabase project and apply `supabase/migrations/20261223000001_init.sql`.
2. Create a non-sensitive demo business account.
3. Deploy the Next.js app to an HTTPS-capable provider. Configure required variables in encrypted environment settings.
4. Set `NEXT_PUBLIC_APP_URL` to the exact canonical HTTPS origin.
5. Verify signup, quote creation, public acceptance, booking, payment, MCP initialization, tool discovery, and revoked-key rejection against production.
6. Connect an authenticated Claude client using [MCP_SETUP.md](MCP_SETUP.md) and verify a created quote appears in the intended owner dashboard.
7. Store private demo credentials and MCP keys in the submission channel or a password manager, never this repository.

## Known release limitations

At documentation creation time, the workspace has no public deployment, no verified Claude connector session, and no runnable local Supabase stack. See [VERIFICATION.md](VERIFICATION.md) for current evidence.
