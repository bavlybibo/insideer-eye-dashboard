import "server-only";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const ALLOWED_FETCH_SITES = new Set(["same-origin", "same-site", "none"]);

export type MutationSecurityResult =
  | { ok: true }
  | { ok: false; status: 403; message: string };

function normalizedOrigin(value: string | null | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.origin;
  } catch {
    return undefined;
  }
}

function configuredOrigins() {
  return new Set(
    [
      process.env.APP_ORIGIN,
      ...(process.env.INSIDEER_ALLOWED_ORIGINS ?? "").split(","),
    ]
      .map((value) => normalizedOrigin(value?.trim()))
      .filter((value): value is string => Boolean(value)),
  );
}

/**
 * Reject cross-site browser mutations while preserving non-browser provider and agent clients.
 * Browser requests are validated through Fetch Metadata and Origin/Referer. Requests without
 * browser metadata remain eligible for their normal token/session authentication path.
 */
export function validateMutationRequest(request: Request): MutationSecurityResult {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return { ok: true };

  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite && !ALLOWED_FETCH_SITES.has(fetchSite)) {
    return {
      ok: false,
      status: 403,
      message: "Cross-site state-changing requests are not allowed.",
    };
  }

  const requestOrigin = normalizedOrigin(request.url);
  const suppliedOrigin = normalizedOrigin(request.headers.get("origin"));
  const refererOrigin = normalizedOrigin(request.headers.get("referer"));
  const browserOrigin = suppliedOrigin ?? refererOrigin;

  // Non-browser clients commonly omit Origin, Referer and Fetch Metadata. Authentication and
  // authorization remain mandatory for those routes, so absence alone is not treated as CSRF.
  if (!browserOrigin && !fetchSite) return { ok: true };

  const allowed = configuredOrigins();
  if (requestOrigin) allowed.add(requestOrigin);

  if (!browserOrigin || !allowed.has(browserOrigin)) {
    return {
      ok: false,
      status: 403,
      message: "The request origin is not trusted for state-changing operations.",
    };
  }

  return { ok: true };
}
