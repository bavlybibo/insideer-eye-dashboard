import { z } from "zod";

import { apiEnvelopeSchema, apiMutationEnvelopeSchema } from "@/schemas/common.schema";
import { sessionUserSchema } from "@/schemas/auth.schema";
import { apiRequest } from "@/services/http-client";
import type {
  AuthSessionResponse,
  LoginCredentials,
  LoginResponse,
  RegistrationRequestInput,
} from "@/types/auth";

const loginResponseSchema = apiEnvelopeSchema(
  z.object({ user: sessionUserSchema, redirectTo: z.string().startsWith("/") }),
);
const logoutResponseSchema = apiEnvelopeSchema(z.object({ success: z.boolean() }));
const sessionResponseSchema = apiEnvelopeSchema(
  z.object({ user: sessionUserSchema.nullable() }),
);
const registrationRequestResponseSchema = apiMutationEnvelopeSchema(
  z.object({ status: z.literal("received") }),
);

export const authService = {
  async login(credentials: LoginCredentials): Promise<LoginResponse> {
    const response = await apiRequest<z.infer<typeof loginResponseSchema>>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify(credentials),
      },
      { schema: loginResponseSchema },
    );
    return response.data;
  },

  async logout() {
    const response = await apiRequest<z.infer<typeof logoutResponseSchema>>(
      "/api/auth/logout",
      { method: "POST" },
      { schema: logoutResponseSchema },
    );
    return response.data;
  },

  async session(): Promise<AuthSessionResponse> {
    const response = await apiRequest<z.infer<typeof sessionResponseSchema>>(
      "/api/auth/session",
      { cache: "no-store" },
      { schema: sessionResponseSchema },
    );
    return response.data;
  },

  async requestRegistration(input: RegistrationRequestInput) {
    const response = await apiRequest<z.infer<typeof registrationRequestResponseSchema>>(
      "/api/auth/register-request",
      { method: "POST", body: JSON.stringify(input) },
      { schema: registrationRequestResponseSchema },
    );
    return response.data;
  },
};
