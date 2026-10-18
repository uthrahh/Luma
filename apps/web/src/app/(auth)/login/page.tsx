"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  loginSchema,
  resetRequestSchema,
  signupSchema,
  type LoginInput,
  type ResetRequestInput,
  type SignupInput,
} from "@/lib/authSchemas";
import { createClient } from "@/lib/supabase/client";
import { TextField } from "@/components/ui/TextField";
import { Button } from "@/components/ui/Button";

type Mode = "signin" | "signup" | "reset";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <AuthCard />
    </Suspense>
  );
}

/** Same-origin relative paths only, so ?next= can't bounce users off-site. */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/home";
}

function AuthCard() {
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>("signin");
  const next = safeNext(searchParams.get("next"));
  const linkError = searchParams.get("error") === "link";

  return (
    <div className="space-y-6 animate-rise-in">
      {linkError && (
        <p role="alert" className="rounded-xl2 bg-accent/10 px-4 py-3 text-sm text-ink">
          That link has expired or was already used. Request a new one below.
        </p>
      )}
      {mode === "signin" && <SignInForm next={next} onMode={setMode} />}
      {mode === "signup" && <SignUpForm next={next} onMode={setMode} />}
      {mode === "reset" && <ResetForm onMode={setMode} />}
    </div>
  );
}

function LinkButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="focus-ring font-medium text-accent">
      {children}
    </button>
  );
}

function SignInForm({ next, onMode }: { next: string; onMode: (m: Mode) => void }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });

  async function onSubmit(values: LoginInput) {
    setServerError(null);
    const { error } = await createClient().auth.signInWithPassword(values);
    if (error) {
      setServerError(error.message);
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <>
      <div>
        <h1 className="font-display text-2xl text-ink">Welcome back</h1>
        <p className="text-sm text-ink-soft">Sign in to pick up where you left off.</p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <TextField label="Email" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          {...register("password")}
          error={errors.password?.message}
        />
        {serverError ? (
          <p role="alert" className="text-sm text-red-500">
            {serverError}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <div className="flex justify-between text-sm text-ink-soft">
        <LinkButton onClick={() => onMode("reset")}>Forgot password?</LinkButton>
        <span>
          New here? <LinkButton onClick={() => onMode("signup")}>Create account</LinkButton>
        </span>
      </div>
    </>
  );
}

function SignUpForm({ next, onMode }: { next: string; onMode: (m: Mode) => void }) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupInput>({ resolver: zodResolver(signupSchema) });

  async function onSubmit({ fullName, email, password }: SignupInput) {
    setServerError(null);
    const { data, error } = await createClient().auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) {
      setServerError(error.message);
      return;
    }
    // No session means the project requires email confirmation first.
    if (!data.session) {
      setCheckEmail(true);
      return;
    }
    router.push(next);
    router.refresh();
  }

  if (checkEmail) {
    return (
      <div>
        <h1 className="font-display text-2xl text-ink">Check your email</h1>
        <p className="mt-1 text-sm text-ink-soft">
          We sent a confirmation link. Open it to finish creating your account, then{" "}
          <LinkButton onClick={() => onMode("signin")}>sign in</LinkButton>.
        </p>
      </div>
    );
  }

  return (
    <>
      <div>
        <h1 className="font-display text-2xl text-ink">Create your account</h1>
        <p className="text-sm text-ink-soft">Just so Luma can remember your stuff.</p>
      </div>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <TextField label="Name" autoComplete="name" {...register("fullName")} error={errors.fullName?.message} />
        <TextField label="Email" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          {...register("password")}
          error={errors.password?.message}
        />
        {serverError ? (
          <p role="alert" className="text-sm text-red-500">
            {serverError}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Creating…" : "Create account"}
        </Button>
      </form>
      <p className="text-center text-sm text-ink-soft">
        Already have an account? <LinkButton onClick={() => onMode("signin")}>Sign in</LinkButton>
      </p>
    </>
  );
}

function ResetForm({ onMode }: { onMode: (m: Mode) => void }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetRequestInput>({ resolver: zodResolver(resetRequestSchema) });

  async function onSubmit({ email }: ResetRequestInput) {
    setServerError(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/auth/update-password`,
    });
    if (error) {
      setServerError(error.message);
      return;
    }
    setSent(true);
  }

  return (
    <>
      <div>
        <h1 className="font-display text-2xl text-ink">Reset your password</h1>
        <p className="text-sm text-ink-soft">
          {sent ? "If that email has an account, a reset link is on its way." : "We'll email you a link to set a new one."}
        </p>
      </div>
      {!sent && (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <TextField label="Email" type="email" autoComplete="email" {...register("email")} error={errors.email?.message} />
          {serverError ? (
            <p role="alert" className="text-sm text-red-500">
              {serverError}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? "Sending…" : "Send reset link"}
          </Button>
        </form>
      )}
      <p className="text-center text-sm text-ink-soft">
        <LinkButton onClick={() => onMode("signin")}>Back to sign in</LinkButton>
      </p>
    </>
  );
}
