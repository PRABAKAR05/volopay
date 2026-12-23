"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { CopyButton, FormAlert } from "@/components/form-controls";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTimeIndia } from "@/lib/dates";

type KeyInfo = {
  last4: string | null;
  createdAt: string | null;
  lastUsedAt: string | null;
  lastTool: string | null;
};

type TokenApiResponse = {
  token?: string;
  last4?: string;
  createdAt?: string;
  revoked?: boolean;
  endpoint?: string;
  error?: string;
  message?: string;
};

export function McpKeyManager({
  endpoint,
  initialLast4,
  initialCreatedAt,
  initialLastUsedAt,
  initialLastTool,
}: {
  endpoint: string;
  initialLast4: string | null;
  initialCreatedAt: string | null;
  initialLastUsedAt: string | null;
  initialLastTool: string | null;
}) {
  const router = useRouter();
  const [keyInfo, setKeyInfo] = useState<KeyInfo>({
    last4: initialLast4,
    createdAt: initialCreatedAt,
    lastUsedAt: initialLastUsedAt,
    lastTool: initialLastTool,
  });
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [busy, setBusy] = useState<"generate" | "revoke" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function callApi(action: "generate" | "revoke") {
    setError(null);
    setBusy(action);
    try {
      const response = await fetch("/api/integrations/mcp-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as TokenApiResponse;
      if (!response.ok) {
        setError(data.message ?? "Could not update the MCP key. Please try again.");
        return;
      }

      if (action === "revoke") {
        setKeyInfo({ last4: null, createdAt: null, lastUsedAt: null, lastTool: null });
        setRevealedToken(null);
        router.refresh();
        return;
      }

      if (!data.token || !data.last4) {
        setError("The server did not return a key. Please try again.");
        return;
      }
      setKeyInfo({
        last4: data.last4,
        createdAt: data.createdAt ?? new Date().toISOString(),
        lastUsedAt: null,
        lastTool: null,
      });
      setRevealedToken(data.token);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  function handleGenerate() {
    if (keyInfo.last4) {
      const ok = window.confirm(
        "Regenerate your MCP key? The existing key will stop working immediately. Any Claude connector using it must be updated with the new key."
      );
      if (!ok) return;
    }
    void callApi("generate");
  }

  function handleRevoke() {
    const ok = window.confirm(
      "Revoke your MCP key? Claude will no longer be able to access this QuoteFlow workspace. You can generate a new key later."
    );
    if (!ok) return;
    void callApi("revoke");
  }

  const hasKey = Boolean(keyInfo.last4);

  return (
    <div className="space-y-4">
      <Card
        className="gap-0 overflow-hidden rounded-2xl border-slate-200/80 bg-white py-0 shadow-[0_1px_2px_rgba(15,27,51,0.04)]"
        data-testid="mcp-key-card"
      >
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 px-5 py-4.5">
          <div>
            <CardTitle className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-slate-900">
              <span className="flex size-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <KeyRound className="size-4" />
              </span>
              Your MCP key
            </CardTitle>
            <p className="mt-1.5 text-xs leading-5 text-slate-500">
              Authenticates Claude as your business. Only a SHA-256 hash is stored; the full key is shown once.
            </p>
          </div>
          <span
            className={
              hasKey
                ? "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                : "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
            }
            data-testid="mcp-key-status"
          >
            <span className={hasKey ? "size-1.5 rounded-full bg-emerald-500" : "size-1.5 rounded-full bg-slate-400"} />
            {hasKey ? `Key active · ••••${keyInfo.last4}` : "No active key"}
          </span>
        </CardHeader>
        <CardContent className="p-5">
          {error ? (
            <FormAlert tone="error" className="mb-4">
              {error}
            </FormAlert>
          ) : null}

          {revealedToken ? (
            <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-4" data-testid="mcp-token-reveal">
              <p className="flex items-start gap-2 text-sm font-semibold text-amber-950">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                Copy this key now — it will not be shown again
              </p>
              <p className="mt-1 text-xs leading-5 text-amber-900/80">
                QuoteFlow stores only a hash. If you lose this key, regenerate a new one and update Claude.
              </p>
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-white p-2 pl-3">
                <code
                  className="min-w-0 flex-1 select-all break-all font-mono text-[12px] leading-5 text-slate-800"
                  data-testid="mcp-token-value"
                >
                  {revealedToken}
                </code>
                <CopyButton
                  value={revealedToken}
                  size="sm"
                  label="Copy key"
                  copiedLabel="Copied"
                  className="h-8 shrink-0 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => setRevealedToken(null)}
                className="mt-2.5 text-xs font-semibold text-amber-900 underline-offset-4 hover:underline"
              >
                I have saved this key — hide it
              </button>
            </div>
          ) : null}

          {hasKey ? (
            <dl className="mb-4 grid gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">Key created</dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {keyInfo.createdAt ? `${formatDateTimeIndia(keyInfo.createdAt)} IST` : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-slate-500">Last tool use</dt>
                <dd className="mt-1 font-medium text-slate-800">
                  {keyInfo.lastUsedAt ? (
                    <>
                      {keyInfo.lastTool ? <span className="font-mono text-xs">{keyInfo.lastTool}</span> : "Used"} ·{" "}
                      {formatDateTimeIndia(keyInfo.lastUsedAt)} IST
                    </>
                  ) : (
                    <span className="font-normal text-slate-500">Not used yet</span>
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-xs leading-5 text-slate-600">
              <Eye className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
              Generate a key, then add the endpoint and key to Claude. This page only shows the last four characters
              after the key is created — it never pretends a connection is live when it has not been used.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              onClick={handleGenerate}
              disabled={busy !== null}
              className="h-10 rounded-xl shadow-[0_8px_20px_-10px_rgba(37,99,235,0.9)]"
              data-testid="mcp-generate-button"
            >
              {busy === "generate" ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Generating…
                </>
              ) : hasKey ? (
                <>
                  <RefreshCw className="size-4" />
                  Regenerate key
                </>
              ) : (
                <>
                  <KeyRound className="size-4" />
                  Generate MCP key
                </>
              )}
            </Button>
            {hasKey ? (
              <Button
                type="button"
                variant="outline"
                onClick={handleRevoke}
                disabled={busy !== null}
                className="h-10 rounded-xl border-rose-200 bg-white text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                data-testid="mcp-revoke-button"
              >
                {busy === "revoke" ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Revoking…
                  </>
                ) : (
                  <>
                    <Trash2 className="size-4" />
                    Revoke key
                  </>
                )}
              </Button>
            ) : null}
            <span className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-500">
              <ShieldCheck className="size-3.5 text-slate-400" />
              Regenerating invalidates the previous key immediately
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-900">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
        <p>
          <span className="font-semibold">Endpoint ready:</span>{" "}
          <code className="break-all font-mono text-[11px]">{endpoint}</code> — the key is sent in the{" "}
          <code className="font-mono text-[11px]">Authorization: Bearer &lt;key&gt;</code> header, never in the URL.
        </p>
      </div>
    </div>
  );
}
