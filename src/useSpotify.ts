import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { mockPlaybackState } from "./mocks";
import { isMockMode, isTauri } from "./platform";
import {
  localCommandValue,
  localMediaItem,
  type LocalSpotifySnapshot,
  type SpotifyAction,
  type SpotifyControlMode,
} from "./spotifyLocal";
import { spotifyMediaFromItem, type PlaybackState } from "./spotifyMedia";
import type { Accounts } from "./useAccounts";

const API = "https://api.spotify.com/v1/me";
const API_POLL_MS = 15_000;
const LOCAL_POLL_MS = 2_000;
const REPEAT_STATES = ["off", "context", "track"];

type PlayerState = Pick<PlaybackState, "device" | "shuffle_state" | "repeat_state">;

const clampPercent = (value = 0) => Math.max(0, Math.min(100, Math.round(value)));

/** Playback state and controls, from the local Spotify app, the Web API, or whichever answers first in auto mode. */
export function useSpotify({ mode, ready, accounts, onError }: {
  mode: SpotifyControlMode;
  ready: boolean;
  accounts: Accounts;
  onError: (error: unknown) => void;
}) {
  const [playback, setPlayback] = useState<PlaybackState | null>(() => isMockMode() ? mockPlaybackState() : null);
  const [localStatus, setLocalStatus] = useState("Open Spotify to connect local controls");
  const [isSaved, setIsSaved] = useState(false);
  const [volume, setVolume] = useState(() => playback?.device?.volume_percent ?? 50);
  const loading = useRef(false);
  const nextApiRead = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const sliderTimers = useRef<Partial<Record<"seek" | "volume", number>>>({});
  // Requests outlive renders, so they compare against the mode that is current when they finish.
  const currentMode = useRef(mode);
  currentMode.current = mode;

  const { clients, ensureToken } = accounts;
  const clientId = clients.spotify.id;
  const token = accounts.tokens.spotify;

  const load = useCallback(async () => {
    if (isMockMode() || !ready || !isTauri() || loading.current) return;
    loading.current = true;
    const isLocal = () => currentMode.current === "local";
    const clear = () => { setPlayback(null); setIsSaved(false); };

    async function loadLocal() {
      try {
        const local = await invoke<LocalSpotifySnapshot>("local_spotify_snapshot");
        if (currentMode.current !== mode) return true;
        setLocalStatus(local.status);
        if (!local.available) return false;
        nextApiRead.current = 0;
        setPlayback({
          is_playing: local.isPlaying,
          progress_ms: local.progressMs,
          item: localMediaItem(local),
          source: "local",
          controls: local.controls,
          shuffle_state: local.shuffle,
          repeat_state: local.repeat,
          sampledAt: Date.now(),
          status: local.status,
        });
        setIsSaved(Boolean(local.liked));
        if (local.volumePercent != null) setVolume(local.volumePercent);
        return true;
      } catch (error) {
        setLocalStatus(String(error));
        return false;
      }
    }

    async function loadFromApi(accessToken: string) {
      abort.current = new AbortController();
      const request = { headers: { Authorization: `Bearer ${accessToken}` }, signal: abort.current.signal };

      async function loadSavedState(uri: string) {
        if (isLocal() || !uri) return;
        const response = await fetch(`${API}/library/contains?uris=${encodeURIComponent(uri)}`, request);
        if (!response.ok || isLocal()) return;
        const [saved] = await response.json();
        setIsSaved(Boolean(saved));
      }

      async function loadCurrentlyPlaying(player?: PlayerState) {
        if (isLocal()) return false;
        const response = await fetch(`${API}/player/currently-playing?additional_types=track,episode`, request);
        if (response.status === 204) return false;
        if (!response.ok) throw new Error(`Spotify currently-playing request failed: ${response.status}`);
        const data = await response.json();
        const item = spotifyMediaFromItem(data.item);
        if (isLocal() || !item) return false;
        setPlayback({
          ...player,
          is_playing: Boolean(data.is_playing),
          progress_ms: data.progress_ms || 0,
          item,
          source: "currently-playing",
          status: data.is_playing ? "Spotify API" : "Spotify API · Paused",
        });
        await loadSavedState(item.uri);
        return true;
      }

      async function loadRecentlyPlayed() {
        if (isLocal()) return;
        const response = await fetch(`${API}/player/recently-played?limit=1`, request);
        if (response.status === 403) {
          throw new Error("Spotify needs to be reconnected to show recently played items. Open Settings, clear Spotify, then connect Spotify again.");
        }
        if (!response.ok) throw new Error(`Spotify recently-played request failed: ${response.status}`);
        const data = response.status === 204 ? null : await response.json();
        if (isLocal()) return;
        const item = spotifyMediaFromItem(data?.items?.[0]?.track);
        setPlayback({
          is_playing: false,
          progress_ms: 0,
          item,
          source: "recently-played",
          status: item ? "Spotify API · Last played" : "No Spotify playback found",
        });
        if (item) await loadSavedState(item.uri);
      }

      const response = await fetch(`${API}/player?additional_types=track,episode`, request);
      if (response.status === 204) {
        if (!await loadCurrentlyPlaying()) await loadRecentlyPlayed();
        return;
      }
      if (!response.ok) throw new Error(`Spotify request failed: ${response.status}`);
      const data = await response.json();
      if (isLocal()) return;
      const player: PlayerState = {
        device: data.device,
        shuffle_state: Boolean(data.shuffle_state),
        repeat_state: Math.max(0, REPEAT_STATES.indexOf(data.repeat_state)),
      };
      if (typeof data.device?.volume_percent === "number") setVolume(data.device.volume_percent);
      // Player state can lag behind a track change; currently-playing is authoritative.
      if (await loadCurrentlyPlaying(player)) return;
      const item = spotifyMediaFromItem(data.item);
      if (!item) return loadRecentlyPlayed();
      setPlayback({
        ...player,
        is_playing: Boolean(data.is_playing),
        progress_ms: data.progress_ms || 0,
        item,
        source: "active",
        status: data.device?.name ? `Spotify API · ${data.device.name}` : "Spotify API",
      });
      await loadSavedState(item.uri);
    }

    try {
      if (mode !== "api" && await loadLocal()) return;
      if (mode === "local" || !token) return clear();
      if (Date.now() < nextApiRead.current) return;
      nextApiRead.current = Date.now() + API_POLL_MS;
      const usable = await ensureToken("spotify", token);
      if (!usable || !clientId || currentMode.current !== mode) return;
      await loadFromApi(usable.accessToken);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) onError(error);
    } finally {
      loading.current = false;
    }
  }, [clientId, ensureToken, mode, onError, ready, token]);

  useEffect(() => {
    abort.current?.abort();
    nextApiRead.current = 0;
    void load();
    const timer = window.setInterval(load, mode === "api" ? API_POLL_MS : LOCAL_POLL_MS);
    return () => {
      window.clearInterval(timer);
      abort.current?.abort();
    };
  }, [load, mode]);

  useEffect(() => () => {
    Object.values(sliderTimers.current).forEach(window.clearTimeout);
    sliderTimers.current = {};
  }, [mode, playback?.item?.uri]);

  async function send(action: SpotifyAction, value?: number) {
    if (isMockMode()) {
      if (action === "save") setIsSaved((current) => !current);
      else if (action === "volume") setVolume(value || 0);
      else setPlayback((current) => current && {
        ...current,
        is_playing: action === "toggle" ? !current.is_playing : current.is_playing,
        shuffle_state: action === "shuffle" ? !current.shuffle_state : current.shuffle_state,
        repeat_state: action === "repeat" ? ((current.repeat_state || 0) + 1) % 3 : current.repeat_state,
        progress_ms: action === "seek" ? value || 0 : current.progress_ms,
      });
      return;
    }
    try {
      if (playback?.source === "local") {
        if (!playback.controls?.[action]) throw new Error("This control is unavailable in the local Spotify session");
        await invoke("local_spotify_command", {
          action,
          value: localCommandValue(action, value, playback, isSaved),
          expectedUri: playback.item?.uri || null,
        });
        window.setTimeout(load, 350);
        return;
      }
      if (mode === "local") return;
      const usable = await ensureToken("spotify", token);
      if (!usable || currentMode.current !== mode) return;
      await sendToApi(usable.accessToken, action, value);
      if (action === "save") setIsSaved((current) => !current);
      if (action === "volume") setVolume(clampPercent(value));
      nextApiRead.current = 0;
      window.setTimeout(load, 500);
    } catch (error) {
      onError(error);
    }
  }

  async function sendToApi(accessToken: string, action: SpotifyAction, value?: number) {
    const uri = playback?.item?.uri;
    // Resuming needs the displayed item: the API has no active context for one that was only recently played.
    const resume = !playback?.is_playing && uri
      ? JSON.stringify({ uris: [uri], position_ms: Math.max(0, Math.round(playback?.progress_ms || 0)) })
      : undefined;
    const requests: Record<SpotifyAction, { method: string; path: string; body?: string } | null> = {
      previous: { method: "POST", path: "/player/previous" },
      next: { method: "POST", path: "/player/next" },
      toggle: { method: "PUT", path: `/player/${playback?.is_playing ? "pause" : "play"}`, body: resume },
      shuffle: { method: "PUT", path: `/player/shuffle?state=${!playback?.shuffle_state}` },
      repeat: { method: "PUT", path: `/player/repeat?state=${REPEAT_STATES[((playback?.repeat_state || 0) + 1) % 3]}` },
      seek: { method: "PUT", path: `/player/seek?position_ms=${Math.round(value || 0)}` },
      volume: { method: "PUT", path: `/player/volume?volume_percent=${clampPercent(value)}` },
      save: uri ? { method: isSaved ? "DELETE" : "PUT", path: `/library?uris=${encodeURIComponent(uri)}` } : null,
    };
    const request = requests[action];
    if (!request) return;
    const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}` };
    if (request.body) headers["Content-Type"] = "application/json";
    const response = await fetch(API + request.path, { method: request.method, headers, body: request.body });
    if (!response.ok) throw new Error(`Spotify declined ${action}: ${response.status}`);
  }

  function command(action: SpotifyAction, value?: number) {
    if (action !== "seek" && action !== "volume") {
      void send(action, value);
      return;
    }
    // Keep dragging responsive and send only the final value, rather than filling the local queue.
    if (action === "volume") setVolume(value || 0);
    else setPlayback((current) => current && { ...current, progress_ms: value || 0, sampledAt: Date.now() });
    window.clearTimeout(sliderTimers.current[action]);
    sliderTimers.current[action] = window.setTimeout(() => {
      delete sliderTimers.current[action];
      void send(action, value);
    }, 180);
  }

  return { playback, localStatus, isSaved, volume, command };
}
