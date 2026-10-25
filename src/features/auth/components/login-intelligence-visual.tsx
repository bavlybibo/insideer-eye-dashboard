"use client";

import { motion, useReducedMotion } from "motion/react";
import { ShieldCheck } from "lucide-react";

export function LoginIntelligenceVisual() {
  const reduced = useReducedMotion();
  const transition = reduced ? { duration: 0 } : { duration: 0.48, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div className="login-intelligence-visual" aria-labelledby="login-intelligence-title">
      <div className="login-intelligence-copy">
        <motion.span
          animate={{ opacity: 1, y: 0 }}
          className="login-intelligence-kicker"
          initial={false}
          transition={transition}
        >
          <ShieldCheck aria-hidden="true" /> Endpoint-grounded security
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
          Security decisions, grounded in endpoint truth.
        </motion.p>
        <motion.span
          animate={{ opacity: 1, y: 0 }}
          className="login-operational-phrase"
          initial={false}
          transition={{ ...transition, delay: reduced ? 0 : 0.14 }}
        >
          Observe. Understand. Respond. Verify.
        </motion.span>
      </div>

      <motion.div
        animate={{ opacity: 1, scale: 1 }}
        aria-hidden="true"
        className="login-signal-field"
        initial={false}
        transition={{ ...transition, delay: reduced ? 0 : 0.16 }}
      >
        <svg className="login-signal-lines" viewBox="0 0 680 300" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="login-signal-path" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="var(--auth-blue)" stopOpacity="0" />
              <stop offset=".48" stopColor="var(--auth-cyan)" stopOpacity=".72" />
              <stop offset="1" stopColor="var(--auth-blue)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <circle cx="340" cy="150" r="92" />
          <circle cx="340" cy="150" r="58" />
          <path d="M24 204 C118 204 137 111 224 111 S314 150 340 150 S426 79 492 106 S588 204 656 204" />
          <path d="M36 86 C146 86 180 192 270 192 S390 122 446 150 S541 236 644 236" />
          <path className="login-signal-active-path" d="M24 204 C118 204 137 111 224 111 S314 150 340 150 S426 79 492 106 S588 204 656 204" stroke="url(#login-signal-path)" />
          <circle className="login-signal-point" cx="224" cy="111" r="4" />
          <circle className="login-signal-point" cx="492" cy="106" r="4" />
        </svg>
        <span className="login-signal-core"><ShieldCheck /></span>
      </motion.div>

      <motion.div
        animate={{ opacity: 1, y: 0 }}
        aria-label="Platform trust signals"
        className="login-trust-signals"
        initial={false}
        transition={{ ...transition, delay: reduced ? 0 : 0.22 }}
      >
        <span>Governed access</span>
        <span>Audited sessions</span>
        <span>Policy enforced</span>
      </motion.div>
    </div>
  );
}
