/**
 * AnnouncementsBell.js — notes from the developer, inside the editor.
 *
 * Same feed and same "already read" memory as the hub's bell (js/components/Announcements.js):
 * it reads GET <feedbackApiUrl>/api/developer-messages (public, no key) and shares the
 * localStorage keys, so reading a note in the hub also marks it read here (same website).
 *
 * The toolbar is re-rendered as an HTML string, so all state lives in this module:
 * bellHtml() gives the toolbar a fresh button, and badge/panel updates touch the DOM directly.
 * Everything from the server is shown as text, never as HTML.
 */

const SEEN_KEY = "realot_announce_seen";
const CACHE_KEY = "realot_announce_cache";
const POLL_MS = 20 * 1000;
const EPOCH = "1970-01-01T00:00:00.000Z";
const MAX_KEEP = 50;
const NEW_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

const state = { items: [], open: false, status: "idle", started: false };
let seen = null;
let panel = null;
let toastHost = null;
let timer = null;

function storageGet(k) { try { return window.localStorage.getItem(k); } catch (_) { return null; } }
function storageSet(k, v) { try { window.localStorage.setItem(k, v); } catch (_) { /* private mode */ } }

function apiBase() {
  const cfg = (typeof window !== "undefined" && window.RealotHubConfig) || {};
  return String(cfg.feedbackApiUrl || "").replace(/\/+$/, "");
}

function loadSeen() {
  const saved = storageGet(SEEN_KEY);
  if (saved && !Number.isNaN(Date.parse(saved))) return saved;
  return new Date(Date.now() - NEW_WINDOW_MS).toISOString();
}

function validItem(m) {
  return m && typeof m === "object" && m.id != null && typeof m.createdAt === "string" && !Number.isNaN(Date.parse(m.createdAt)) &&
    (typeof m.message === "string" || typeof m.title === "string");
}
function cleanItem(m) {
  return { id: String(m.id), title: String(m.title || "").slice(0, 200), message: String(m.message || "").slice(0, 5000), createdAt: new Date(m.createdAt).toISOString() };
}
function isNew(m) { return Date.parse(m.createdAt) > Date.parse(seen); }
function unreadCount() { return state.items.filter(isNew).length; }

function loadCache() {
  try {
    const list = JSON.parse(storageGet(CACHE_KEY) || "[]");
    if (Array.isArray(list)) state.items = list.filter(validItem).map(cleanItem).slice(0, MAX_KEEP);
  } catch (_) { /* ignore */ }
}
function saveCache() { storageSet(CACHE_KEY, JSON.stringify(state.items)); }

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

/** HTML for the toolbar. Returns "" when no server address is configured. */
export function announcementsBellHtml() {
  if (!apiBase()) return "";
  if (seen === null) seen = loadSeen();
  const n = unreadCount();
  return (
    '<button class="pill-btn ann-bell-btn" type="button" aria-haspopup="dialog" title="Announcements from the developer" ' +
    'style="display:inline-flex;align-items:center;gap:4px;margin-right:6px;position:relative;">' +
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>' +
    '<span class="ann-bell-badge" style="' + (n ? "" : "display:none;") +
    'background:#e5534b;color:#fff;border-radius:99px;font-size:10px;line-height:1;padding:2px 5px;font-weight:700;">' + (n > 9 ? "9+" : n) + "</span></button>"
  );
}

function updateBadges() {
  const n = unreadCount();
  document.querySelectorAll(".ann-bell-badge").forEach((b) => {
    b.textContent = n > 9 ? "9+" : String(n);
    b.style.display = n ? "" : "none";
  });
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  if (s < 604800) return Math.floor(s / 86400) + " d ago";
  return new Date(iso).toLocaleDateString();
}

function ensureStyle() {
  if (document.getElementById("ann-bell-style")) return;
  const st = document.createElement("style");
  st.id = "ann-bell-style";
  st.textContent =
    ".ann-bell-panel{position:fixed;z-index:100000;width:340px;max-width:calc(100vw - 16px);max-height:min(70vh,480px);overflow:auto;background:#1e1f22;color:#e8e8ec;border:1px solid rgba(255,255,255,.12);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.5);font:13px/1.45 system-ui,sans-serif}" +
    ".ann-bell-panel header{display:flex;align-items:center;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.1);font-weight:600}" +
    ".ann-bell-panel header span{flex:1}.ann-bell-panel header button{background:none;border:0;color:#aaa;font-size:18px;cursor:pointer}" +
    ".ann-bell-item{padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.07)}.ann-bell-item h4{font-size:13px;margin:0 0 3px;display:flex;gap:6px;align-items:center}" +
    ".ann-bell-item p{margin:0;white-space:pre-wrap;word-break:break-word;color:#c8c8d0}.ann-bell-item time{color:#8a8a96;font-size:11.5px}" +
    ".ann-bell-dot{width:7px;height:7px;border-radius:50%;background:#5aa0ff;flex:none}.ann-bell-empty{padding:22px 14px;text-align:center;color:#9a9aa6}" +
    ".ann-bell-toasts{position:fixed;right:14px;bottom:14px;z-index:100001;display:flex;flex-direction:column;gap:8px;max-width:320px}" +
    ".ann-bell-toast{background:#1e1f22;color:#e8e8ec;border:1px solid #5aa0ff;border-radius:10px;padding:10px 12px;font:13px/1.4 system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.45)}" +
    ".ann-bell-toast b{display:block;margin-bottom:2px}";
  document.head.appendChild(st);
}

