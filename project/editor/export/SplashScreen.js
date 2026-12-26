/**
 * editor/export/SplashScreen.js
 *
 * The optional "Made with Realot Studio" intro (Export window tick box).
 * The hexagon logo's own tiles fly in and lock together, a light passes over
 * them, then the wordmark appears. It is inlined into the exported
 * index.html (no extra files, nothing that can 404), starts before any game
 * script downloads, and doubles as the loading screen: it stays until BOTH
 * the animation has played and the game says it is ready.
 *
 * Contract with the exported main.js:
 *   window.__realotSplash             Promise, resolves when the intro is gone
 *   window.__realotSplashReady()      the game finished loading
 *   window.__realotSplashProgress(n)  0..1 loading progress
 *   window.__realotSplashAbort()      boot failed: get out of the way
 *
 * EDITOR-ONLY FILE (the generated markup ships inside the game).
 */

// The Realot mark (same outline as /favicon.svg).
const LOGO_PATH = "M578,812 L566,803 L561,801 L552,794 L528,780 L495,758 L489,758 L441,785 L428,791 L409,803 L407,812 L407,824 L408,825 L407,829 L407,840 L408,841 L407,890 L409,900 L413,903 L419,902 L432,894 L518,851 L529,844 L553,833 L577,820 L579,818Z M249,727 L246,730 L246,824 L248,830 L255,835 L296,857 L301,861 L314,867 L338,882 L363,895 L373,902 L376,903 L381,902 L384,898 L384,886 L385,885 L384,880 L384,807 L383,805 L362,791 L353,787 L340,778 L272,739 L263,732 L256,728Z M2,514 L1,516 L2,517 L1,518 L1,534 L2,535 L1,677 L2,678 L2,695 L6,702 L66,738 L75,742 L83,748 L105,760 L148,787 L155,790 L194,815 L201,818 L204,821 L217,828 L223,827 L228,821 L228,811 L229,810 L229,721 L228,719 L216,709 L212,708 L199,699 L177,687 L166,679 L128,658 L107,644 L106,576 L98,566 L80,557 L69,549 L48,538 L7,513Z M699,511 L694,512 L686,521 L686,644 L685,646 L598,700 L527,742 L520,749 L521,756 L528,762 L536,766 L545,773 L569,787 L594,804 L608,811 L614,809 L629,800 L637,794 L784,705 L791,699 L794,693 L793,567 L781,561 L768,552 L751,543Z M791,253 L787,253 L753,274 L702,303 L690,313 L686,320 L686,484 L687,487 L717,507 L732,515 L776,543 L783,546 L789,543 L794,533 L794,505 L793,504 L794,498 L794,477 L793,476 L793,464 L794,463 L794,438 L793,437 L794,429 L793,419 L794,413 L794,399 L793,398 L794,260 L793,255Z M4,253 L1,258 L1,272 L2,273 L1,483 L6,496 L9,499 L76,538 L97,549 L100,549 L105,547 L107,544 L107,322 L101,309 L98,306 L50,279 L22,262 L16,257 L8,253Z M377,158 L321,192 L282,218 L272,223 L231,250 L221,255 L207,265 L128,314 L128,330 L127,331 L128,333 L127,342 L127,401 L128,402 L127,408 L127,627 L131,638 L216,688 L218,689 L227,688 L230,684 L230,573 L242,564 L362,770 L384,784 L393,788 L397,788 L463,752 L465,745 L420,666 L384,607 L379,596 L365,575 L360,564 L357,561 L336,526 L328,510 L343,499 L378,478 L382,473 L383,465 L383,422 L382,421 L383,415 L383,349 L382,348 L382,335 L383,334 L382,312 L383,311 L383,268 L382,267 L383,264 L383,226 L382,221 L383,213 L382,206 L383,200 L382,199 L382,186 L383,179 L382,178 L382,162 L381,160Z M279,344 L281,349 L281,418 L279,421 L233,449 L232,448 L232,376 L237,371Z M415,157 L410,160 L408,166 L408,460 L409,463 L414,468 L519,531 L543,547 L553,552 L563,560 L563,575 L447,646 L443,649 L440,654 L440,662 L445,673 L482,736 L487,740 L493,740 L663,638 L669,626 L669,499 L668,497 L515,402 L512,399 L512,344 L514,343 L528,351 L547,364 L554,367 L563,375 L563,411 L567,417 L655,471 L662,471 L666,467 L669,458 L669,326 L668,325 L668,315 L627,288 L620,285 L571,253 L561,248 L549,239 L531,229 L522,222 L483,199 L444,173Z M532,191 L531,210 L534,214 L673,300 L681,299 L689,293 L698,289 L703,285 L768,248 L771,245 L777,231 L777,225 L774,222 L767,219 L761,214 L738,201 L670,158 L658,152 L628,132 L621,134 L615,139 L534,188Z M261,190 L246,179 L223,166 L212,158 L200,152 L173,134 L167,132 L21,222 L16,227 L16,231 L22,253 L26,259 L106,302 L117,304 L260,215 L262,211Z M411,3 L409,7 L408,15 L408,129 L412,136 L500,190 L506,190 L521,182 L560,157 L590,140 L594,136 L599,116 L595,110 L480,41 L474,36 L448,21 L424,5 L416,1Z M384,5 L379,1 L375,2 L200,109 L195,114 L195,121 L200,143 L207,149 L231,161 L285,191 L293,191 L378,139 L382,135 L384,129 L384,73 L385,72 L384,70 L385,61Z";

