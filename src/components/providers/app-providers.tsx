"use client";

import type { ReactNode } from "react";

import { ThemeProvider } from "@/components/providers/theme-provider";

export function AppProviders({ children, nonce }: { children: ReactNode; nonce?: string }) {
  return <ThemeProvider nonce={nonce}>{children}</ThemeProvider>;
}
