import { useEffect, useState } from "react";
import {
  Heart,
  Image as ImageIcon,
  ImageOff,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from "lucide-react";
import type { SpotifyAction } from "./spotifyLocal";
import type { PlaybackState } from "./spotifyMedia";

export function SpotifyPanel({
  playback,
  isSavedTrack,
  onCommand,
  onConnect,
  connected,
  onClose,
  volumePercent,
  compact,
  hideAlbumArt,
  onHideAlbumArtChange,
  localMode,
  localStatus,
  onOpenSpotify,
}: {
  playback: PlaybackState | null;
  isSavedTrack: boolean;
  onCommand: (action: SpotifyAction, value?: number) => void;
  onConnect: () => void;
  connected: boolean;
  onClose: () => void;
  volumePercent: number;
  compact: boolean;
  hideAlbumArt: boolean;
  onHideAlbumArtChange: (hidden: boolean) => void;
  localMode: boolean; localStatus: string; onOpenSpotify: () => void;
}) {
  const [, refreshProgress] = useState(0);
  useEffect(() => { if (!playback?.is_playing || !playback.sampledAt) return; const timer = window.setInterval(() => refreshProgress(v => v + 1), 500); return () => window.clearInterval(timer); }, [playback?.is_playing, playback?.sampledAt]);
  const can = (action: SpotifyAction) => connected && (playback?.source !== "local" || Boolean(playback.controls?.[action]));
  const progressMs = Math.min(playback?.item?.duration_ms || 0, (playback?.progress_ms || 0) + (playback?.is_playing && playback.sampledAt ? Math.max(0, Date.now() - playback.sampledAt) : 0));
  const track = playback?.item;
  const image = track?.images[0]?.url;
  const progress = playback && track ? Math.min(progressMs / Math.max(1, track.duration_ms), 1) : 0;

  return (
    <section className={`widget-panel spotify-panel ${compact ? "compact" : ""} ${hideAlbumArt || !track ? "without-art" : "with-art"} ${!connected ? "is-disconnected" : ""}`}>
      <div className="spotify-header">
        <span className="widget-title"><ListMusic size={16} /><span>Spotify</span></span>
        <div className="spotify-header-actions">
        <button className="icon-button album-art-toggle" title={hideAlbumArt ? "Show album art" : "Hide album art"} aria-pressed={hideAlbumArt} aria-label="Hide album art" onClick={() => onHideAlbumArtChange(!hideAlbumArt)}>{hideAlbumArt ? <ImageOff size={16} /> : <ImageIcon size={16} />}</button>
        <button className="icon-button" title="Hide Spotify" onClick={onClose}>
          <X size={18} />
        </button>
        </div>
      </div>
      {!hideAlbumArt && track ? <div className="cover-wrap">
        {image ? <img src={image} alt="" className="album-cover" /> : <div className="album-cover placeholder" aria-hidden="true"><ListMusic size={40} /></div>}
      </div> : null}
      <div className="track-copy">
        {track ? (
          <>
            <strong>{track.name}</strong>
            <span>{track.subtitle}</span>
            <small>{track.caption}</small>
          </>
        ) : (
          <>
            <strong>{connected ? "No track available" : localMode ? "Open Spotify" : "Spotify not connected"}</strong>
            <span>{connected ? "Start a track in Spotify." : localMode ? localStatus : "Connect Spotify to show playback."}</span>
            <small>{connected ? playback?.status || "Waiting for Spotify" : localMode ? "Local controls · no API login needed" : "Not connected"}</small>
          </>
        )}
      </div>
      {!connected ? <button className="spotify-connect-button" onClick={localMode ? onOpenSpotify : onConnect}>{localMode ? "Open Spotify" : "Connect Spotify"}</button> : null}
      <input
        className="scrubber"
        type="range"
        min={0}
        max={track?.duration_ms || 1}
        value={track ? progressMs : 0}
        onChange={(event) => track ? onCommand("seek", Number(event.currentTarget.value)) : undefined}
        style={{ backgroundSize: `${progress * 100}% 100%` }}
        aria-label="Seek"
        disabled={!track || !can("seek")}
      />
      <div className="time-row">
        <span>{formatMs(track ? progressMs : 0)}</span>
        {playback?.status ? <span className="playback-status">{playback.status}</span> : <span />}
        <span>{formatMs(track?.duration_ms || 0)}</span>
      </div>
      <div className="player-controls">
        <div className="extra-controls left">
          <button className={`icon-button ${isSavedTrack ? "liked" : ""}`} title={can("save") ? "Favourite" : "Like requires the local Spotify connector (Settings → Music)"} aria-label="Favourite" aria-pressed={isSavedTrack} onClick={() => onCommand("save")} disabled={!track || !can("save")}>
            <Heart size={18} fill={isSavedTrack ? "currentColor" : "none"} />
          </button>
        </div>
        <div className="transport-controls">
          <button className={`icon-button shuffle-button ${playback?.shuffle_state ? "selected" : ""}`} title="Shuffle" aria-pressed={Boolean(playback?.shuffle_state)} onClick={() => onCommand("shuffle")} disabled={!can("shuffle")}><Shuffle size={15} /></button>
          <button className="icon-button" title="Previous" onClick={() => onCommand("previous")} disabled={!can("previous")}>
            <SkipBack size={19} />
          </button>
          <button className="play-button" title={playback?.is_playing ? "Pause" : "Play"} onClick={() => onCommand("toggle")} disabled={!can("toggle")}>
            {playback?.is_playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <button className="icon-button" title="Next" onClick={() => onCommand("next")} disabled={!can("next")}>
            <SkipForward size={19} />
          </button>
          <button className={`icon-button repeat-button ${playback?.repeat_state ? "selected" : ""}`} title="Repeat" aria-label={playback?.repeat_state === 2 ? "Repeat one" : "Repeat"} aria-pressed={Boolean(playback?.repeat_state)} onClick={() => onCommand("repeat")} disabled={!can("repeat")}>{playback?.repeat_state === 2 ? <Repeat1 size={15} /> : <Repeat size={15} />}</button>
        </div>
        <div className="extra-controls right">
          <VolumeControl value={volumePercent} disabled={!can("volume")} onChange={(value) => onCommand("volume", value)} />
        </div>
      </div>
    </section>
  );
}

function VolumeControl({ value, disabled, onChange }: { value: number; disabled: boolean; onChange: (value: number) => void }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="volume-control" onMouseEnter={() => setOpen(true)}>
      <button className="icon-button" title="Volume" disabled={disabled} onClick={() => setOpen((current) => !current)}>
        <Volume2 size={18} />
      </button>
      {open && !disabled ? (
        <div className="volume-popover" onMouseLeave={() => setOpen(false)}>
          <input
            className="volume-slider"
            type="range"
            min={0}
            max={100}
            value={value}
            onChange={(event) => onChange(Number(event.currentTarget.value))}
            style={{ backgroundSize: `${value}% 100%` }}
            aria-label="Volume"
          />
        </div>
      ) : null}
    </div>
  );
}

function formatMs(ms: number) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
