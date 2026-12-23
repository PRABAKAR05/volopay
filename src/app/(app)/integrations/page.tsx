import type { Metadata } from "next";
import {
  ArrowRight,
  CalendarCheck2,
  CheckCircle2,
  FilePlus2,
  Info,
  ListChecks,
  PlugZap,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
} from "lucide-react";
import { CopyButton } from "@/components/form-controls";
import { McpKeyManager } from "@/components/mcp-key-manager";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireProfile } from "@/lib/auth";
import { getAppUrl, isLocalAppUrl } from "@/lib/env";

export const metadata: Metadata = { title: "Claude integration" };

const TOOLS = [
  {
    name: "check_availability",
    icon: CalendarCheck2,
    description:
      "Checks whether event_date already has a confirmed booking for your business. Drafts, published and accepted quotes never block a date.",
    input: "event_date",
  },
  {
    name: "create_quote",
    icon: FilePlus2,
    description:
      "Creates a DRAFT quotation from client, event and service items. QuoteFlow validates inputs and calculates every total, discount, tax and advance.",
    input: "client_name, event_name, event_date, event_venue, items, optional pricing & terms",
  },
  {
    name: "get_quote_status",
    icon: ListChecks,
    description:
      "Returns status, authoritative grand total, recorded payments, outstanding balance and booking status for one quotation.",
    input: "quote_id (UUID or quote number)",
  },
];