const MIN_SHOW_MS = 2800;

const CSS = `
#rs-splash{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 42%,#1b1b1f 0%,#050506 62%,#000 100%);color:#e9e9ee;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;transition:opacity .45s ease;touch-action:none;user-select:none;-webkit-user-select:none}
#rs-splash.rs-out{opacity:0;pointer-events:none}
#rs-splash svg{width:min(34vmin,240px);height:auto;overflow:visible}
#rs-splash .rs-tile{opacity:0;animation:rs-lock .85s cubic-bezier(.2,.9,.25,1.12) forwards}
#rs-splash .rs-shine{animation:rs-shine .9s ease-in-out 1.35s both}
#rs-splash .rs-made{margin-top:5vmin;font-size:clamp(10px,2vmin,14px);letter-spacing:.55em;text-indent:.55em;color:#8d8d97;opacity:0;animation:rs-rise .7s ease-out 1.05s forwards}
#rs-splash .rs-name{margin-top:1.2vmin;font-size:clamp(22px,5.4vmin,42px);font-weight:800;letter-spacing:.2em;text-indent:.2em;white-space:nowrap;opacity:0;animation:rs-rise .7s ease-out 1.2s forwards}
#rs-splash .rs-name span{font-weight:300;color:#b4b4bd}
#rs-splash .rs-bar{position:absolute;left:50%;bottom:7vh;width:min(240px,50vw);height:2px;margin-left:calc(min(240px,50vw) / -2);background:#1d1d22;overflow:hidden}
#rs-splash .rs-bar i{display:block;height:100%;width:100%;background:#d8d8de;transform:scaleX(0);transform-origin:left;transition:transform .25s linear}
@keyframes rs-lock{from{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--rot)) scale(.6)}to{opacity:1;transform:none}}
@keyframes rs-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes rs-shine{from{transform:translateX(-1300px) skewX(-20deg)}to{transform:translateX(1900px) skewX(-20deg)}}
@media (prefers-reduced-motion:reduce){#rs-splash .rs-tile,#rs-splash .rs-made,#rs-splash .rs-name{animation:none;opacity:1}#rs-splash .rs-shine{display:none}}
`;

