import type { Metadata } from "next";
import { SignUpForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignUpPage() {
  return (
    <div>
      <div className="mb-7">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-600">Start in under a minute</p>
        <h2 className="text-[28px] font-semibold tracking-[-0.035em] text-slate-950">Create your business account</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Every business gets an isolated workspace, secure quotation links and its own Claude MCP key.
        </p>
      </div>
      <SignUpForm />
    </div>
  );
}
