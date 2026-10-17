"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ChevronDown,
  Clock3,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { Brand } from "@/components/shared/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoginIntelligenceVisual } from "@/features/auth/components/login-intelligence-visual";
import { authService } from "@/services/auth.service";
import type { AuthCapabilities } from "@/types/auth";

const ease = [0.22, 1, 0.36, 1] as const;

function ssoErrorMessage(code?: string) {
  if (!code) return "";
  if (code === "invalid_callback") return "The identity-provider response could not be verified. Start sign-in again.";
  if (code === "sso_failed")
    return "Enterprise SSO did not complete. If the problem continues, contact your identity administrator.";
  return "Enterprise SSO did not complete. Start sign-in again.";
}

export function LoginExperience({
  authCapabilities,
  returnTo = "/",
  ssoError,
}: {
  authCapabilities: AuthCapabilities;
  returnTo?: string;
  ssoError?: string;
}) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [breakGlassReason, setBreakGlassReason] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(ssoErrorMessage(ssoError));
  const ssoHref = useMemo(() => {
    const params = new URLSearchParams({ rememberMe: rememberMe ? "true" : "false", returnTo });
    return `/api/auth/oidc/start?${params.toString()}`;
  }, [rememberMe, returnTo]);
  const emergencyDisabledReason = !email.trim()
    ? "Enter the emergency account email."
    : !password
      ? "Enter the emergency account password."
      : breakGlassReason.trim().length < 12
        ? "Add a reason of at least 12 characters."
        : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const result = await authService.login({
        email: email.trim(),
        password,
        rememberMe: false,
        breakGlassReason: breakGlassReason.trim(),
        returnTo,
      });
      router.replace(result.redirectTo);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Emergency sign-in was not accepted.");
      setSubmitting(false);
    }
  }

  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="auth-entry-composition auth-login-composition"
      initial={false}
      transition={{ duration: reduced ? 0 : 0.42, ease }}
    >
      <section className="auth-intelligence-panel">
        <LoginIntelligenceVisual />
      </section>

      <section className="auth-signin-surface" aria-labelledby="login-heading">
        <div className="auth-signin-content">
          <header className="auth-signin-heading">
            <div className="auth-organization-context">
              <Brand compact />
              <span>
                <small>Organization workspace</small>
                <strong>{authCapabilities.tenantLabel}</strong>
              </span>
            </div>
            <h2 id="login-heading">Welcome back</h2>
            <p>Sign in to your INSIDEER EYE workspace.</p>
          </header>

          <AnimatePresence initial={false}>
            {error ? (
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="auth-error-state mt-5"
                exit={reduced ? undefined : { opacity: 0, y: -4 }}
                id="login-error"
                initial={false}
                key="login-error"
                role="alert"
                transition={{ duration: reduced ? 0 : 0.18, ease }}
              >
                <TriangleAlert aria-hidden="true" />
                <span>
                  <strong>Sign-in did not complete</strong>
                  <small>{error}</small>
                </span>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {authCapabilities.oidcEnabled ? (
            <div className="auth-provider-stack">
              <a
                className="auth-primary-action inline-flex items-center justify-center gap-2"
                href={ssoHref}
                onClick={() => setError("")}
              >
                <ShieldCheck /> <span>Continue with {authCapabilities.providerLabel}</span> <ArrowRight />
              </a>
              <label className="auth-remember-device">
                <input checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} type="checkbox" />
                <span>
                  <strong>Keep this browser signed in</strong>
                  <small>Uses the normal organization session policy. Do not enable on shared devices.</small>
                </span>
              </label>
            </div>
          ) : null}

          {authCapabilities.localBreakGlassEnabled ? (
            <div className={`auth-emergency-access ${authCapabilities.oidcEnabled ? "mt-5" : "mt-0"}`}>
              {!authCapabilities.oidcEnabled ? (
                <div className="auth-environment-note" role="status">
                  <ShieldCheck aria-hidden="true" />
                  <span>
                    <strong>Organization SSO is not configured for this environment.</strong>
                    <small>Audited emergency access remains available for authorized recovery.</small>
                  </span>
                </div>
              ) : null}

              <button
                aria-controls="emergency-access-panel"
                aria-expanded={emergencyOpen}
                aria-label="Emergency break-glass access"
                className="auth-emergency-toggle"
                onClick={() => {
                  setEmergencyOpen((value) => !value);
                  setError("");
                }}
                type="button"
              >
                <span>
                  <KeyRound aria-hidden="true" />
                  <span>
                    <strong>{authCapabilities.oidcEnabled ? "Emergency access" : "Use emergency access"}</strong>
                    <small>
                      {authCapabilities.oidcEnabled
                        ? "For identity-provider outage or documented recovery."
                        : "Reason required. Session is short-lived and audited."}
                    </small>
                  </span>
                </span>
                <ChevronDown aria-hidden="true" className={emergencyOpen ? "rotate-180" : ""} />
              </button>

              <AnimatePresence initial={false}>
                {emergencyOpen ? (
                  <motion.form
                    animate={{ opacity: 1, height: "auto" }}
                    className="auth-signin-form auth-emergency-form"
                    exit={reduced ? undefined : { opacity: 0, height: 0 }}
                    id="emergency-access-panel"
                    initial={false}
                    onSubmit={submit}
                    transition={{ duration: reduced ? 0 : 0.2, ease }}
                  >
                    <label className="auth-field">
                      <span>Emergency account email</span>
                      <Input
                        aria-describedby={error ? "login-error" : undefined}
                        aria-invalid={Boolean(error)}
                        autoComplete="username"
                        onChange={(event) => {
                          setEmail(event.target.value);
                          if (error) setError("");
                        }}
                        placeholder="admin@company.com"
                        required
                        type="email"
                        value={email}
                      />
                    </label>

                    <label className="auth-field" htmlFor="login-password">
                      <span>Password</span>
                      <div className="auth-password-control">
                        <Input
                          aria-describedby={error ? "login-error" : undefined}
                          aria-invalid={Boolean(error)}
                          autoComplete="current-password"
                          id="login-password"
                          onChange={(event) => {
                            setPassword(event.target.value);
                            if (error) setError("");
                          }}
                          required
                          type={showPassword ? "text" : "password"}
                          value={password}
                        />
                        <button
                          aria-controls="login-password"
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          aria-pressed={showPassword}
                          onClick={() => setShowPassword((value) => !value)}
                          type="button"
                        >
                          {showPassword ? <EyeOff /> : <Eye />}
                        </button>
                      </div>
                    </label>

                    <label className="auth-field">
                      <span>Emergency access reason</span>
                      <textarea
                        aria-describedby="break-glass-help"
                        className="auth-textarea"
                        maxLength={500}
                        minLength={12}
                        onChange={(event) => setBreakGlassReason(event.target.value)}
                        placeholder="Example: Identity provider outage INC-2041; temporary access required to restore authentication."
                        required
                        value={breakGlassReason}
                      />
                      <small id="break-glass-help">
                        Required for the security audit record.
                      </small>
                    </label>

                    <Button
                      aria-describedby="emergency-submit-help"
                      className="auth-primary-action"
                      disabled={submitting || Boolean(emergencyDisabledReason)}
                      type="submit"
                    >
                      {submitting ? <LoaderCircle className="animate-spin" /> : <KeyRound />}
                      <span>{submitting ? "Verifying emergency access…" : "Use emergency access"}</span>
                      {!submitting ? <ArrowRight /> : null}
                    </Button>
                    <small className="auth-submit-guidance" id="emergency-submit-help">
                      {submitting ? "Verifying the emergency account and recording the access reason." : emergencyDisabledReason}
                    </small>
                    <div className="auth-breakglass-facts" aria-label="Emergency session safeguards">
                      <span>
                        <Clock3 />
                        Short-lived
                      </span>
                      <span>
                        <Fingerprint />
                        Identity + reason audited
                      </span>
                      <span>
                        <ShieldCheck />
                        Never remembered
                      </span>
                    </div>
                  </motion.form>
                ) : null}
              </AnimatePresence>
            </div>
          ) : null}

          {!authCapabilities.oidcEnabled && !authCapabilities.localBreakGlassEnabled ? (
            <div className="auth-error-state mt-5" role="status">
              <TriangleAlert aria-hidden="true" />
              <span>
                <strong>No authentication provider configured</strong>
                <small>
                  Configure enterprise OIDC. Enable local break-glass only as an emergency recovery control.
                </small>
              </span>
            </div>
          ) : null}

          <div className="auth-session-footer" aria-label="Access trust information">
            <ShieldCheck aria-hidden="true" />
            <span>
              <strong>Protected sign-in</strong>
              <small>Encrypted session · Role-aware access · Audited sign-in</small>
            </span>
          </div>

          <p className="auth-account-switch">
            <Link href="/forgot-password">Trouble signing in?</Link>
            <span aria-hidden="true"> · </span>
            {authCapabilities.oidcEnabled ? (
              <>Account lifecycle is managed by your organization.</>
            ) : (
              <>
                Need access? <Link href="/register">Submit an access request</Link>
              </>
            )}
          </p>
        </div>
      </section>
    </motion.div>
  );
}
