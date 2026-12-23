"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { signInAction, type AuthActionState } from "@/app/(auth)/actions";
import { FieldError, FormAlert, SubmitButton } from "@/components/form-controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ next, initialError }: { next?: string; initialError?: string }) {
  const [state, formAction] = useActionState<AuthActionState, FormData>(signInAction, null);
  const [showPassword, setShowPassword] = useState(false);
  const errors = state?.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next ?? ""} />
      {initialError ? <FormAlert tone="error">{initialError}</FormAlert> : null}
      {state?.error ? <FormAlert tone="error">{state.error}</FormAlert> : null}

      <div>
        <Label htmlFor="email" className="mb-1.5 text-[13px] font-medium text-slate-800">
          Work email
        </Label>
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@yourbusiness.in"
          required
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
          className="h-11 rounded-xl border-slate-300 bg-white px-3.5 text-[15px] shadow-xs placeholder:text-slate-400"
        />
        <FieldError id="email-error" message={errors.email?.[0]} />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <Label htmlFor="password" className="text-[13px] font-medium text-slate-800">
            Password
          </Label>
        </div>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            placeholder="Enter your password"
            required
            aria-invalid={Boolean(errors.password)}
            aria-describedby={errors.password ? "password-error" : undefined}
            className="h-11 rounded-xl border-slate-300 bg-white px-3.5 pr-11 text-[15px] shadow-xs placeholder:text-slate-400"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <FieldError id="password-error" message={errors.password?.[0]} />
      </div>

      <SubmitButton pendingLabel="Signing in…" className="h-11 w-full rounded-xl text-[15px] shadow-[0_8px_20px_-8px_rgba(37,99,235,0.85)]">
        <LockKeyhole className="size-4" />
        Sign in
      </SubmitButton>

      <p className="text-center text-sm text-slate-600">
        New to QuoteFlow?{" "}
        <a href="/signup" className="font-semibold text-blue-700 underline-offset-4 hover:underline">
          Create your business account
        </a>
      </p>
    </form>
  );
}
