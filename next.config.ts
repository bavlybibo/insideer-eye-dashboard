import { createRequire } from "node:module";

import type { NextConfig } from "next";

const require = createRequire(import.meta.url);
const packageJson = require("./package.json") as { version: string };
const isProduction = process.env.NODE_ENV === "production";
const appOrigin = process.env.APP_ORIGIN ?? "";
const isHttpsDeployment = appOrigin.startsWith("https://");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Origin-Agent-Cluster", value: "?1" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ...(isProduction && isHttpsDeployment
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
];

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_APP_VERSION: packageJson.version,
  },
  // Separate build output permits a verified build while the current server stays online.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: { root: process.cwd() },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  async redirects() {
    return [
      { source: "/risk", destination: "/analytics", permanent: false },
      { source: "/predictions", destination: "/analytics", permanent: false },
      { source: "/assets/:path*", destination: "/devices", permanent: false },
      { source: "/vulnerabilities/:path*", destination: "/soc/exposure", permanent: false },
      { source: "/cases/:path*", destination: "/incidents", permanent: false },
      { source: "/decisions/:path*", destination: "/incidents", permanent: false },
      { source: "/compliance", destination: "/policies", permanent: false },
      { source: "/organization", destination: "/team", permanent: false },
      { source: "/teams", destination: "/team", permanent: false },
      { source: "/telemetry", destination: "/analytics", permanent: false },
      { source: "/access", destination: "/profile", permanent: false },
      { source: "/notifications", destination: "/alerts", permanent: false },
      { source: "/onboarding", destination: "/agents", permanent: false },
      { source: "/admin", destination: "/settings", permanent: false },
      { source: "/all-tools", destination: "/", permanent: false },
      { source: "/ga-readiness", destination: "/platform-health", permanent: false },
      { source: "/design-quality", destination: "/settings", permanent: false },
      { source: "/search", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
