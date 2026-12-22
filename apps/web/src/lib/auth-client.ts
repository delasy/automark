"use client";

import { magicLinkClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { clientEnv } from "../env/client";

export const authClient = createAuthClient({
  baseURL: clientEnv.NEXT_PUBLIC_API_URL,
  plugins: [magicLinkClient()],
});

export const {
  signIn,
  signUp,
  signOut,
  updateUser,
  changeEmail,
  changePassword,
  requestPasswordReset,
  resetPassword,
  sendVerificationEmail,
  verifyEmail,
  linkSocial,
  listAccounts,
} = authClient;

export const FRESH_SESSION = { query: { disableCookieCache: true } } as const;