function renderPanel(freshIds) {
  if (!panel) return;
  panel.textContent = "";
  const head = document.createElement("header");
  const title = document.createElement("span");
  title.textContent = "Announcements";
  const x = document.createElement("button");
  x.type = "button"; x.setAttribute("aria-label", "Close"); x.textContent = "×";
  x.addEventListener("click", closePanel);
  head.appendChild(title); head.appendChild(x);
  panel.appendChild(head);
  if (!state.items.length) {
    const e = document.createElement("div");
    e.className = "ann-bell-empty";
    e.textContent = state.status === "error" ? "Couldn't reach the server. Try again later." : "No announcements yet.";
    panel.appendChild(e);
    return;
  }
  state.items.forEach((m) => {
    const box = document.createElement("div");
    box.className = "ann-bell-item";
    const h = document.createElement("h4");
    if (freshIds && freshIds[m.id]) { const d = document.createElement("span"); d.className = "ann-bell-dot"; h.appendChild(d); }
    h.appendChild(document.createTextNode(m.title || "Announcement"));
    const p = document.createElement("p"); p.textContent = m.message;
    const t = document.createElement("time"); t.textContent = ago(m.createdAt);
    box.appendChild(h); box.appendChild(p); box.appendChild(t);
    panel.appendChild(box);
  });
}

function markSeen() {
  const newest = state.items.reduce((max, m) => Math.max(max, Date.parse(m.createdAt)), 0);
  if (newest > Date.parse(seen)) { seen = new Date(newest).toISOString(); storageSet(SEEN_KEY, seen); }
  updateBadges();
}

function closePanel() {
  state.open = false;
  if (panel) panel.style.display = "none";
}

function openPanel(anchor) {
  ensureStyle();
  if (!panel) {
    panel = document.createElement("div");
    panel.className = "ann-bell-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Announcements");
    document.body.appendChild(panel);
    document.addEventListener("pointerdown", (e) => {
      if (!state.open) return;
      if (panel.contains(e.target) || (e.target.closest && e.target.closest(".ann-bell-btn"))) return;
      closePanel();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.open) closePanel(); });
  }
  const fresh = {};
  state.items.forEach((m) => { if (isNew(m)) fresh[m.id] = true; });
  renderPanel(fresh);
  panel.style.display = "block";
  const r = anchor ? anchor.getBoundingClientRect() : { right: window.innerWidth - 10, bottom: 40 };
  panel.style.top = Math.round(r.bottom + 6) + "px";
  panel.style.left = Math.max(8, Math.min(window.innerWidth - 348, Math.round(r.right - 340))) + "px";
  state.open = true;
  markSeen();
  refresh(); // also fetch anything newer
}

function toast(title, text) {
  ensureStyle();
  if (!toastHost) { toastHost = document.createElement("div"); toastHost.className = "ann-bell-toasts"; toastHost.setAttribute("aria-live", "polite"); document.body.appendChild(toastHost); }
  const t = document.createElement("div");
  t.className = "ann-bell-toast"; t.setAttribute("role", "status");
  const b = document.createElement("b"); b.textContent = title || "New announcement";
  const s = document.createElement("span"); s.textContent = String(text || "").slice(0, 140);
  t.appendChild(b); t.appendChild(s);
  const remove = () => { if (t.parentNode) t.parentNode.removeChild(t); };
  t.addEventListener("click", () => { remove(); if (!state.open) openPanel(document.querySelector(".ann-bell-btn")); });
  toastHost.appendChild(t);
  while (toastHost.children.length > 3) toastHost.removeChild(toastHost.children[0]);
  setTimeout(remove, 9000);
}

let inflight = false;
function refresh() {
  const base = apiBase();
  if (!base || inflight) return;
  inflight = true;
  const newest = state.items.reduce((max, m) => Math.max(max, Date.parse(m.createdAt)), 0);
  const after = newest ? new Date(newest).toISOString() : EPOCH;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const to = setTimeout(() => controller && controller.abort(), 12000);
  fetch(base + "/api/developer-messages?after=" + encodeURIComponent(after) + "&limit=100", { headers: { Accept: "application/json" }, signal: controller ? controller.signal : undefined })
    .then((res) => { if (!res.ok) throw new Error("status " + res.status); return res.json(); })
    .then((data) => {
      const list = Array.isArray(data) ? data : data && (data.items || data.messages) || [];
      const known = {};
      state.items.forEach((m) => { known[m.id] = true; });
      const arrived = list.filter(validItem).map(cleanItem).filter((m) => !known[m.id]);
      state.status = "ok";
      if (!arrived.length) return;
      state.items = state.items.concat(arrived).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, MAX_KEEP);
      saveCache();
      if (state.open) {
        const fresh = {};
        arrived.forEach((m) => { fresh[m.id] = true; });
        renderPanel(fresh);
        markSeen();
      } else {
        const unread = arrived.filter(isNew);
        if (unread.length === 1) toast(unread[0].title, unread[0].message);
        else if (unread.length > 1) toast(unread.length + " new announcements", "Click the bell to read them.");
      }
      updateBadges();
    })
    .catch(() => { state.status = "error"; })
    .then(() => { clearTimeout(to); inflight = false; });
}

/** Call once at editor start. Safe to call again. */
export function initAnnouncements() {
  if (state.started || !apiBase()) return;
  state.started = true;
  seen = loadSeen();
  loadCache();
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest(".ann-bell-btn");
    if (!btn) return;
    if (state.open) closePanel(); else openPanel(btn);
  });
  updateBadges();
  setTimeout(refresh, 1200);
  timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  window.addEventListener("online", refresh);
}
