import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useCallback, useMemo, useState } from "react";
import {
  authorizationUrl,
  normalizeToken,
  parseLocalRedirectUri,
  pkceChallenge,
  randomString,
  tokenScope,
  waitForOAuth,
  writeToken,
  type Provider,
  type TokenBundle,
  type TokenResponse,
} from "./oauth";
import { isMockMode, isTauri } from "./platform";
import {
  DEFAULT_GOOGLE_REDIRECT_URI,
  DEFAULT_MICROSOFT_REDIRECT_URI,
  normalizeSpotifyRedirect,
  type EnvConfig,
  type StoredSettings,
} from "./settings";

export type Accounts = ReturnType<typeof useAccounts>;
export type EnsureToken = Accounts["ensureToken"];

type Tokens = Record<Provider, TokenBundle | null>;

const MISSING_CLIENT_ID: Record<Provider, string> = {
  google: "Google Sign-In needs the app's Google OAuth client ID in keys.env or Advanced settings.",
  microsoft: "Microsoft sign-in needs an Entra application client ID in keys.env or Settings.",
  spotify: "Spotify needs a client ID in keys.env or Settings.",
};

type Clients = Record<Provider, { id: string; secret?: string }>;

function resolveClients(settings: StoredSettings, env: EnvConfig): Clients {
  const value = (key: keyof EnvConfig) => (settings[key] || env[key] || "").trim();
  return {
    google: { id: value("googleClientId"), secret: value("googleClientSecret") },
    microsoft: { id: value("microsoftClientId") },
    spotify: { id: value("spotifyClientId"), secret: value("spotifyClientSecret") },
  };
}

function initialTokens(): Tokens {
  const mockSpotify = isMockMode() && new URLSearchParams(window.location.search).get("musicState") !== "disconnected";
  return {
    google: null,
    microsoft: null,
    spotify: mockSpotify ? { accessToken: "mock", expiresAt: Date.now() + 3_600_000 } : null,
  };
}

/** Provider credentials, stored tokens, and the browser sign-in flow. */
export function useAccounts(settings: StoredSettings, env: EnvConfig, onError: (error: unknown) => void) {
  const [tokens, setTokens] = useState(initialTokens);
  const [status, setStatus] = useState("");

  // Unrelated settings changes must not produce new clients, which would refetch every calendar.
  const clientsKey = JSON.stringify(resolveClients(settings, env));
  const clients = useMemo<Clients>(() => JSON.parse(clientsKey), [clientsKey]);

  const setToken = useCallback((provider: Provider, token: TokenBundle | null) => {
    setTokens((current) => ({ ...current, [provider]: token }));
  }, []);

  /** Returns a usable token, refreshing one that expires within the next minute. */
  const ensureToken = useCallback(async (provider: Provider, existing: TokenBundle | null) => {
    if (!existing || Date.now() < existing.expiresAt - 60_000 || !existing.refreshToken || !isTauri()) {
      return existing;
    }
    try {
      const refreshed = await invoke<TokenResponse>("refresh_access_token", {
        request: {
          provider,
          refreshToken: existing.refreshToken,
          clientId: clients[provider].id,
          clientSecret: clients[provider].secret,
          scope: tokenScope(provider),
        },
      });
      const next = normalizeToken(refreshed, existing.refreshToken);
      await writeToken(provider, next);
      setToken(provider, next);
      return next;
    } catch (error) {
      onError(error);
      return existing;
    }
  }, [clients, onError, setToken]);

  /** `current` is passed in because Settings saves its edits immediately before connecting. */
  async function connect(provider: Provider, current: StoredSettings) {
    setStatus(`Connecting ${provider}`);
    try {
      const { id: clientId, secret: clientSecret } = resolveClients(current, env)[provider];
      if (!clientId) throw new Error(MISSING_CLIENT_ID[provider]);
      if (!isTauri()) throw new Error("OAuth login is available in the Tauri desktop app.");

      const redirect = parseLocalRedirectUri({
        google: current.googleRedirectUri || DEFAULT_GOOGLE_REDIRECT_URI,
        microsoft: current.microsoftRedirectUri || DEFAULT_MICROSOFT_REDIRECT_URI,
        spotify: normalizeSpotifyRedirect(current.spotifyRedirectUri),
      }[provider]);
      const codeVerifier = randomString(96);
      const state = randomString(32);
      const listener = await invoke<{ listenerId: string; redirectUri: string }>("start_oauth_listener", {
        preferredPort: redirect.port,
        redirectPath: redirect.path,
        redirectHost: redirect.host,
      });
      await openUrl(authorizationUrl(provider, {
        clientId,
        redirectUri: listener.redirectUri,
        codeChallenge: await pkceChallenge(codeVerifier),
        state,
        tenant: current.microsoftTenant || env.microsoftTenant || "common",
      }));

      const callback = await waitForOAuth(listener.listenerId);
      if (callback.error) throw new Error(callback.error);
      if (callback.state !== state || !callback.code) {
        throw new Error("OAuth response did not match the dashboard request.");
      }

      const token = normalizeToken(await invoke<TokenResponse>("exchange_oauth_code", {
        request: {
          provider,
          code: callback.code,
          redirectUri: listener.redirectUri,
          clientId,
          clientSecret,
          scope: tokenScope(provider),
          codeVerifier,
        },
      }));
      await writeToken(provider, token);
      setToken(provider, token);
      setStatus(`${provider} connected`);
    } catch (error) {
      setStatus("");
      throw error;
    }
  }

  async function disconnect(provider: Provider) {
    await writeToken(provider, null);
    setToken(provider, null);
    setStatus(`${provider} disconnected`);
  }

  return { clients, tokens, restoreTokens: setTokens, ensureToken, connect, disconnect, status };
}
