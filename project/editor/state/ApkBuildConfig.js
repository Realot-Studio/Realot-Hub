// Native export (Android APK + Linux AppImage) build service settings.
// This is the ONE place to edit.
//
// The service is a Cloudflare Worker (see the "cloudflare-worker" package) that
// hands the game ZIP to GitHub Actions and returns the finished file.
// After deploying the Worker, paste its address below (no trailing slash).
//
// NOTE: this is a static editor, so anything in this file can be read by a
// visitor. That is why there is NO permanent key here: leave APK_API_KEY empty
// and the editor asks the Worker for a short-lived key automatically.

export const APK_SERVICE_URL = "https://realot-build-bridge.YOUR-SUBDOMAIN.workers.dev";
export const APK_API_KEY = "";

/** Per-browser native export allowance: this many exports in any rolling window. */
export const APK_EXPORT_LIMIT = 3;
export const APK_EXPORT_WINDOW_DAYS = 14;
