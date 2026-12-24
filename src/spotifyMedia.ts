import { objectValue, stringValue } from "./json";
import type { SpotifyControls } from "./spotifyLocal";

type SpotifyImage = {
  url: string;
  height: number;
  width: number;
};

type SpotifyMediaItem = {
  id: string;
  uri: string;
  name: string;
  type: "track" | "episode";
  subtitle: string;
  caption: string;
  images: SpotifyImage[];
  duration_ms: number;
};

export type PlaybackState = {
  is_playing: boolean;
  progress_ms: number;
  item: SpotifyMediaItem | null;
  device?: { id?: string; name?: string; is_active?: boolean; volume_percent?: number };
  source?: "active" | "currently-playing" | "recently-played" | "local";
  controls?: SpotifyControls;
  shuffle_state?: boolean;
  repeat_state?: number;
  sampledAt?: number;
  status?: string;
};

export function spotifyMediaFromItem(item: unknown): SpotifyMediaItem | null {
  if (!item || typeof item !== "object") {
    return null;
  }
  const candidate = item as {
    id?: unknown;
    uri?: unknown;
    name?: unknown;
    type?: unknown;
    artists?: unknown;
    album?: unknown;
    show?: unknown;
    duration_ms?: unknown;
  };
  if (typeof candidate.id !== "string" || typeof candidate.name !== "string" || typeof candidate.duration_ms !== "number") {
    return null;
  }

  if (candidate.type === "episode") {
    const show = objectValue(candidate.show);
    const showName = stringValue(show?.name) || "Podcast";
    const publisher = stringValue(show?.publisher);
    return {
      id: candidate.id,
      uri: stringValue(candidate.uri) || `spotify:episode:${candidate.id}`,
      name: candidate.name,
      type: "episode",
      subtitle: showName,
      caption: publisher || "Podcast episode",
      images: imageArray(show?.images),
      duration_ms: candidate.duration_ms,
    };
  }

  if (candidate.type && candidate.type !== "track") {
    return null;
  }
  const album = objectValue(candidate.album);
  const artists = Array.isArray(candidate.artists)
    ? candidate.artists.map((artist) => stringValue(objectValue(artist)?.name)).filter(Boolean)
    : [];
  const albumName = stringValue(album?.name) || "Spotify";
  if (!album || !artists.length) {
    return null;
  }
  return {
    id: candidate.id,
    uri: stringValue(candidate.uri) || `spotify:track:${candidate.id}`,
    name: candidate.name,
    type: "track",
    subtitle: artists.join(", "),
    caption: albumName,
    images: imageArray(album.images),
    duration_ms: candidate.duration_ms,
  };
}

function imageArray(value: unknown): SpotifyImage[] {
  return Array.isArray(value) ? value.filter(isSpotifyImage) : [];
}

function isSpotifyImage(value: unknown): value is SpotifyImage {
  const image = objectValue(value);
  return Boolean(
    image &&
      typeof image.url === "string" &&
      typeof image.height === "number" &&
      typeof image.width === "number"
  );
}
