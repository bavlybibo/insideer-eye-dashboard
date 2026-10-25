import { authorizeApi } from "@/lib/api/auth";
import { apiError,apiOk } from "@/lib/api/response";
import { getEnterprisePlatformStatus } from "@/services/platform/enterprise-platform.service";
export async function GET(request:Request){const auth=await authorizeApi("organization.platform_health.view",request);if(!auth.ok)return apiError(auth.message,auth.status);return apiOk(await getEnterprisePlatformStatus(auth.scope),{source:"backend-core",scope:auth.scope});}
