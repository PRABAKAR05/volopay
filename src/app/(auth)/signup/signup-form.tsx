"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff, UserPlus } from "lucide-react";
import { signUpAction, type AuthActionState } from "@/app/(auth)/actions";
import { FieldError, FormAlert, SubmitButton } from "@/components/form-controls";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const inputClass =
  "h-11 rounded-[var(--radius-control)] border-input bg-card px-3.5 text-[15px] placeholder:text-muted-foreground";

export function SignUpForm() {
  const [state, formAction] = useActionState<AuthActionState, FormData>(signUpAction, null);
  const [showPassword, setShowPassword] = useState(false);
  const errors = state?.fieldErrors ?? {};

  if (state?.message) {
    return (
      <div className="space-y-5">
        <FormAlert tone="success">{state.message}</FormAlert>
        <a
          href="/login"
          className="inline-flex h-11 w-full items-center justify-center rounded-[var(--radius-control)] bg-primary px-4 text-[15px] font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Continue to sign in
        </a>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state?.error ? <FormAlert tone="error">{state.error}</FormAlert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="fullName" className="mb-1.5 text-[13px] font-medium text-foreground">
            Full name
          </Label>
          <Input
            id="fullName"
            name="fullName"
            autoComplete="name"
            placeholder="Arun Kumar"
            required
            aria-invalid={Boolean(errors.fullName)}
            className={inputClass}
          />
          <FieldError message={errors.fullName?.[0]} />
        </div>
        <div>
          <Label htmlFor="businessName" className="mb-1.5 text-[13px] font-medium text-foreground">
            Business name
          </Label>
          <Input
            id="businessName"
            name="businessName"
            autoComplete="organization"
            placeholder="Bloom Events"
            required
            aria-invalid={Boolean(errors.businessName)}
            className={inputClass}
          />
          <FieldError message={errors.businessName?.[0]} />
        </div>
      </div>

      <div>
        <Label htmlFor="email" className="mb-1.5 text-[13px] font-medium text-foreground">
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
          className={inputClass}
        />
        <FieldError message={errors.email?.[0]} />
      </div>

      <div>
        <Label htmlFor="password" className="mb-1.5 text-[13px] font-medium text-foreground">
          Password
        </Label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            required
            aria-invalid={Boolean(errors.password)}
            aria-describedby="password-help"
            className={`${inputClass} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        <p id="password-help" className="mt-1.5 text-xs leading-5 text-muted-foreground">
          Use 8+ characters with at least one letter and one number.
        </p>
        <FieldError message={errors.password?.[0]} />
      </div>

      <SubmitButton
        pendingLabel="Creating account…"
        className="mt-1 h-11 w-full rounded-[var(--radius-control)] text-[15px]"
      >
        <UserPlus className="size-4" />
        Create business account
      </SubmitButton>

      <p className="pt-1 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <a href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">
          Sign in
        </a>
      </p>
    </form>
  );
}
