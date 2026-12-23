import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { isMockMode, isTauri } from "./platform";
import { APP_VERSION } from "./settings";

export type AvailableUpdate = {
  version: string;
  name: string;
  notes: string;
  releaseUrl: string;
  assetName?: string;
  assetUrl?: string;
  assetDigest?: string;
  prerelease: boolean;
};
export type DownloadedUpdate = { path: string; assetName: string };
export type AppUpdates = ReturnType<typeof useAppUpdates>;

type StartupStatus = {
  busy: boolean;
  finished: boolean;
  message: string;
  availableUpdate?: AvailableUpdate | null;
  downloadedUpdate?: DownloadedUpdate | null;
  canAutoInstall: boolean;
};

const tokenArgument = (token?: string) => token?.trim() ? { githubToken: token.trim() } : {};

/** Release checks, verified downloads, installation and rollback. `savedToken` is only needed for private releases. */
export function useAppUpdates(ready: boolean, savedToken?: string) {
  const [available, setAvailable] = useState<AvailableUpdate | null>(null);
  const [previous, setPrevious] = useState<AvailableUpdate | null>(null);
  const [downloaded, setDownloaded] = useState<DownloadedUpdate | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(isTauri);
  const [canAutoInstall, setCanAutoInstall] = useState(() => isMockMode() && new URLSearchParams(window.location.search).get("platform") !== "macos");

  // The native side may already be checking or downloading when the window opens.
  useEffect(() => {
    if (!ready || !isTauri()) return;
    let active = true;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const startup = await invoke<StartupStatus | null>("startup_update_status");
        if (!active) return;
        if (!startup) { setBusy(false); return; }
        setCanAutoInstall(startup.canAutoInstall);
        setBusy(startup.busy);
        setStatus(startup.message);
        if (startup.availableUpdate) setAvailable(startup.availableUpdate);
        if (startup.downloadedUpdate) setDownloaded(startup.downloadedUpdate);
        if (!startup.finished) timer = window.setTimeout(poll, 500);
      } catch (error) {
        if (!active) return;
        setBusy(false);
        setStatus(`Startup update status unavailable: ${String(error)}`);
      }
    };
    void poll();
    return () => { active = false; window.clearTimeout(timer); };
  }, [ready]);

  async function whileBusy(message: string, action: () => Promise<void>) {
    setBusy(true);
    setStatus(message);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  function downloadRelease({ assetUrl, assetName, assetDigest }: AvailableUpdate) {
    return invoke<DownloadedUpdate>("download_update", { assetUrl, assetName, assetDigest, ...tokenArgument(savedToken) });
  }

  async function check(githubToken = savedToken) {
    if (!isTauri()) {
      setStatus("Update checks are available in the installed app.");
      return;
    }
    await whileBusy("Checking GitHub releases…", async () => {
      const update = await invoke<AvailableUpdate | null>("check_for_updates", { currentVersion: APP_VERSION, ...tokenArgument(githubToken) });
      setAvailable(update);
      setStatus(update ? `${update.version} is available.` : `${APP_VERSION} is up to date.`);
    });
  }

  async function download() {
    if (!available?.assetUrl || !available.assetName) throw new Error("This release does not include an installer for this operating system.");
    await whileBusy(`Downloading ${available.version}…`, async () => {
      setDownloaded(await downloadRelease(available));
      setStatus(`${available.version} is downloaded and verified.`);
    });
  }

  async function install(installOnReboot: boolean) {
    if (!downloaded) throw new Error("Download the update before installing it.");
    await whileBusy(installOnReboot ? "Scheduling update for the next Windows sign-in…" : "Starting the update installer…", async () => {
      await invoke("install_update", { path: downloaded.path, installOnReboot, pauseAutoUpdates: false });
      if (installOnReboot) setStatus("Update scheduled for the next Windows sign-in.");
    });
  }

  async function checkForRollback(githubToken = savedToken) {
    if (!isTauri()) {
      setStatus("Rollback checks are available in the installed app.");
      return;
    }
    await whileBusy("Finding the previous stable release…", async () => {
      const release = await invoke<AvailableUpdate | null>("check_for_rollback", { currentVersion: APP_VERSION, ...tokenArgument(githubToken) });
      setPrevious(release);
      setStatus(release ? `${release.version} is available to restore.` : "No earlier installable release was found.");
    });
  }

  async function rollback() {
    if (!previous?.assetUrl || !previous.assetName) throw new Error("Find a previous release before rolling back.");
    await whileBusy(`Downloading and verifying ${previous.version}…`, async () => {
      const { path } = await downloadRelease(previous);
      setStatus(`Restoring ${previous.version}…`);
      await invoke("install_update", { path, installOnReboot: false, pauseAutoUpdates: true });
    });
  }

  return { available, previous, downloaded, status, busy, canAutoInstall, check, download, install, checkForRollback, rollback };
}
