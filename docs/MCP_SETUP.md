# Connecting an MCP client

## Prerequisites

Use a publicly deployed HTTPS QuoteFlow origin for remote clients. The local `http://localhost:3000/api/mcp` endpoint is suitable only for a client running on the same machine or through a secure development tunnel.

Sign in to QuoteFlow, open **Integrations**, and generate an MCP key. Copy the endpoint and key immediately. The endpoint is not itself a secret; the bearer key is. Treat it like a password and never include it in screenshots, source control, or public chat.

## Claude Code example

```bash
claude mcp add --transport http quoteflow https://YOUR_APP_ORIGIN/api/mcp --header "Authorization: Bearer YOUR_MCP_KEY"
```

Restart or reconnect the client if it does not refresh its MCP configuration. QuoteFlow's endpoint accepts `POST` Streamable HTTP requests and requires the `Authorization: Bearer` header on every call.

## Tools

| Tool | Use |
| --- | --- |
| `check_availability` | Checks the authenticated owner’s confirmed bookings for an event date. |
| `create_quote` | Creates a validated draft for the authenticated owner. QuoteFlow calculates financial totals itself. |
| `get_quote_status` | Returns the owner’s current status, totals, payments, balance, and booking status for one quote. |

## Demo prompt

> Create a quotation for Arun's wedding on February 14, 2027, in Chennai. Include stage decoration for ₹35,000, entrance decoration for ₹15,000, lighting for ₹10,000 and flowers for ₹20,000. Require a 30% advance. Check date availability and save it to QuoteFlow.

## Verification checklist

1. Connect the client with a newly generated key.
2. Initialize MCP and list tools; expect the three tools above.
3. Call `check_availability`, then create a draft and confirm it appears in the owner dashboard.
4. Regenerate or revoke the key and confirm the old key receives `401`.
5. Record the date, deployed URL, client, and result in `docs/VERIFICATION.md`.

No Claude connector verification is claimed until these actions are performed from an authenticated Claude session against a live HTTPS deployment.
