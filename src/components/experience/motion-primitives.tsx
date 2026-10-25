"use client";

import { AnimatePresence, motion, useReducedMotion, type HTMLMotionProps } from "motion/react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const ease = [0.22, 1, 0.36, 1] as const;

export function MotionPanel({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.section
      animate={{ opacity: 1, y: 0 }}
      className={cn("motion-panel", className)}
      id={id}
      initial={reduced ? false : { opacity: 0, y: 10 }}
      transition={{ duration: reduced ? 0 : 0.22, ease }}
    >
      {children}
    </motion.section>
  );
}

export function MotionSwap({
  children,
  stateKey,
  className,
}: {
  children: ReactNode;
  stateKey: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        animate={{ opacity: 1, x: 0 }}
        className={className}
        exit={reduced ? undefined : { opacity: 0, x: -7 }}
        initial={reduced ? false : { opacity: 0, x: 7 }}
        key={stateKey}
        transition={{ duration: reduced ? 0 : 0.18, ease }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

export function MotionDrawerSurface({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      animate={{ opacity: 1, x: 0 }}
      className={cn("motion-drawer-surface", className)}
      initial={reduced ? false : { opacity: 0, x: 16 }}
      transition={{ duration: reduced ? 0 : 0.24, ease }}
    >
      {children}
    </motion.div>
  );
}

export function MotionNumber({ value, className }: { value: number | string; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <motion.span
      animate={{ opacity: 1, scale: 1 }}
      className={className}
      initial={reduced ? false : { opacity: 0.55, scale: 0.98 }}
      key={String(value)}
      transition={{ duration: reduced ? 0 : 0.18, ease }}
    >
      {value}
    </motion.span>
  );
}

export function MotionRow({
  children,
  className,
  selected,
  ...props
}: Omit<HTMLMotionProps<"div">, "animate" | "transition"> & { selected?: boolean }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      {...props}
      animate={{ backgroundColor: selected ? "var(--ie-selected)" : "rgba(0,0,0,0)" }}
      className={cn("motion-row", className)}
      transition={{ duration: reduced ? 0 : 0.16, ease }}
    >
      {children}
    </motion.div>
  );
}
