import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";

import { AppProviders } from "@/components/providers/app-providers";
import { APP_NAME, APP_TAGLINE } from "@/constants/app";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — Endpoint Security & Behavior Intelligence`,
    template: `%s — ${APP_NAME}`,
  },
  description: APP_TAGLINE,
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AppProviders nonce={nonce}>{children}</AppProviders>
      </body>
    </html>
  );
}
