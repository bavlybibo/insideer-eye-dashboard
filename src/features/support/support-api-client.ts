type ApiEnvelope<T> = {
  data?: T;
  error?: { code?: string; message?: string; details?: { reauthenticateUrl?: string } };
};

export async function readSupportApi<T>(url: string, init?: RequestInit) {
  const response = await fetch(url, { cache: "no-store", ...init });
  const body = await response.json().catch(() => ({})) as ApiEnvelope<T>;
  if (!response.ok || !body.data) {
    if (response.status === 428 && body.error?.code === "STEP_UP_REQUIRED" && body.error.details?.reauthenticateUrl) {
      window.location.assign(body.error.details.reauthenticateUrl);
      throw new Error("Fresh MFA authentication is required. Redirecting to enterprise SSO…");
    }
    throw new Error(body.error?.message ?? "Support request failed.");
  }
  return body.data;
}
