# QuoteFlow contributor guidance

- Preserve the required workflow: MCP draft -> owner edit -> publish -> customer acceptance -> booking confirmation -> payment.
- Do not add AI inference or AI-provider API keys to the deployed application.
- Never expose `SUPABASE_SERVICE_ROLE_KEY`, customer data, or MCP bearer keys to the client, logs, documentation, or version control.
- Keep authoritative financial, lifecycle, payment, and booking-conflict checks server-side or in database RPCs. Do not trust browser or MCP-submitted totals.
- Do not weaken RLS, SQL grants, public-token entropy, or concurrency protections to satisfy a test.
- Use integer minor units for money and Asia/Kolkata business-date behavior.
- Run focused checks for every change, then record actual outcomes in `TASKS.md` or `docs/VERIFICATION.md`. A blocked or unrun test is not a pass.
- Do not publish repositories, deployments, or credentials without the owner’s authorization.
