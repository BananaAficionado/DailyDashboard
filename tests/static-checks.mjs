// Contracts between files that the type checker cannot see: Rust, Tauri config, CSS and release metadata.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const readJson = async (path) => JSON.parse(await read(path));
const readAll = async (directory, pattern) => {
  const names = (await readdir(new URL(directory, root))).filter((name) => pattern.test(name));
  return (await Promise.all(names.map((name) => read(directory + name)))).join("\n");
};
const matches = (source, pattern) => new Set([...source.matchAll(pattern)].map((match) => match[1]));
const missing = (required, available) => [...required].filter((item) => !available.has(item));

const [capabilities, tauriConfig, packageJson] = await Promise.all(["src-tauri/capabilities/default.json", "src-tauri/tauri.conf.json", "package.json"].map(readJson));
const [settingsSource, rustSource, cargoSource, installerHooks, envExample, html] = await Promise.all(
  ["src/settings.ts", "src-tauri/src/lib.rs", "src-tauri/Cargo.toml", "src-tauri/installer-hooks.nsh", ".env.example", "index.html"].map(read),
);
const scripts = await readAll("src/", /\.tsx?$/);
const styles = (await readAll("src/", /\.css$/)).replace(/\/\*[\s\S]*?\*\//g, "");

// Release metadata
const { version } = packageJson;
assert.equal(tauriConfig.version, version, "tauri.conf.json and package.json versions match");
assert.equal(cargoSource.match(/^version = "(.+)"/m)[1], version, "Cargo.toml and package.json versions match");
assert.equal(settingsSource.match(/APP_VERSION = "V(.+)"/)[1], version, "the version shown in Settings matches the release");
assert.equal(tauriConfig.mainBinaryName, `V${version}_Daily-Dashboard`, "the binary name carries the release version");
assert(tauriConfig.bundle.targets.includes("nsis") && tauriConfig.bundle.windows.nsis.installerHooks === "installer-hooks.nsh", "the Windows installer uses the NSIS hooks");
assert(
  ["NSIS_HOOK_POSTINSTALL", "IfSilent", 'nsis_tauri_utils::RunAsUser "$INSTDIR\\${MAINBINARYNAME}.exe"'].every((text) => installerHooks.includes(text)),
  "silent updates relaunch the installed app",
);
assert(html.includes("/dashboard.svg") && ["icons/icon.png", "icons/icon.ico"].every((icon) => tauriConfig.bundle.icon.includes(icon)), "app icons are configured");

// Native permissions
for (const permission of ["core:window:allow-is-fullscreen", "core:window:allow-set-fullscreen"]) {
  assert(capabilities.permissions.includes(permission), `${permission} is granted`);
}
assert(JSON.stringify(capabilities).includes('"url":"codex://*"'), "the Codex deep link may be opened");

// Every command the UI invokes is registered natively.
const registered = matches(rustSource.match(/generate_handler!\[([\s\S]*?)\]/)[1], /(\w+)\s*(?:,|$)/g);
const invoked = matches(scripts, /\binvoke(?:<[^(]*>)?\(\s*"(\w+)"/g);
assert(invoked.size > 15, "native commands are found in the UI source");
assert.deepEqual(missing(invoked, registered), [], "every invoked command has a Rust handler");

// Settings that Rust does not know about are silently dropped on save.
const camelCase = (name) => name.replace(/_(\w)/g, (_, letter) => letter.toUpperCase());
const rustSettings = new Set([...matches(rustSource.match(/struct StoredSettings \{([\s\S]*?)\n\}/)[1], /^\s*(\w+):/gm)].map(camelCase));
const uiSettings = matches(settingsSource.match(/type StoredSettings = EnvConfig & \{([\s\S]*?)\n\};/)[1], /^\s*(\w+)\?:/gm);
assert(uiSettings.size > 25, "settings are found in the UI source");
assert.deepEqual(missing(uiSettings, rustSettings), [], "every setting is persisted by the native app");

// Release flags
const flags = matches(scripts, /(VITE_FEATURE_WIDGET_\w+)/g);
assert.deepEqual(missing(flags, matches(envExample, /^(VITE_FEATURE_WIDGET_\w+)=/gm)), [], "every widget flag is documented in .env.example");
assert(envExample.includes("VITE_FEATURE_WIDGET_CODEX=false"), "Codex stays off by default");

// Class names in the stylesheets that no component renders any more.
const words = matches(scripts, /([A-Za-z][\w-]*)/g);
const prefixes = [...matches(scripts, /([A-Za-z][\w-]*-)\$\{/g)];
const selectors = [...styles.matchAll(/([^{};]+)\{/g)].map((match) => match[1]).filter((selector) => !selector.trim().startsWith("@")).join(" ");
const unused = [...matches(selectors, /\.([A-Za-z][\w-]*)/g)].filter((name) => !words.has(name) && !prefixes.some((prefix) => name.startsWith(prefix)));
assert.deepEqual(unused, [], "stylesheets have no unused class selectors");

console.log("Static checks passed");
