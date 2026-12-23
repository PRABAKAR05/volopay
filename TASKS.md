# QuoteFlow release tracker

Updated: 2026-12-23

| Workstream | Status | Evidence / next gate |
| --- | --- | --- |
| Repository baseline | In progress | Git initialized locally; first commit deferred until verification artifacts are reviewed. |
| TypeScript | Passed | `npm run typecheck` exited successfully on 2026-12-23. |
| Unit tests | Passed | `npm run test` completed 27/27 tests after the Vitest ESM configuration fix. |
| Integration and MCP tests | Passed | Under Node 22, `npm run verify` completed 27 unit and 34 integration tests; `npm run test:mcp` completed 11 MCP transport/auth tests. |
| Production build | Passed | `npm run build` completed successfully using Next 15's supported default Webpack mode. |
| UI / accessibility | Partially verified | Static specialist audit completed; rendered desktop/mobile checks were paused when manual Chrome input was detected. |
| Security / database | Passed for automated scope | Static audit found no Critical/High issue; Node 22 integration tests verified RLS, lifecycle, booking/payment concurrency, and MCP secrets. |
| Deployment / Claude | Blocked | No hosting credentials, public URL, or Claude connector session are available in the workspace. |
| Documentation / CI | In progress | README, contributor guidance, demo/MCP/submission/verification docs, and baseline CI were added; CI execution requires a remote repository. |

## Release gates

- [x] Repository health: lint, typecheck, unit tests, and production build executed successfully.
- [x] Core workflow: MCP quotation, lifecycle, booking, and payment rules verified against the live local stack. Browser-driven manual workflow remains unrecorded.
- [x] Security: tenant isolation and concurrent booking/payment constraints verified; no unresolved Critical/High automated finding.
- [ ] UI: desktop and mobile rendered checks recorded.
- [ ] Production: HTTPS deployment and remote MCP endpoint verified.
- [ ] Claude: actual Claude connector invoked the deployed MCP endpoint.
- [x] Submission documentation: README, demo script, MCP setup, verification report, and pitch outline are prepared. Deployment-specific submission values remain unverified.
