import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

class MemoryStorage {
  #items = new Map();
  getItem(key) { return this.#items.has(key) ? this.#items.get(key) : null; }
  setItem(key, value) { this.#items.set(key, String(value)); }
}
globalThis.localStorage = new MemoryStorage();

const { APK_SERVICE_URL, APK_API_KEY } = await import("../project/editor/state/ApkBuildConfig.js");
const { ensureAndroidServerKey, getActiveAndroidServer, androidExportHeaders, androidExportEndpoint, isServiceUrlPlaceholder } =
  await import("../project/editor/state/ServerConfig.js");

// The build service is a Cloudflare Worker. No permanent key may ship in the static editor.
assert.match(APK_SERVICE_URL, /^https:\/\//);
assert.doesNotMatch(APK_SERVICE_URL, /replit/i, "old Replit service must be gone");
assert.equal(APK_API_KEY, "", "no permanent key in the static editor");

// With no configured key, the editor asks the service for a short-lived key.
const calls = [];
const expiresAt = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), method: init && init.method });
  return new Response(JSON.stringify({ apiKey: "rk1.temp", expiresAt }), { status: 200, headers: { "Content-Type": "application/json" } });
};

const server = getActiveAndroidServer();
assert.equal(server.serverUrl, APK_SERVICE_URL);
assert.equal(server.managedKey, true);
assert.doesNotMatch(server.label, /vaelis|replit/i, "UI label must not expose the server name");

const ready = await ensureAndroidServerKey(server);
assert.equal(ready.apiKey, "rk1.temp");
assert.equal(calls.length, 1);
assert.equal(calls[0].url, APK_SERVICE_URL + "/api/v1/keys");
assert.equal(calls[0].method, "POST");
assert.equal(androidExportHeaders(ready)["X-Api-Key"], "rk1.temp");

// A fresh key is reused (no second request).
await ensureAndroidServerKey(getActiveAndroidServer());
assert.equal(calls.length, 1);

// Android keeps the original URL shape; Linux adds target=linux.
assert.equal(androidExportEndpoint("My Game", ready), APK_SERVICE_URL + "/api/v1/build?name=My%20Game");
assert.equal(androidExportEndpoint("My Game", ready, "android"), APK_SERVICE_URL + "/api/v1/build?name=My%20Game");
assert.equal(androidExportEndpoint("My Game", ready, "linux"), APK_SERVICE_URL + "/api/v1/build?name=My%20Game&target=linux");

assert.equal(isServiceUrlPlaceholder("https://realot-build-bridge.YOUR-SUBDOMAIN.workers.dev"), true);
assert.equal(isServiceUrlPlaceholder("https://realot-build-bridge.me.workers.dev"), false);

const exportWindow = await readFile(new URL("../project/editor/panels/ExportWindow.js", import.meta.url), "utf8");
assert.doesNotMatch(exportWindow, /vaelis|replit/i);
assert.match(exportWindow, /id: "linux"/, "Linux export card exists");
assert.match(exportWindow, /data-target="linux"/, "Linux build-from-last-export button exists");

console.log("Android/Linux build service config tests passed.");
