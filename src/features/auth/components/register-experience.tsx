"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Building2, CheckCircle2, FileText, LoaderCircle, Mail, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoginIntelligenceVisual } from "@/features/auth/components/login-intelligence-visual";
import { authService } from "@/services/auth.service";

export function RegisterExperience({ providerLabel, tenantLabel }: { providerLabel: string; tenantLabel: string }) {
  const reduced = useReducedMotion();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [department, setDepartment] = useState("");
  const [accessReason, setAccessReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setResult(null);
    try {
      const response = await authService.requestRegistration({
        fullName: fullName.trim(),
        email: email.trim(),
        organization: organization.trim(),
        department: department.trim(),
        accessReason: accessReason.trim(),
      });
      setResult({ ok: true, message: response.message });
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : "Access request could not be submitted." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.div animate={{ opacity: 1, y: 0 }} className="auth-entry-composition" initial={reduced ? false : { opacity: 0, y: 10 }} transition={{ duration: reduced ? 0 : 0.38 }}>
      <section className="auth-intelligence-panel"><LoginIntelligenceVisual /></section>
      <section className="auth-signin-surface" aria-labelledby="register-heading">
        <div className="auth-signin-content">
          <header className="auth-signin-heading">
            <div><p>Governed onboarding</p><h2 id="register-heading">Request organization access</h2><span>Tell the administrator who you are and why access is needed. This public workflow never creates credentials.</span></div>
            <span className="auth-lock-mark" aria-hidden="true"><ShieldCheck /></span>
          </header>

          <div className="auth-governance-note"><ShieldCheck /><span><strong>Target tenant · {tenantLabel}</strong><small>Approval and credential provisioning happen through the organization directory / {providerLabel}. The hostname determines the tenant boundary; form fields never choose tenant scope.</small></span></div>

          <form className="auth-signin-form" onSubmit={submit}>
            <label className="auth-field"><span>Full name</span><div className="auth-icon-field"><UserRound /><Input autoComplete="name" maxLength={120} onChange={(event) => setFullName(event.target.value)} placeholder="Jane Cooper" required value={fullName} /></div></label>
            <label className="auth-field"><span>Work email</span><div className="auth-icon-field"><Mail /><Input autoComplete="email" maxLength={240} onChange={(event) => setEmail(event.target.value)} placeholder="jane@company.com" required type="email" value={email} /></div></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="auth-field"><span>Business unit / company (optional)</span><div className="auth-icon-field"><Building2 /><Input maxLength={160} onChange={(event) => setOrganization(event.target.value)} placeholder="Business unit or legal entity" value={organization} /></div></label>
              <label className="auth-field"><span>Department / team</span><div className="auth-icon-field"><UsersRound /><Input maxLength={120} onChange={(event) => setDepartment(event.target.value)} placeholder="Security Operations" value={department} /></div></label>
            </div>
            <label className="auth-field"><span>Business reason / access needed</span><div className="auth-textarea-field"><FileText /><textarea className="auth-textarea" maxLength={1000} minLength={12} onChange={(event) => setAccessReason(event.target.value)} placeholder="Explain the role or task that requires INSIDEER EYE access. Do not include passwords, tokens or secrets." required value={accessReason} /></div><small>{accessReason.trim().length}/1000 characters · minimum 12</small></label>

            <AnimatePresence initial={false}>{result ? <motion.div animate={{ opacity: 1 }} className={result.ok ? "auth-success-state" : "auth-error-state"} initial={{ opacity: 0 }} role="status">{result.ok ? <CheckCircle2 /> : <ShieldCheck />}<span><strong>{result.ok ? "Request received" : "Request not saved"}</strong><small>{result.message}</small></span></motion.div> : null}</AnimatePresence>

            <Button className="auth-primary-action" disabled={submitting || !fullName.trim() || !email.trim() || accessReason.trim().length < 12} type="submit">{submitting ? <LoaderCircle className="animate-spin" /> : <UserRound />}<span>{submitting ? "Submitting for review…" : "Submit access request"}</span>{!submitting ? <ArrowRight /> : null}</Button>
          </form>

          <div className="auth-trust-hints"><span><ShieldCheck /> No public credential issuance</span><span><CheckCircle2 /> Administrative review + audit</span></div>
          <p className="auth-account-switch">Already provisioned? <Link href="/login">Sign in</Link></p>
        </div>
      </section>
    </motion.div>
  );
}
