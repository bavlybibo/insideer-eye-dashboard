"use client";

import { motion, useReducedMotion } from "motion/react";
import { CheckCircle2, FileClock, Fingerprint, KeyRound, Network, ShieldCheck } from "lucide-react";

const proofPoints = [
  { id: "identity", label: "Identity", detail: "Tenant and role scoped", icon: Fingerprint, x: 19, y: 37 },
  { id: "session", label: "Session", detail: "Encrypted assurance", icon: KeyRound, x: 75, y: 23 },
  { id: "policy", label: "Policy", detail: "Authority evaluated", icon: ShieldCheck, x: 77, y: 70 },
  { id: "audit", label: "Audit", detail: "Access retained", icon: FileClock, x: 22, y: 76 },
] as const;

export function LoginIntelligenceVisual() {
  const reduced = useReducedMotion();
  const transition = reduced ? { duration: 0 } : { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div className="login-intelligence-visual" aria-labelledby="login-intelligence-title">
      <div className="login-intelligence-copy">
        <motion.span
          animate={{ opacity: 1, y: 0 }}
          className="login-intelligence-kicker"
          initial={false}
          transition={transition}
        >
          <ShieldCheck aria-hidden="true" /> Governed access gateway
        </motion.span>
        <motion.h1
          animate={{ opacity: 1, y: 0 }}
          id="login-intelligence-title"
          initial={false}
          transition={{ ...transition, delay: reduced ? 0 : 0.06 }}
        >
          INSIDEER EYE
        </motion.h1>
        <motion.p
          animate={{ opacity: 1, y: 0 }}
          initial={false}
          transition={{ ...transition, delay: reduced ? 0 : 0.1 }}
        >
          Enter a security operations workspace where identity, session, policy, and audit stay connected to every
          governed decision.
        </motion.p>
      </div>

      <motion.div
        animate={{ opacity: 1, scale: 1 }}
        className="login-gateway-field"
        initial={false}
        transition={{ ...transition, delay: reduced ? 0 : 0.12 }}
      >
        <svg aria-hidden="true" className="login-gateway-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id="gateway-path" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="var(--auth-cyan)" stopOpacity=".18" />
              <stop offset=".48" stopColor="var(--auth-cyan)" stopOpacity=".72" />
              <stop offset="1" stopColor="var(--auth-blue)" stopOpacity=".2" />
            </linearGradient>
          </defs>
          <path d="M19 37 C35 34 39 49 50 50 C61 51 65 27 75 23" />
          <path d="M22 76 C39 70 39 53 50 50 C63 47 65 63 77 70" />
          <circle cx="50" cy="50" r="31" />
          <circle cx="50" cy="50" r="20" />
          <path
            className="login-gateway-active-path"
            d="M19 37 C35 34 39 49 50 50 C61 51 65 27 75 23"
            stroke="url(#gateway-path)"
          />
        </svg>

        <div className="login-gateway-core" aria-label="Verified access chain">
          <span className="login-gateway-aperture" aria-hidden="true">
            <i />
            <i />
            <b />
          </span>
          <strong>Access verified</strong>
          <small>Identity → Session → Policy → Audit</small>
        </div>

        {proofPoints.map((point, index) => {
          const Icon = point.icon;
          return (
            <motion.div
              animate={{ opacity: 1, scale: 1 }}
              className="login-proof-node"
              initial={false}
              key={point.id}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
              transition={{ ...transition, delay: reduced ? 0 : 0.18 + index * 0.06 }}
            >
              <span>
                <Icon aria-hidden="true" />
              </span>
              <div>
                <strong>{point.label}</strong>
                <small>{point.detail}</small>
              </div>
              <CheckCircle2 aria-hidden="true" className="login-proof-verified" />
            </motion.div>
          );
        })}

        <div className="login-gateway-status" aria-label="Secure gateway status">
          <Network aria-hidden="true" />
          <span>
            <strong>Secure access gateway</strong>
            <small>Operational · deployment-managed local authentication</small>
          </span>
        </div>
      </motion.div>

      <motion.div
        animate={{ opacity: 1, y: 0 }}
        className="login-trust-runway"
        initial={false}
        transition={{ ...transition, delay: reduced ? 0 : 0.28 }}
      >
        <span>
          <b>01</b>
          <strong>Organization scoped</strong>
          <small>Tenant and environment boundaries remain visible.</small>
        </span>
        <span>
          <b>02</b>
          <strong>Session assured</strong>
          <small>Normal and recovery access remain visibly distinct.</small>
        </span>
        <span>
          <b>03</b>
          <strong>Actions governed</strong>
          <small>Authority, approval, and evidence remain connected.</small>
        </span>
      </motion.div>
    </div>
  );
}