export default async function IntegrationsPage() {
  const { profile } = await requireProfile();
  const endpoint = `${getAppUrl()}/api/mcp`;
  const local = isLocalAppUrl(getAppUrl());

  const claudeCodeCommand = `claude mcp add --transport http quoteflow ${endpoint} --header "Authorization: Bearer <YOUR_MCP_KEY>"`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Claude integration"
        title="Let Claude draft quotations for you"
        description="QuoteFlow exposes a remote MCP server over Streamable HTTP. Claude gathers the requirements, calls the tools, and saves a validated draft in your workspace. All pricing and business rules stay inside QuoteFlow."
        actions={
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-xs">
            <PlugZap className="size-3.5 text-blue-600" />
            Remote MCP · Streamable HTTP
          </span>
        }
      />

      {local ? (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-[13px] leading-5 text-amber-900">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>
            <span className="font-semibold">Local development endpoint:</span>{" "}
            <code className="break-all font-mono text-xs">{endpoint}</code>. Claude runs in the cloud and cannot reach
            localhost, so local MCP calls must come from an MCP client on this machine (or via a tunnel). Deploy QuoteFlow
            to a public HTTPS URL to connect Claude directly.
          </p>
        </div>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          <Card
            className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04),0_20px_50px_-40px_rgba(15,27,51,0.35)]"
            data-testid="mcp-connection-card"
          >
            <CardHeader className="border-b border-slate-100 bg-gradient-to-br from-slate-50 to-white px-5 py-4.5">
              <CardTitle className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                <span className="flex size-7 items-center justify-center rounded-lg bg-slate-950 text-white">
                  <PlugZap className="size-4" />
                </span>
                Connection details
              </CardTitle>
              <p className="mt-1.5 text-xs leading-5 text-slate-500">
                Use these two values in Claude. Never share your MCP key or paste it into a public chat.
              </p>
            </CardHeader>
            <CardContent className="space-y-4 p-5">
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Transport</p>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
                  <span className="font-medium text-slate-800">Streamable HTTP · stateless POST endpoint</span>
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600">
                    POST
                  </span>
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">MCP endpoint URL</p>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 pl-3.5">
                  <code
                    className="min-w-0 flex-1 select-all break-all font-mono text-[12px] leading-5 text-slate-700"
                    data-testid="mcp-endpoint"
                  >
                    {endpoint}
                  </code>
                  <CopyButton
                    value={endpoint}
                    size="sm"
                    label="Copy URL"
                    copiedLabel="Copied"
                    className="h-8 shrink-0 rounded-lg bg-white text-xs"
                  />
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">Authentication</p>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
                  <code className="block break-all font-mono text-[12px] leading-5 text-slate-700">
                    Authorization: Bearer &lt;YOUR_MCP_KEY&gt;
                  </code>
                  <p className="mt-1.5 text-[11.5px] leading-5 text-slate-500">
                    Required on every MCP request. Keys start with <code className="font-mono text-[11px]">qf_live_</code>.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <McpKeyManager
            endpoint={endpoint}
            initialLast4={profile.mcp_token_last4}
            initialCreatedAt={profile.mcp_token_created_at}
            initialLastUsedAt={profile.mcp_last_used_at}
            initialLastTool={profile.mcp_last_tool}
          />

          <Card className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
            <CardHeader className="border-b border-slate-100 px-5 py-4.5">
              <CardTitle className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                <span className="flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <TerminalSquare className="size-4" />
                </span>
                Connect Claude
              </CardTitle>
              <p className="mt-1.5 text-xs leading-5 text-slate-500">
                Use the Claude custom connector, or add the remote server from Claude Code.
              </p>
            </CardHeader>
            <CardContent className="space-y-5 p-5">
              <ol className="space-y-4">
                <li className="flex gap-3.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                    1
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Generate and copy your MCP key</p>
                    <p className="mt-0.5 text-[13px] leading-6 text-slate-600">
                      Click <span className="font-medium text-slate-800">Generate MCP key</span> above and copy it from
                      the one-time reveal box.
                    </p>
                  </div>
                </li>
                <li className="flex gap-3.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                    2
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">Add QuoteFlow as a custom connector in Claude</p>
                    <p className="mt-0.5 text-[13px] leading-6 text-slate-600">
                      Open Claude settings → <span className="font-medium text-slate-800">Connectors</span> →{" "}
                      <span className="font-medium text-slate-800">Add custom connector</span>. Enter a name such as
                      &quot;QuoteFlow&quot;, paste the endpoint URL{" "}
                      <code className="break-all font-mono text-[11.5px] text-slate-700">{endpoint}</code>, and paste the
                      key as the bearer credential using the custom header option:{" "}
                      <code className="font-mono text-[11.5px] text-slate-700">Authorization: Bearer &lt;key&gt;</code>.
                      Connector setup labels can vary slightly by Claude plan and release; the endpoint and header above
                      are what QuoteFlow requires.
                    </p>
                    <div className="mt-2.5">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                        Or use Claude Code from your terminal
                      </p>
                      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-950 p-3 pl-3.5">
                        <code className="min-w-0 flex-1 select-all break-all font-mono text-[11.5px] leading-5 text-slate-200">
                          {claudeCodeCommand}
                        </code>
                        <CopyButton
                          value={claudeCodeCommand}
                          size="sm"
                          label="Copy"
                          copiedLabel="Copied"
                          className="h-8 shrink-0 border-white/15 bg-white/10 text-xs text-white hover:bg-white/15 hover:text-white"
                        />
                      </div>
                    </div>
                  </div>
                </li>
                <li className="flex gap-3.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">
                    3
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Enable the connector in a Claude chat and ask</p>
                    <p className="mt-0.5 text-[13px] leading-6 text-slate-600">
                      Claude will ask for any missing requirements, call <code className="font-mono text-[11.5px]">check_availability</code> and{" "}
                      <code className="font-mono text-[11.5px]">create_quote</code>, then give you the quote number,
                      total and a link to review and publish it.
                    </p>
                    <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[13px] leading-6 text-slate-700">
                      <span className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-500">
                        <Sparkles className="size-3.5" /> Try saying
                      </span>
                      &ldquo;Create a quotation for Arun&apos;s wedding on 14 Feb 2027 at Leela Palace, Chennai. Stage
                      decoration ₹35,000 and entrance decoration ₹25,000. Give 10% discount, 18% GST and 50% advance.
                      Validity 15 days.&rdquo;
                    </div>
                  </div>
                </li>
              </ol>

              <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3.5 text-[12.5px] leading-5 text-blue-900">
                <p className="font-semibold">What Claude can and cannot do</p>
                <p className="mt-1 text-blue-800">
                  Claude can check availability, create <span className="font-medium">draft</span> quotations and read
                  status or balances for your business. Claude cannot edit published quotes, publish or revoke links,
                  accept quotes on a customer&apos;s behalf, record payments, confirm bookings or cancel records. Those
                  actions stay with you in QuoteFlow.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
            <CardHeader className="border-b border-slate-100 px-5 py-4.5">
              <CardTitle className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
                <span className="flex size-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
                  <ListChecks className="size-4" />
                </span>
                Available tools
              </CardTitle>
              <p className="mt-1.5 text-xs leading-5 text-slate-500">
                Three focused tools. Claude handles the conversation; QuoteFlow validates and persists.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y divide-slate-100">
                {TOOLS.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <li key={tool.name} className="flex gap-3.5 px-5 py-4">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                        <Icon className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-mono text-[13px] font-semibold text-slate-900">{tool.name}</p>
                        <p className="mt-1 text-[12.5px] leading-5 text-slate-600">{tool.description}</p>
                        <p className="mt-1.5 break-words text-[11.5px] text-slate-500">
                          <span className="font-medium text-slate-600">Inputs:</span>{" "}
                          <span className="font-mono">{tool.input}</span>
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card className="gap-0 rounded-2xl border-slate-200/80 bg-slate-950 py-0 text-white shadow-[0_14px_36px_-24px_rgba(15,27,51,0.5)]">
            <CardContent className="p-5">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 text-blue-200">
                <ShieldCheck className="size-4.5" />
              </span>
              <p className="mt-3 text-sm font-semibold">Security model</p>
              <ul className="mt-2.5 space-y-2 text-[12.5px] leading-5 text-slate-300">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  256-bit random keys, stored only as SHA-256 hashes with the last four characters for recognition.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  Full key shown once at generation, never retrievable again.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  Sent in the <code className="font-mono text-[11px]">Authorization</code> header, not in the URL path —
                  so keys are not captured by URL access logs or browser history.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  Revoking or regenerating invalidates the previous key immediately.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-300" />
                  Per-IP and per-key rate limits protect the endpoint from abuse.
                </li>
              </ul>
            </CardContent>
          </Card>

          <Card className="gap-0 rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]">
            <CardContent className="p-5">
              <p className="text-sm font-semibold text-slate-900">Where Claude&apos;s numbers come from</p>
              <p className="mt-1.5 text-[12.5px] leading-5 text-slate-600">
                No AI or inference API runs inside QuoteFlow, and no OpenAI, Anthropic or Gemini key is needed. Claude
                only sends inputs such as items, quantities and prices. QuoteFlow validates them with Zod, then
                calculates subtotal, discount, taxable amount, tax, grand total and required advance using
                integer paise arithmetic on the server.
              </p>
              <div className="mt-3 flex items-center gap-2 text-[11.5px] font-medium text-blue-700">
                <ArrowRight className="size-3.5" />
                Omitted discount, tax and advance default to 0%. GST is never assumed.
              </div>
            </CardContent>
          </Card>

          <p className="px-1 text-[11.5px] leading-5 text-slate-500">
            After Claude creates a draft, open it from your dashboard to review, edit, publish and share. Creating a
            draft never reserves the event date.
          </p>
        </aside>
      </div>
    </div>
  );
}
