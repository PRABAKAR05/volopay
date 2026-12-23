# QuoteFlow release tracker

Updated: 2026-12-23

| Workstream | Status | Evidence / next gate |
| --- | --- | --- |
| Repository baseline | In progress | Git initialized locally; first commit deferred until verification artifacts are reviewed. |
| TypeScript | Passed | `npm run typecheck` exited successfully on 2026-12-23. |
| Unit tests | Passed | `npm run test` completed 27/27 tests after the Vitest ESM configuration fix. |
| Integration and MCP tests | Blocked | Local Supabase Docker services are healthy, but Node 20 fails before either suite begins because the installed Supabase client needs Node 22 native WebSocket support. |
| Production build | Passed | `npm run build` completed successfully using Next 15's supported default Webpack mode. |
| UI / accessibility | Partially verified | Static specialist audit completed; rendered desktop/mobile checks are blocked because this environment forbids browser and shell loopback access. |
| Security / database | Partially verified | Static audit found no Critical/High issue; live RLS/MCP verification awaits a Node 22 test runtime. |
| Deployment / Claude | Blocked | No hosting credentials, public URL, or Claude connector session are available in the workspace. |
| Documentation / CI | In progress | README, contributor guidance, demo/MCP/submission/verification docs, and baseline CI were added; CI execution requires a remote repository. |

## Release gates

- [x] Repository health: lint, typecheck, unit tests, and production build executed successfully.
- [ ] Core workflow: manual and MCP quotation through payment verified against a live local stack.
- [ ] Security: tenant isolation and concurrent booking/payment constraints verified; no unresolved Critical/High findings.
- [ ] UI: desktop and mobile rendered checks recorded.
- [ ] Production: HTTPS deployment and remote MCP endpoint verified.
- [ ] Claude: actual Claude connector invoked the deployed MCP endpoint.
- [x] Submission documentation: README, demo script, MCP setup, verification report, and pitch outline are prepared. Deployment-specific submission values remain unverified.
