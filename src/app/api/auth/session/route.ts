import { apiOk } from "@/lib/api/response";
import { getCurrentUser } from "@/lib/auth/session";

export async function GET() {
  const user = await getCurrentUser();
  return apiOk({ user }, { source: "backend-core", scope: user ?? undefined });
}
