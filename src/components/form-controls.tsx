"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Check, CheckCircle2, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function FormAlert({
  tone = "error",
  children,
  className,
}: {
  tone?: "error" | "success" | "warning" | "info";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    error: "border-destructive/30 bg-destructive/10 text-destructive",
    success: "border-primary/30 bg-accent text-accent-foreground",
    warning: "border-[var(--color-gold)]/30 bg-[var(--color-gold-wash)] text-[var(--color-ink)]",
    info: "border-primary/30 bg-accent text-accent-foreground",
  } as const;
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm leading-5", tones[tone], className)}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-xs font-medium leading-5 text-destructive">
      {message}
    </p>
  );
}

type SubmitButtonProps = ComponentProps<typeof Button> & {
  pendingLabel?: string;
  children: ReactNode;
};

export function SubmitButton({ pendingLabel = "Please wait…", children, disabled, ...props }: SubmitButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || disabled} aria-disabled={pending || disabled} {...props}>
      {pending ? (
        <>
          <Loader2 className="size-4 motion-safe:animate-spin" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

export function ConfirmSubmitButton({
  confirmMessage,
  children,
  ...props
}: ComponentProps<typeof Button> & { confirmMessage: string; children: ReactNode }) {
  return (
    <Button
      type="submit"
      onClick={(event) => {
        if (!window.confirm(confirmMessage)) event.preventDefault();
      }}
      {...props}
    >
      {children}
    </Button>
  );
}

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  className,
  variant = "outline",
  size = "default",
  showIcon = true,
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  showIcon?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      let copiedOk = false;
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(value);
          copiedOk = true;
        } catch {
          // Clipboard permission can be denied even in a secure context; fall through to execCommand.
        }
      }
      if (!copiedOk) {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        copiedOk = document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      if (!copiedOk) {
        setCopied(false);
        return;
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Button type="button" variant={variant} size={size} onClick={copy} className={className} aria-live="polite">
      {showIcon ? copied ? <Check className="size-4" /> : <Copy className="size-4" /> : null}
      {copied ? copiedLabel : label}
    </Button>
  );
}
