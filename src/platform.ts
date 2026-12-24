import { openUrl } from "@tauri-apps/plugin-opener";
export const isTauri = () => Boolean("__TAURI_INTERNALS__" in window);
export const isMockMode = () => new URLSearchParams(window.location.search).has("mock");

export function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/** Opens a link in the system browser. */
export async function openExternal(url: string) {
  if (isTauri()) await openUrl(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}
