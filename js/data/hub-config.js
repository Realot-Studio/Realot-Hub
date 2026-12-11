/**
 * js/data/hub-config.js
 *
 * Address of YOUR inbox server (the "realot-inbox" Cloudflare Worker). The bug report page
 * (report/index.html) and the announcements bell (js/components/Announcements.js) use it.
 *
 * This file is PUBLIC, so it must never hold a password or key. It doesn't need one: anyone may
 * SEND a report or READ announcements. Only the developer website (the same address opened in
 * a browser) is locked behind your secret password, and that password lives only in Cloudflare.
 *
 * The Worker must list your hub's address in its ALLOWED_ORIGINS setting, or the browser blocks
 * the request (a "CORS" error in the console).
 */
window.RealotHubConfig = {
    feedbackApiUrl: "https://realot-inbox.anyamethan6.workers.dev"
};
