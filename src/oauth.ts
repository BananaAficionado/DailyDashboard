import { invoke } from "@tauri-apps/api/core";
import { delay, isTauri } from "./platform";
import { tokenKeys, type StoredToken as TokenBundle, type TokenProvider as Provider } from "./tokenStorage";

export type { TokenProvider as Provider, StoredToken as TokenBundle } from "./tokenStorage";

export type TokenResponse = { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };

type AuthorizationRequest = { clientId: string; redirectUri: string; codeChallenge: string; state: string; tenant: string };

const GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar.readonly";
const MICROSOFT_SCOPE = "openid profile email offline_access User.Read Calendars.Read";

const SPOTIFY_SCOPE = [
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
  "user-read-recently-played",
  "user-library-read",
  "user-library-modify",
].join(" ");

export async function writeToken(provider: Provider, token: TokenBundle | null) {
  if (isTauri()) await invoke("save_saved_token", { provider, token });
  localStorage.removeItem(tokenKeys[provider]);
}

export function normalizeToken(token: TokenResponse, fallbackRefresh?: string): TokenBundle {
  return {
    accessToken: token.access_token,
    refreshToken: token.refresh_token || fallbackRefresh,
    expiresAt: Date.now() + (token.expires_in || 3600) * 1000,
    scope: token.scope,
  };
}

export function maskClientId(clientId: string) {
  const trimmed = clientId.trim();
  if (!trimmed) {
    return "missing";
  }
  const [prefix, suffix = ""] = trimmed.split(".apps.googleusercontent.com");
  if (prefix.length <= 14) {
    return `${prefix}...apps.googleusercontent.com`;
  }
  return `${prefix.slice(0, 12)}...${prefix.slice(-6)}${suffix ? "" : ".apps.googleusercontent.com"}`;
}

export function friendlyAuthError(message: string, googleClientId = "", googleClientSource = "Not configured") {
  if (message.includes("client_secret is missing")) {
    return `Google rejected the token exchange because the active OAuth client is behaving like a confidential client. The app is using ${googleClientSource}: ${maskClientId(googleClientId)}. Clear Google, confirm this is the Desktop client ID in Settings > Advanced, then sign in again.`;
  }
  return message;
}

export function parseLocalRedirectUri(uri: string) {
  let parsed: URL;
  try {
    parsed = new URL(uri.trim());
  } catch {
    throw new Error("Redirect URI must be a valid URL.");
  }

  if (parsed.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(parsed.hostname)) {
    throw new Error("Redirect URI must use http://127.0.0.1 or http://localhost.");
  }

  const port = Number(parsed.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Redirect URI must include a valid localhost port.");
  }
  if (port < 1024) {
    throw new Error("Redirect URI port must be 1024 or higher. Use http://127.0.0.1:4200/callback for Spotify.");
  }

  return {
    port,
    path: `${parsed.pathname}${parsed.search}`,
    host: parsed.hostname,
  };
}

/** The token endpoints for Google and Spotify infer the scope; Microsoft requires it on every request. */
export function tokenScope(provider: Provider) {
  return provider === "microsoft" ? MICROSOFT_SCOPE : undefined;
}

export function authorizationUrl(provider: Provider, { clientId, redirectUri, codeChallenge, state, tenant }: AuthorizationRequest) {
  const endpoints: Record<Provider, { url: string; params: Record<string, string> }> = {
    google: {
      url: "https://accounts.google.com/o/oauth2/v2/auth",
      params: { scope: GOOGLE_SCOPE, access_type: "offline", prompt: "consent" },
    },
    microsoft: {
      url: `https://login.microsoftonline.com/${encodeURIComponent(tenant.trim() || "common")}/oauth2/v2.0/authorize`,
      params: { scope: MICROSOFT_SCOPE, response_mode: "query" },
    },
    spotify: { url: "https://accounts.spotify.com/authorize", params: { scope: SPOTIFY_SCOPE } },
  };
  const url = new URL(endpoints[provider].url);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    state,
    ...endpoints[provider].params,
  }).toString();
  return url.toString();
}

export async function waitForOAuth(listenerId: string) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const result = await invoke<{ code?: string; state?: string; error?: string } | null>("poll_oauth_listener", { listenerId });
    if (result) return result;
    await delay(700);
  }
  throw new Error("Timed out waiting for OAuth login.");
}

export async function pkceChallenge(verifier: string) {
  const bytes = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function randomString(length: number) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
}