// Runs inside the exported game. Plain ES5 so old Android WebViews cope.
const SCRIPT = `
(function () {
  var root = document.getElementById("rs-splash");
  var group = document.getElementById("rs-tiles");
  var clip = document.getElementById("rs-clip-path");
  var full = clip.getAttribute("d");
  // One <path> per tile. A shape lying inside another is a hole (the R's
  // counter), so it stays with its parent.
  var parts = full.split(/(?=M)/).map(function (d) {
    var n = d.match(/-?\\d+/g).map(Number), b = [1e9, 1e9, -1e9, -1e9];
    for (var i = 0; i + 1 < n.length; i += 2) {
      b[0] = Math.min(b[0], n[i]); b[1] = Math.min(b[1], n[i + 1]);
      b[2] = Math.max(b[2], n[i]); b[3] = Math.max(b[3], n[i + 1]);
    }
    return { d: d, b: b };
  });
  parts.sort(function (x, y) { return (y.b[2] - y.b[0]) * (y.b[3] - y.b[1]) - (x.b[2] - x.b[0]) * (x.b[3] - x.b[1]); });
  var tiles = [];
  parts.forEach(function (p) {
    var host = null;
    tiles.forEach(function (t) {
      if (!host && p.b[0] > t.b[0] && p.b[1] > t.b[1] && p.b[2] < t.b[2] && p.b[3] < t.b[3] && (p.b[2] - p.b[0]) < 120) host = t;
    });
    if (host) host.d += p.d; else tiles.push({ d: p.d, b: p.b });
  });
  tiles.forEach(function (t) {
    var dx = (t.b[0] + t.b[2]) / 2 - 398, dy = (t.b[1] + t.b[3]) / 2 - 530;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var angle = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
    var el = document.createElementNS("http://www.w3.org/2000/svg", "path");
    el.setAttribute("d", t.d);
    el.setAttribute("class", "rs-tile");
    el.setAttribute("fill", "url(#rs-metal)");
    el.setAttribute("fill-rule", "evenodd");
    el.style.setProperty("--dx", Math.round(dx / len * 420) + "px");
    el.style.setProperty("--dy", Math.round(dy / len * 420) + "px");
    el.style.setProperty("--rot", (dx > 0 ? 14 : -14) + "deg");
    el.style.transformOrigin = ((t.b[0] + t.b[2]) / 2) + "px " + ((t.b[1] + t.b[3]) / 2) + "px";
    el.style.animationDelay = (0.05 + angle / (Math.PI * 2) * 0.55).toFixed(2) + "s";
    group.appendChild(el);
  });

  var bar = root.querySelector(".rs-bar i");
  var shownAt = Date.now(), ready = false, gone = false, done;
  window.__realotSplash = new Promise(function (resolve) { done = resolve; });
  function remove() {
    if (root.parentNode) root.parentNode.removeChild(root);
    done();
  }
  function leave() {
    if (gone) return;
    gone = true;
    root.className = "rs-out";
    setTimeout(remove, 460);
  }
  window.__realotSplashProgress = function (n) { bar.style.transform = "scaleX(" + Math.max(0, Math.min(1, n)) + ")"; };
  window.__realotSplashReady = function () {
    if (ready) return;
    ready = true;
    window.__realotSplashProgress(1);
    setTimeout(leave, Math.max(0, @@MIN@@ - (Date.now() - shownAt)));
  };
  window.__realotSplashAbort = function () { gone = true; remove(); };
  setTimeout(leave, 60000);
})();
`;

/** @returns {{ head: string, body: string }} markup for the exported index.html */
export function buildSplash() {
  const svg =
    '<svg viewBox="0 140 796 775" aria-hidden="true">' +
    '<defs><linearGradient id="rs-metal" gradientUnits="userSpaceOnUse" x1="0" y1="150" x2="0" y2="910">' +
    '<stop offset="0" stop-color="#f8f8fa"/><stop offset=".55" stop-color="#c9c9d0"/><stop offset="1" stop-color="#85858f"/></linearGradient>' +
    '<linearGradient id="rs-light" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/>' +
    '<stop offset=".5" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
    '<clipPath id="rs-clip"><path id="rs-clip-path" clip-rule="evenodd" d="' + LOGO_PATH + '"/></clipPath></defs>' +
    '<g id="rs-tiles"></g>' +
    '<g clip-path="url(#rs-clip)"><rect class="rs-shine" x="0" y="100" width="260" height="900" fill="url(#rs-light)" transform="translate(-600 0)"/></g>' +
    "</svg>";
  return {
    head: "<style>" + CSS + "</style>\n",
    body:
      '  <div id="rs-splash" role="img" aria-label="Made with Realot Studio">' + svg +
      '<div class="rs-made">MADE WITH</div><div class="rs-name">REALOT <span>STUDIO</span></div>' +
      '<div class="rs-bar"><i></i></div></div>\n' +
      "  <script>" + SCRIPT.replace("@@MIN@@", String(MIN_SHOW_MS)) + "</script>\n",
  };
}
