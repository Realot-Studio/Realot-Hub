/**
 * editor/export/ExportGame.js
 *
 * Builds a real, standalone, ownership-transferred export of the
 * current project — a .zip the user can unzip and open (or host)
 * completely independently of Realot's editor. This is NOT the
 * same file as ProjectIO.js's exportProject(): that one is a re-
 * loadable PROJECT save (keeps editor-only data like the full asset
 * catalogue as base64 JSON, scripts.json, layers.json, etc, so the
 * project can be re-opened for further editing). This one is a
 * PLAYABLE GAME BUILD: no editor code, no Monaco, no project-catalogue
 * JSON, no way to re-import it into the editor — just the runtime
 * files + scene data + converted assets needed to run the game alone.
 *
 * Ownership: the exported game is the ORIGINAL, not a copy running
 * inside anything else. It boots its own PIXI.Application sized to
 * the real browser window (see buildMainJs() below, adapted directly
 * from player/main.js — the same file already used for this exact
 * purpose) and drives its own requestAnimationFrame loop with nothing
 * else attached to that loop. It never shares a JS event loop, a GPU
 * context, or a CPU frame budget with the editor — unlike the editor's
 * own Play-mode popup (editor/viewport/play-popup.js), which is
 * legitimately still "inside" the editor's browser tab/process even
 * though it's a separate window, an exported build opened in its own
 * tab (or hosted and opened fresh) has nothing else competing for its
 * frame time, so it runs at the FPS the device can actually sustain.
 *
 * Asset handling (see TranscodeAssets.js + UsedAssets.js):
 *   - Every sprite/audio asset is re-encoded to a smaller delivery
 *     format (AVIF/WebP for images, Opus/WebM for audio) and written
 *     as its own REAL BINARY FILE under assets/ — never re-embedded as
 *     a base64 string anywhere in the export. This is what keeps the
 *     export's payload size proportional to the actual compressed
 *     asset bytes instead of the ~33% base64 inflation ProjectIO.js's
 *     project-save format deliberately still uses (a project SAVE
 *     needs the dataUrl round-trip fidelity that format buys it — see
 *     that file's own doc comment — a GAME BUILD does not).
 *   - Assets never referenced by any scene, prefab, or script (see
 *     UsedAssets.js) are left out of the export entirely.
 *
 * Runtime files: everything under /runtime (see RUNTIME_FILES below)
 * plus the exact vendor files the runtime actually imports (PIXI,
 * Rapier's .mjs + its one .wasm file — NOT Rapier's .d.ts/.map/.cjs
 * files, which only exist for editor tooling/TypeScript and add ~3MB
 * of dead weight to a build that will never read them) plus Hammer.js
 * (touch gesture support — runtime/scripting/ScriptAPI.js's touch API
 * optionally uses it). No /editor file is ever referenced, so deleting
 * /editor entirely (see player/main.js's own file header, which
 * already states this invariant for the exact same reason) cannot
 * break an exported build.
 *
 * EDITOR-ONLY FILE.
 */

import { findUsedAssetKeys } from "./UsedAssets.js";
import { transcodeImage, transcodeAudio, renderIconPng } from "./TranscodeAssets.js";
import { packAtlases } from "./AtlasPacker.js";
import { getAllScripts, getScriptSource } from "../scripting/ScriptStorage.js";
import { syncScriptSourcesInScenes } from "../scripting/ScriptSync.js";
import { ENGINE_VERSION } from "../../runtime/EngineVersion.js";
import { getNavAreaNames } from "../state/NavAreas.js";
import { buildSplash } from "./SplashScreen.js";
import { buildServiceWorker } from "./GameServiceWorker.js";

/**
 * Every /runtime file the exported build needs, relative to
 * project/runtime/. Kept as an explicit list (not "everything found by
 * walking the directory at export time") so a stray editor-debug file
 * accidentally dropped into /runtime can never silently ship in a
 * build, and so this list is easy to audit/extend right alongside
 * wherever a new runtime file gets added. Excludes every *.test.mjs —
 * those are dev-only and never imported by runtime/index.js's own
 * import graph.
 */
/** Exported games never run faster than this many frames per second, whatever
 *  the player's monitor refresh rate is. Saves battery and GPU on 165/240 Hz
 *  screens. Enforced by runtime/core/GameLoop.js's FPS cap. */
const EXPORT_MAX_FPS = 140;

const RUNTIME_FILES = [
  "EngineVersion.js",
  "assets/AssetManager.js",
  "assets/AssetRegistry.js",
  "core/MemoryWatchdog.js",
  "core/Hierarchy.js",
  "components/AudioListener.js",
  "components/AudioSource.js",
  "components/Camera.js",
  "components/CharacterController.js",
  "components/ChatLog.js",
  "components/Collider2D.js",
  "components/Joint2D.js",
  "components/Joystick.js",
  "components/Light.js",
  "components/LightingSettings.js",
  "components/NavAgent2D.js",
  "components/NavWorld2D.js",
  "components/Rigidbody2D.js",
  "components/Script.js",
  "components/ShadowCaster.js",
  "components/ShapeRenderer.js",
  "components/SpeechBubble.js",
  "components/SpriteAnimation.js",
  "components/SpriteRenderer.js",
  "components/StrokePath.js",
  "components/StrokePathGeometry.js",
  "components/TextInput.js",
  "components/TextRenderer.js",
  "components/Tilemap.js",
  "components/Tileset.js",
  "components/Transform.js",
  "core/CameraUtils.js",
  "core/Entity.js",
  "core/GameLoop.js",
  "core/MobileViewport.js",
  "core/System.js",
  "core/World.js",
  "index.js",
  "pathfinding/AStar.js",
  "pathfinding/NavWorldBaker.js",
  "physics/ColliderGeometry.js",
  "physics/PhysicsWorld.js",
  "physics/RapierLoader.js",
  "prefabs/PrefabPropagation.js",
  "pooling/ObjectPool.js",
  "prefabs/PrefabRegistry.js",
  "scene/SceneLoader.js",
  "scene/SceneManager.js",
  "scene/SceneSerializer.js",
  "scripting/CastSyntax.js",
  "scripting/InspectSyntax.js",
  "scripting/NavAPI.js",
  "scripting/SaveStore.js",
  "scripting/SoundInfo.js",
  "scripting/ScriptAPI.js",
  "scripting/TweenEasing.js",
  "scripting/components/AnimatorAPI.js",
  "scripting/components/AudioAPI.js",
  "scripting/components/AudioListenerAPI.js",
  "scripting/components/CameraAPI.js",
  "scripting/components/ChatLogAPI.js",
  "scripting/components/ColliderAPI.js",
  "scripting/components/ControllerAPI.js",
  "scripting/components/JointAPI.js",
  "scripting/components/JoystickAPI.js",
  "scripting/components/LightAPI.js",
  "scripting/components/NavAgentAPI.js",
  "scripting/components/LightingSettingsAPI.js",
  "scripting/components/RigidbodyAPI.js",
  "scripting/components/SaveAPI.js",
  "scripting/components/ShadowCasterAPI.js",
  "scripting/components/ShapeAPI.js",
  "scripting/components/SpeechBubbleAPI.js",
  "scripting/components/SpriteAPI.js",
  "scripting/components/StateAPI.js",
  "scripting/components/StrokePathAPI.js",
  "scripting/components/TextAPI.js",
  "scripting/components/TextInputAPI.js",
  "scripting/components/TouchTrackAPI.js",
  "scripting/components/TransformAPI.js",
  "systems/AnimationSystem.js",
  "systems/AudioListenerSystem.js",
  "systems/AudioSystem.js",
  "systems/AutoTileRules.js",
  "systems/CameraRenderSystem.js",
  "systems/ControllerSystem.js",
  "systems/JoystickSystem.js",
  "systems/LightGlowFilter.js",
  "systems/LightTextureShaderSource.js",
  "systems/LightingQuality.js",
  "systems/LightingShaderSource.js",
  "systems/LightingSystem.js",
  "systems/NavWorldSystem.js",
  "systems/PhysicsSystem.js",
  "systems/RenderSystem.js",
  "systems/JointVisualSmoothing.js",
  "systems/ScriptSystem.js",
  "systems/SpeechBubbleSystem.js",
  "systems/SpriteLightFilter.js",
  "systems/TextInputSystem.js",
  "systems/TilemapSystem.js",
];

/** Vendor files actually imported by the runtime — see file header. */
const VENDOR_FILES = [
  { src: "vendor/pixi/pixi.min.js", dest: "vendor/pixi/pixi.min.js" },
  { src: "vendor/hammer/hammer.min.js", dest: "vendor/hammer/hammer.min.js" },
  {
    src: "vendor/@dimforge/rapier2d-compat/dist/rapier.mjs",
    dest: "vendor/@dimforge/rapier2d-compat/dist/rapier.mjs",
  },
  {
    src: "vendor/@dimforge/rapier2d-compat/dist/rapier_wasm2d_bg.wasm",
    dest: "vendor/@dimforge/rapier2d-compat/dist/rapier_wasm2d_bg.wasm",
  },
  // License notices for the three libraries above. Their licenses (MIT,
  // Apache-2.0) require the notice to travel with every copy, so this
  // goes into every export at the game's root.
  {
    src: "vendor/RUNTIME_LICENSES.txt",
    dest: "THIRD_PARTY_LICENSES.txt",
  },
];

/**
 * Fetches one of the editor's OWN static files as raw bytes, so the
 * exact same bundled vendor/runtime source this editor session is
 * running (not a re-download, not a different version) is what gets
 * packed into the export. Works because /project/runtime and
 * /project/vendor are served as plain static files right alongside
 * the editor itself (this whole app is deployed as one static site —
 * see /DEPLOY.md) — export never needs network access to anywhere
 * outside this same origin.
 * @param {string} relativePath relative to project/editor/export/ (this file)
 * @returns {Promise<Uint8Array>}
 */
async function fetchLocalFile(relativePath) {
  // The normal module-relative URL is the right source of truth, but some
  // preview/proxy layers can serve an editor module from a rewritten nested
  // URL while static files still live at the project's canonical paths. Try
  // that canonical path as a second, same-origin candidate so one stale
  // module URL cannot make a valid runtime file look missing.
  const candidates = [new URL(relativePath, import.meta.url)];
  const normalized = relativePath.replace(/^(\.\.\/)+/, "");
  const rootPrefix = relativePath.startsWith("../../../") ? "/" : "/project/";
  const canonical = new URL(rootPrefix + normalized, window.location.origin);
  if (canonical.href !== candidates[0].href) candidates.push(canonical);

  let lastStatus = 0;
  for (const url of candidates) {
    const res = await fetch(url.href);
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    lastStatus = res.status;
  }
  throw new Error("Failed to read " + relativePath + " (" + lastStatus + ")");
}

/**
 * @param {string} name
 * @returns {string} lowercase, filesystem/URL-safe slug
 */
function slugify(name) {
  return (name || "game").trim().replace(/[^a-zA-Z0-9_-]+/g, "-").toLowerCase().replace(/^-+|-+$/g, "") || "game";
}


/** Clips longer than this stay as streamed audio elements instead of being decoded whole into memory. */
const AUDIO_STREAM_THRESHOLD_BYTES = 1.5 * 1024 * 1024;

/** Every string value anywhere inside `node` that is a member of `keySet`. */
function collectKnownKeys(node, keySet, out, seen) {
  if (node == null) return;
  if (typeof node === "string") { if (keySet.has(node)) out.add(node); return; }
  if (typeof node !== "object" || seen.has(node)) return;
  seen.add(node);
  if (Array.isArray(node)) { for (const v of node) collectKnownKeys(v, keySet, out, seen); return; }
  for (const k in node) collectKnownKeys(node[k], keySet, out, seen);
}

/** Frame keys in the order clips play them (so a clip's frames land side by side in one atlas). */
function orderedFrameKeys(sources) {
  const order = [];
  const seenKeys = new Set();
  const seenObj = new WeakSet();
  const walk = (node) => {
    if (!node || typeof node !== "object" || seenObj.has(node)) return;
    seenObj.add(node);
    if (Array.isArray(node)) { for (const v of node) walk(v); return; }
    if (Array.isArray(node.clips) && "currentClipId" in node) {
      for (const clip of node.clips) {
        for (const f of (clip && clip.frames) || []) {
          if (f && f.spriteKey && !seenKeys.has(f.spriteKey)) { seenKeys.add(f.spriteKey); order.push(f.spriteKey); }
        }
      }
      return;
    }
    for (const k in node) walk(node[k]);
  };
  for (const src of sources) walk(src);
  return order;
}

/**
 * Per-scene asset lists (what Unity's build/Addressables groups give you):
 * which sprites + sounds each scene needs, plus a "shared" set for anything
 * only prefabs or scripts reference. The exported game loads shared + the
 * active scene before starting, and the other scenes in the background.
 */
function buildSceneAssetLists(allScenes, activeSceneId, prefabs, usedSpriteKeys, usedAudioKeys, shippedSpriteKeys, shippedAudioKeys) {
  const scenes = [];
  const inAnyScene = { sprites: new Set(), audio: new Set() };
  for (const sc of allScenes) {
    const sp = new Set();
    const au = new Set();
    collectKnownKeys(sc.data, shippedSpriteKeys, sp, new WeakSet());
    collectKnownKeys(sc.data, shippedAudioKeys, au, new WeakSet());
    sp.forEach((k) => inAnyScene.sprites.add(k));
    au.forEach((k) => inAnyScene.audio.add(k));
    scenes.push({ id: sc.id, name: sc.name, sprites: Array.from(sp), audio: Array.from(au) });
  }
  const shared = { sprites: new Set(), audio: new Set() };
  collectKnownKeys(prefabs, shippedSpriteKeys, shared.sprites, new WeakSet());
  collectKnownKeys(prefabs, shippedAudioKeys, shared.audio, new WeakSet());
  shippedSpriteKeys.forEach((k) => { if (!inAnyScene.sprites.has(k)) shared.sprites.add(k); });
  shippedAudioKeys.forEach((k) => { if (!inAnyScene.audio.has(k)) shared.audio.add(k); });
  return {
    activeId: activeSceneId,
    shared: { sprites: Array.from(shared.sprites), audio: Array.from(shared.audio) },
    scenes,
  };
}


/**
 * Builds the exported game's standalone bootstrap script — the same
 * boot sequence as player/main.js (real-window-sized PIXI app,
 * followMainCamera:true so RenderSystem/computeScreenFit fit the Main
 * Camera's reference resolution into the real screen exactly like the
 * editor's Play popup previews it — see CameraUtils.js), adapted only
 * in how assets are registered: real relative file URLs (assets/...)
 * instead of the editor's in-memory dataUrl catalogue, since an
 * exported build has no AssetRegistry/editor session to read from.
 *
 * @param {{ spriteManifest: Array<{key:string,file:string}>, audioManifest: Array<{key:string,file:string}>, gameFps: number, navAreaNames: string[] }} opts
 * @returns {string} JS source for main.js
 */
function buildMainJs(opts) {
  const spriteManifest = opts.spriteManifest;
  const audioManifest = opts.audioManifest;
  const gameFps = opts.gameFps;
  const sceneAssets = opts.sceneAssets || { activeId: null, shared: { sprites: [], audio: [] }, scenes: [] };
  // Baked in at export time (an exported build has no localStorage-backed
  // NavAreas.js registry to read at runtime, same reason spriteManifest/
  // audioManifest are baked file lists rather than live AssetRegistry
  // lookups) — backs nav.areaIndex()/nav.areaMask() in the shipped game.
  // See runtime/index.js's createGame({ navAreaNames }) and NavAPI.js.
  const navAreaNames = opts.navAreaNames || [];
  return [
    "/**",
    " * main.js — standalone exported Realot game.",
    " * Generated by Realot's Export feature. Imports ONLY from ./runtime —",
    " * this file + index.html is the entire game. No editor code is present",
    " * or required; this build owns its own render loop outright and does",
    " * not share CPU/GPU time with anything else.",
    " */",
    'import { createGame } from "./runtime/index.js";',
    'import { getSafeRendererResolution, prepareGameCanvas } from "./runtime/core/MobileViewport.js";',
    'import { registerTexture, registerLazyTexture, registerAudio, registerLazyAtlasFrame, markAudioStreaming, preloadTextures, preloadAudioBuffers } from "./runtime/assets/AssetManager.js";',
    'import { RenderSystem } from "./runtime/systems/RenderSystem.js";',
    'import { CAMERA } from "./runtime/components/Camera.js";',
    'import { TRANSFORM } from "./runtime/components/Transform.js";',
    "",
    "const SPRITE_MANIFEST = " + JSON.stringify(spriteManifest) + ";",
    "const AUDIO_MANIFEST = " + JSON.stringify(audioManifest) + ";",
    "const SCENE_ASSETS = " + JSON.stringify(sceneAssets) + ";",
    "",
    "// Animation frames are loaded on first use (see registerLazyTexture) so a",
    "// game with hundreds of frames boots fast and doesn't decode them all",
    "// into memory up front. Everything else loads before the game starts.",
    "function loadSpriteAssets() {",
    "  const eager = [];",
    "  for (const entry of SPRITE_MANIFEST) {",
    '    if (entry.atlas) registerLazyAtlasFrame(entry.key, entry.atlas, entry.x, entry.y, entry.w, entry.h);',
    '    else if (entry.key.indexOf("animframe_") === 0) registerLazyTexture(entry.key, entry.file);',
    "    else eager.push(entry);",
    "  }",
    "  const loads = eager.map(function (entry) {",
    "    return new Promise(function (resolve) {",
    "      let settled = false;",
    "      const finish = function () {",
    "        if (settled) return;",
    "        settled = true;",
    "        resolve();",
    "      };",
    "      try {",
    "        const texture = PIXI.Texture.from(entry.file);",
    "        if (texture.baseTexture.valid) {",
    "          registerTexture(entry.key, texture);",
    "          finish();",
    "        } else {",
    '          texture.baseTexture.once("loaded", function () { registerTexture(entry.key, texture); finish(); });',
    '          texture.baseTexture.once("error", function () { console.error("[game] Failed to load sprite (baseTexture error event):", entry.file); finish(); });',
    "          // Belt-and-suspenders timeout: PIXI v7's \"error\" event on",
    "          // baseTexture does not reliably fire for every failure mode",
    "          // of the underlying <img>/network fetch (e.g. some 404s or",
    "          // blocked requests resolve the DOM's own error handling",
    "          // without ever reaching baseTexture's own emitter). Without",
    "          // this, a single bad/missing sprite path would leave this",
    "          // promise (and therefore Promise.all + the whole boot())",
    "          // hanging forever with no thrown error and no console",
    "          // message — exactly a silent black-screen/12s-timeout boot",
    "          // failure. 8s is comfortably longer than any real image",
    "          // load should take, including on a slow connection.",
    "          setTimeout(function () {",
    "            if (settled) return;",
    '            console.error("[game] Sprite never finished loading (timed out) - check this path exists in the export:", entry.file);',
    "            finish();",
    "          }, 8000);",
    "        }",
    "      } catch (err) {",
    '        console.error("[game] Failed to load sprite:", entry.file, err);',
    "        finish();",
    "      }",
    "    });",
    "  });",
    "  return Promise.all(loads);",
    "}",
    "",
    "function loadAudioAssets() {",
    "  for (const entry of AUDIO_MANIFEST) { registerAudio(entry.key, entry.file); if (entry.stream) markAudioStreaming(entry.key); }",
    "}",
    "",
    "// Loads the active scene through loadFromData() so scene.restart()",
    "// has the _initialSceneData snapshot it needs (see runtime/index.js:",
    "// loadScene(url) alone does NOT set that snapshot, only loadFromData",
    "// does — a restart with no snapshot silently does nothing). This is",
    "// the ONLY fetch boot() waits on; it is deliberately just the one",
    "// request, same as the simple, previously-proven-reliable version of",
    "// this file, so a slow/unavailable network can only ever block boot",
    "// on a single file instead of a chain of several.",
    "//",
    "// The REST of the project's scenes (needed only for scene.load('Name')",
    "// to another scene at runtime) are loaded separately, in the",
    "// background, AFTER the game is already up and rendering — see",
    "// loadRemainingScenesInBackground() below. A project with only one",
    "// scene, or a host that can't serve scenes/index.json for any reason,",
    "// still boots exactly like before; only scene.load() to an OTHER",
    "// scene stops working, silently logged as a warning, not a boot",
    "// failure.",
    "async function loadActiveScene(game) {",
    "  // Prefab catalogue (pool.create(\"Name\") / pool.get(\"Name\") clone prefabs by name). Fetched",
    "  // alongside scene.json; a missing/failed prefabs.json never blocks boot.",
    '  const prefabsReq = fetch("./prefabs.json").then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });',
    '  const res = await fetch("./scene.json");',
    "  if (!res.ok) throw new Error(\"Failed to fetch scene.json (\" + res.status + \")\");",
    "  const data = await res.json();",
    "  const prefabRecords = await prefabsReq;",
    "  if (prefabRecords && prefabRecords.length) game.restoreProjectPrefabs(prefabRecords);",
    "  game.loadFromData(data);",
    "  return data;",
    "}",
    "",
    "function loadRemainingScenesInBackground(game) {",
    '  fetch("./scenes/index.json")',
    "    .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error(\"no scenes/index.json (\" + res.status + \")\")); })",
    "    .then(function (index) {",
    "      return Promise.all(index.map(function (entry) {",
    '        return fetch("./scenes/" + entry.file)',
    "          .then(function (res) { return res.json(); })",
    "          .then(function (payload) { return { id: payload.id || entry.id, name: payload.name || entry.name, data: payload.data }; });",
    "      }));",
    "    })",
    "    .then(function (allScenes) {",
    "      if (allScenes.length) game.loadAllScenes(allScenes);",
    "    })",
    "    .catch(function (err) {",
    '      console.warn("[game] Could not load the full scene list in the background; scene.load() to other scenes will not work.", err);',
    "    });",
    "}",
    "",
    "// \u2500\u2500 Per-scene asset loading (Unity-style: the build knows what each scene needs) \u2500\u2500",
    "// Before the first frame: everything shared + the ACTIVE scene (animation",
    "// atlases decoded and uploaded, sounds decoded), behind a progress bar.",
    "// After the game runs: the other scenes' assets, one scene at a time, at low",
    "// priority \u2014 so scene.load() to another scene is as smooth as the first one.",
    "function lazyOnly(keys) {",
    "  return keys.filter(function (k) { return k.indexOf(\"animframe_\") === 0; });",
    "}",
    "",
    "function createLoadingBar() {",
    "  const wrap = document.createElement(\"div\");",
    "  wrap.style.cssText = \"position:fixed;left:0;right:0;bottom:0;height:3px;background:rgba(255,255,255,0.12);z-index:99999;pointer-events:none;\";",
    "  const bar = document.createElement(\"div\");",
    "  bar.style.cssText = \"height:100%;width:0%;background:#6366f1;transition:width 120ms linear;\";",
    "  wrap.appendChild(bar);",
    "  document.body.appendChild(wrap);",
    "  return {",
    "    set: function (done, total) { bar.style.width = (total ? Math.round((done / total) * 100) : 100) + \"%\"; },",
    "    remove: function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); },",
    "  };",
    "}",
    "",
    "async function preloadActiveSceneAssets() {",
    "  const active = SCENE_ASSETS.scenes.find(function (s) { return s.id === SCENE_ASSETS.activeId; });",
    "  let spriteKeys;",
    "  let audioKeys;",
    "  if (active) {",
    "    spriteKeys = lazyOnly(SCENE_ASSETS.shared.sprites.concat(active.sprites));",
    "    audioKeys = SCENE_ASSETS.shared.audio.concat(active.audio);",
    "  } else {",
    "    // no per-scene info available: fall back to loading everything",
    "    spriteKeys = lazyOnly(SPRITE_MANIFEST.map(function (e) { return e.key; }));",
    "    audioKeys = AUDIO_MANIFEST.map(function (e) { return e.key; });",
    "  }",
    "  const bar = createLoadingBar();",
    "  try {",
    "    await Promise.all([",
    "      preloadTextures(spriteKeys, {",
    "        concurrency: 8,",
    "        timeoutMs: 45000,",
    "        perTextureMs: 12000,",
    "        onProgress: function (done, total) { bar.set(done, total); if (window.__realotSplashProgress) window.__realotSplashProgress(total ? done / total : 1); },",
    "      }),",
    "      preloadAudioBuffers(audioKeys, { timeoutMs: 20000 }),",
    "    ]);",
    "  } finally {",
    "    bar.remove();",
    "  }",
    "}",
    "",
    "function finishOtherScenesInBackground() {",
    "  const others = SCENE_ASSETS.scenes.filter(function (s) { return s.id !== SCENE_ASSETS.activeId; });",
    "  if (!others.length && SCENE_ASSETS.scenes.length) return;",
    "  const lowMemory = typeof navigator.deviceMemory === \"number\" && navigator.deviceMemory < 4;",
    "  const fileOf = {};",
    "  SPRITE_MANIFEST.forEach(function (e) { fileOf[e.key] = e.atlas || e.file; });",
    "  AUDIO_MANIFEST.forEach(function (e) { fileOf[e.key] = e.file; });",
    "  setTimeout(async function () {",
    "    if (lowMemory) {",
    "      // decode nothing; just warm the cache so later loads are instant",
    "      const files = {};",
    "      others.forEach(function (sc) { sc.sprites.concat(sc.audio).forEach(function (k) { if (fileOf[k]) files[fileOf[k]] = true; }); });",
    "      for (const f of Object.keys(files)) { try { await fetch(f); } catch (_) {} }",
    "      return;",
    "    }",
    "    for (const sc of others) {",
    "      await preloadTextures(lazyOnly(sc.sprites), { concurrency: 2, timeoutMs: 120000, perTextureMs: 20000 });",
    "      await preloadAudioBuffers(sc.audio, { timeoutMs: 60000 });",
    "    }",
    "  }, 2000);",
    "}",
    "",
    "async function boot() {",
    '  const mount = document.getElementById("game-canvas");',
    "",
    "  const initialWidth = Math.max(1, mount.clientWidth || window.innerWidth || 800);",
    "  const initialHeight = Math.max(1, mount.clientHeight || window.innerHeight || 600);",
    "  const pixiApp = new PIXI.Application({",
    "    width: initialWidth,",
    "    height: initialHeight,",
    "    backgroundColor: 0x000000,",
    "    antialias: true,",
    "    autoDensity: true,",
    "    resolution: getSafeRendererResolution(initialWidth, initialHeight),",
    "  });",
    "  mount.appendChild(pixiApp.view);",
    "  prepareGameCanvas(pixiApp.view);",
    "",
    "  await loadSpriteAssets();",
    "  loadAudioAssets();",
    "",
    '  const game = createGame({ pixiApp, followMainCamera: true, gameId: document.title || "realot-game", navAreaNames: ' + JSON.stringify(navAreaNames) + ' });',
    "  game.loop.setTargetFps(" + JSON.stringify(gameFps || 0) + ");",
    "",
    "  let sceneData = null;",
    "  try {",
    "    sceneData = await loadActiveScene(game);",
    "  } catch (err) {",
    '    console.error("[game] Failed to load scene.json", err);',
    "  }",
    "  loadRemainingScenesInBackground(game);",
    "",
    "  try { await game.saveReady; } catch (err) { /* start with an empty save */ }",
    "",
    "  const validation = game.validate();",
    '  if (!validation.ok) console.error("[game] Scene validation failed:", validation.errors);',
    "",
    "  const mainCameraEntity = game.world.query(TRANSFORM, CAMERA).find(function (e) { return e.getComponent(CAMERA).isMain; });",
    "  if (mainCameraEntity) {",
    "    RenderSystem.applyBackgroundColor(pixiApp, mainCameraEntity.getComponent(CAMERA).backgroundColor);",
    "  }",
    "",
    '  function resizeGameToMount() {',
    '    var rect = mount.getBoundingClientRect();',
    '    var width = Math.max(1, Math.round(rect.width || mount.clientWidth || window.innerWidth));',
    '    var height = Math.max(1, Math.round(rect.height || mount.clientHeight || window.innerHeight));',
    '    pixiApp.renderer.resize(width, height);',
    '  }',
    '',
    '  window.addEventListener("resize", resizeGameToMount, { passive: true });',
    '  if (window.visualViewport) window.visualViewport.addEventListener("resize", resizeGameToMount, { passive: true });',
    '  resizeGameToMount();',
    "",
    "  try { await preloadActiveSceneAssets(); } catch (err) { /* never block boot on preload */ }",
    "",
    "  // With the intro enabled, the game waits for it to finish before running.",
    "  if (window.__realotSplashReady) { window.__realotSplashReady(); await window.__realotSplash; }",
    "",
    "  game.loop.start();",
    "  window.__realotGame = game;",
    "  finishOtherScenesInBackground();",
    "}",
    "",
    "boot().catch(function (err) {",
    '  console.error("[game] boot() failed:", err);',
    "  window.__realotBootError = (err && (err.stack || err.message)) || String(err);",
    '  window.dispatchEvent(new CustomEvent("realot-boot-error", { detail: window.__realotBootError }));',
    "});",
    "",
  ].join("\n");
}

/**
 * @param {string} title
 * @param {boolean} pwa whether to add the manifest link + SW registration
 * @param {boolean} hasFavicon whether icons/favicon.png was written into
 *   this export (see buildExport()'s icon-writing step) — controls
 *   whether index.html points at the actual icon file or falls back to
 *   the browser's default (no <link rel="icon"> at all) rather than
 *   referencing a file that was never written.
 * @param {string[]} preloadModules
 * @param {{ splash?: boolean, offlineCache?: boolean }} [extras]
 * @returns {string}
 */
function buildIndexHtml(title, pwa, hasFavicon, preloadModules, extras) {
  const splash = extras && extras.splash ? buildSplash() : { head: "", body: "" };
  // The browser normally discovers ES module imports one level at a time (a
  // slow waterfall of ~100 files). modulepreload hints let it fetch them all
  // in parallel up front — the cheap version of shipping one bundle.
  const modulePreloadTags = (preloadModules || []).map(function (u) { return '<link rel="modulepreload" href="' + u + '" />\n'; }).join("");
  const iconHref = pwa ? "./icons/icon-192.png" : "./icons/favicon.png";
  const pwaHead = pwa
    ? '<link rel="manifest" href="./manifest.webmanifest" />\n<meta name="theme-color" content="#000000" />\n' +
      (hasFavicon ? '<link rel="icon" href="' + iconHref + '" />\n<link rel="apple-touch-icon" href="' + iconHref + '" />\n' : "")
    : hasFavicon
    ? '<link rel="icon" type="image/png" href="' + iconHref + '" />\n'
    : "";
  // The service worker is a pure enhancement (offline caching / installability)
  // — it must never be able to break the game itself. Some hosts/preview
  // proxies 404 on sw.js and fall back to serving index.html for every
  // unmatched path; the browser then rejects registration with "unsupported
  // MIME type ('text/html')". That rejection is caught and swallowed here
  // (and marked __realotSwRegistered = false for anyone who wants to check)
  // instead of being left to reach window's unhandledrejection listener,
  // which would otherwise paint the fallback error screen over an already-
  // working game — see the fallback script's own comment below.
  // Registered for http(s) only: inside the desktop/Android wrappers the files
  // are already on disk and there is nothing to cache.
  const swBody = !extras || extras.offlineCache !== false
    ? '  <script>\n    if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {\n      window.addEventListener("load", function () {\n' +
      '        navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" }).then(function () {\n' +
      "          window.__realotSwRegistered = true;\n" +
      // ask the browser not to evict the cached game when disk space runs low
      "          if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});\n" +
      "        }).catch(function (err) {\n" +
      "          window.__realotSwRegistered = false;\n" +
      '          console.warn("[game] Offline support unavailable (service worker registration failed); the game itself is unaffected.", err);\n' +
      "        });\n" +
      "      });\n    }\n  </script>\n"
    : "";
  // Blank-screen safety net: if main.js (or anything it imports) fails
  // to load — a 404'd module on a host that doesn't serve extensionless/
  // nested paths correctly, a network blip, a corrupt upload — the
  // player otherwise sees nothing at all and no error, with zero
  // indication anything is wrong. This mirrors player/play.html's own
  // recovery script's SHOW-FALLBACK half (a visible message with a
  // Reload button) but deliberately skips its auto-reload-with-cache-
  // bust half: that trick is meant for iterating against a live editor
  // dev server, where a stale cached module is the likely cause and a
  // silent reload is the right first move. A published, standalone
  // export has no such dev server and no reason to believe a reload
  // will fix anything a first load didn't — looping reloads here would
  // just hide a real, permanent hosting problem behind repeated blank
  // flashes instead of telling the player (or the developer debugging
  // a bad upload) what actually happened. If game-canvas has gained a
  // <canvas> child, boot() got far enough to matter and this never
  // shows — see boot()'s own mount.appendChild(pixiApp.view) call.
  const fallbackScript =
    '<script>\n' +
    '(function(){\n' +
    '  var shown=false;\n' +
    '  function showFallback(detail){\n' +
    '    if (shown) return;\n' +
    '    shown=true;\n' +
    '    if (window.__realotSplashAbort) window.__realotSplashAbort();\n' +
    '    var el=document.getElementById("game-canvas")||document.body;\n' +
    '    var safeDetail=String(detail||"A required file failed to load.").replace(/[&<>]/g, function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;"}[c];});\n' +
    '    el.innerHTML="<div style=\\"display:flex;align-items:center;justify-content:center;height:100vh;flex-direction:column;background:#111;color:#fff;font-family:system-ui,sans-serif;text-align:center;padding:20px;box-sizing:border-box;\\">"+\n' +
    '      "<h2 style=\\"margin:0 0 8px;font-size:18px;\\">Game failed to load</h2>"+\n' +
    '      "<p style=\\"margin:0 0 16px;color:#999;font-size:13px;max-width:420px;white-space:pre-wrap;word-break:break-word;\\">"+safeDetail+"</p>"+\n' +
    '      "<button onclick=\\"location.reload()\\" style=\\"padding:8px 24px;background:#6366f1;border:none;border-radius:6px;color:#fff;cursor:pointer;font-size:13px;\\">Reload</button>"+\n' +
    '      "</div>";\n' +
    '  }\n' +
    '  window.addEventListener("error", function(e){\n' +
    '    var c=document.getElementById("game-canvas");\n' +
    '    if (c && c.children.length>0) return;\n' +
    '    var target=e && e.target;\n' +
    '    var resource=target && (target.src||target.href);\n' +
    '    var msg=(e.error&&(e.error.stack||e.error.message))||e.message||"";\n' +
    // Module dependency failures often arrive as a resource error with an
    // empty message (for example, a missing runtime file imported by
    // main.js). Treat a failed script resource as fatal instead of waiting
    // for the generic startup timeout, and include the URL so a bad export
    // can be fixed from the browser alone.
    '    if (resource && target.tagName && String(target.tagName).toLowerCase()==="script") {\n' +
    '      showFallback(msg || "Could not load required game script:\\n" + resource);\n' +
    '      return;\n' +
    '    }\n' +
    '    if (!msg && e && e.filename) msg="Could not load required game module:\\n"+e.filename;\n' +
    '    if (!msg) msg="A required game file failed to load before the game started.";\n' +
    '    showFallback(msg);\n' +
    '  }, true);\n' +
    '  window.addEventListener("unhandledrejection", function(e){\n' +
    '    var reason=e && e.reason;\n' +
    '    var msg=(reason && (reason.stack||reason.message))||String(reason||"An unexpected error occurred while starting the game.");\n' +
    '    if (msg.toLowerCase().indexOf("serviceworker")!==-1||msg.toLowerCase().indexOf("service worker")!==-1) return;\n' +
    '    var c=document.getElementById("game-canvas");\n' +
    '    if (c && c.children.length>0) return;\n' +
    '    showFallback(msg);\n' +
    '  });\n' +
    '  window.addEventListener("realot-boot-error", function(e){ showFallback(e.detail); });\n' +
    '  setTimeout(function(){\n' +
    '    var c=document.getElementById("game-canvas");\n' +
    '    if (c && c.children.length===0) showFallback("The game did not finish starting within 12 seconds (no fatal error was reported). This can happen if a required file — a script, scene, or asset — is missing from the upload, or a slow/blocked network request never resolved.");\n' +
    '  }, 12000);\n' +
    '})();\n' +
    '</script>\n';
  return (
    '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />\n' +
    "<title>" + escapeHtml(title) + "</title>\n" +
    pwaHead +
    '<script src="./vendor/pixi/pixi.min.js"></script>\n<script src="./vendor/hammer/hammer.min.js"></script>\n' +
    "<style>\n  html, body { width: 100%; height: 100%; min-height: 100%; margin: 0; padding: 0; background: #000; overflow: hidden; overscroll-behavior: none; }\n" +
    "  #game-canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; height: 100dvh; overflow: hidden; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }\n" +
    "  #game-canvas canvas { display: block; width: 100%; height: 100%; touch-action: none; -webkit-user-select: none; user-select: none; }\n</style>\n" +
    modulePreloadTags +
    splash.head +
    fallbackScript +
    '</head>\n<body>\n  <div id="game-canvas"></div>\n' +
    splash.body +
    '  <script type="module" src="./main.js"></script>\n' +
    swBody +
    "</body>\n</html>\n"
  );
}

function escapeHtml(s) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(s || "").replace(/[&<>"']/g, (c) => map[c]);
}

/**
 * @param {string} name
 * @param {string} slug
 * @returns {object} plain manifest object (ExportGame writes it as JSON)
 */
function buildWebManifest(name, slug) {
  return {
    name,
    short_name: name.slice(0, 30) || slug,
    // Resolve the app identity from this manifest's own directory. This
    // keeps two games on the same origin as separate installed apps even
    // when their hosting path changes (for example GitHub Pages).
    id: "./",
    start_url: "./index.html",
    scope: "./",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    orientation: "any",
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/**
 * Returns a namer that produces file names which are safe in a URL and on
 * every file system: no spaces/#/?/% (they break fetch), no Windows device
 * names, and no two names differing only by case (Windows would overwrite one
 * with the other when the game is unzipped or installed).
 */
export function createFileNamer() {
  const taken = new Set();
  return function (key, ext) {
    let base = String(key).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "file";
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = "_" + base;
    let name = base + "." + ext;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = base + "_" + i + "." + ext;
    taken.add(name.toLowerCase());
    return name;
  };
}

function buildExportInfo(opts) {
  return (
    "Realot Export\n================\n" +
    "Engine version: " + opts.engineVersion + "\n" +
    "Format: " + (opts.format === "pwa" ? "PWA (installable, offline-capable)" : "HTML5 (static site)") + "\n" +
    "Standalone package: yes\n" +
    "APK handoff: this exact ZIP can be POSTed to the Realot Android build service\n\n" +
    "This is a complete, standalone game. It does not require Realot's\n" +
    "editor to run — open index.html through a local web server (ES modules\n" +
    "require http:// or https://, not file://) or upload this whole folder\n" +
    "to any static host.\n\n" +
    "Assets: " + opts.spriteCount + " image(s), " + opts.audioCount + " audio clip(s) included.\n" +
    "Unused assets skipped: " + opts.skippedSprites + " image(s), " + opts.skippedAudio + " audio clip(s).\n" +
    "Images were re-encoded to AVIF or WebP where supported by the browser\n" +
    "that exported this build (falling back to the original format\n" +
    "otherwise). Audio was re-encoded to Opus/WebM where supported.\n"
  );
}

/**
 * Runs the full export pipeline and returns a completed JSZip instance
 * ready for generateAsync() — building the final blob/download is left
 * to the caller (ExportWindow.js) so both the HTML5 and PWA formats
 * can share every step here and only branch on the small bits that
 * actually differ (manifest.webmanifest, sw.js, index.html's two extra tags).
 *
 * @param {ReturnType<import('../../runtime/index.js').createGame>} game
 * @param {object} options
 * @param {string} options.projectName
 * @param {"html"|"pwa"} options.format
 * @param {string|null} [options.faviconDataUrl] a favicon/app-icon image
 *   the user picked in the Export popup, as a "data:image/...;base64,..."
 *   string — see ExportWindow.js's details step and TranscodeAssets.js's
 *   renderIconPng(). When omitted, the export falls back to Realot's
 *   own default icons for PWA (needs SOME icon for its manifest to be
 *   valid) and ships no favicon at all for plain HTML5 (a generic
 *   engine icon in someone's shipped game would be more confusing than
 *   no icon).
 * @param {(msg:string)=>void} [options.onProgress]
 * @param {boolean} [options.splash] show the "Made with Realot Studio" intro
 * @param {boolean} [options.offlineCache] default true; the cloud native
 *   builds pass false because their files are already local
 * @returns {Promise<{ zip: object, stats: object }>}
 */
export async function buildExport(game, options) {
  if (typeof JSZip === "undefined") {
    throw new Error("JSZip failed to load — check your network connection and reload the editor.");
  }
  const projectName = options.projectName;
  const format = options.format;
  const faviconDataUrl = options.faviconDataUrl || null;
  const onProgress = options.onProgress || function () {};
  const slug = slugify(projectName);
  const title = (projectName || "Realot Game").trim() || "Realot Game";

  game.saveActiveScene();

  // --- 1. Figure out which assets are actually used (see UsedAssets.js) ---
  onProgress("Scanning project for used assets…");
  const allScriptSources = getAllScripts().map((name) => getScriptSource(name));
  const usedKeys = findUsedAssetKeys(game, allScriptSources);
  const usedSpriteKeys = usedKeys.usedSpriteKeys;
  const usedAudioKeys = usedKeys.usedAudioKeys;

  const allSprites = [...game.getAllSpriteAssets(), ...game.getAllFrameAssets()];
  const allAudio = game.getAllAudioAssets();
  const usedSprites = allSprites.filter((r) => usedSpriteKeys.has(r.key));
  const usedAudio = allAudio.filter((r) => usedAudioKeys.has(r.key));

  const zip = new JSZip();
  const fileName = createFileNamer();

  // --- 2. Runtime + vendor files, read straight from this same origin ---
  // Fetched in parallel (not one at a time) — these are ~100+ small
  // same-origin static files with no dependency on each other, so
  // awaiting each individually before starting the next only adds
  // round-trip latency for no benefit. Promise.all here can shave a
  // noticeable chunk off export time, especially on a slower
  // connection or a host that doesn't support HTTP/2 multiplexing.
  onProgress("Packing runtime files…");
  const runtimeFolder = zip.folder("runtime");
  await Promise.all(
    RUNTIME_FILES.map(async (relPath) => {
      const bytes = await fetchLocalFile("../../runtime/" + relPath);
      runtimeFolder.file(relPath, bytes);
    })
  );
  await Promise.all(
    VENDOR_FILES.map(async (entry) => {
      const bytes = await fetchLocalFile("../../" + entry.src);
      zip.file(entry.dest, bytes);
    })
  );

  // --- 3. Transcode + write used assets as real binary files ---
  const spriteManifest = [];
  const audioManifest = [];
  let bytesBefore = 0;
  let bytesAfter = 0;
  const spritesFolder = zip.folder("assets/sprites");
  const audioFolder = zip.folder("assets/audio");

  // Animation frames are packed into a few atlas sheets (see AtlasPacker.js);
  // everything else (and any frame too big to pack) stays a normal file.
  let singleSprites = usedSprites;
  {
    const frameRecs = usedSprites.filter((r) => r.key.indexOf("animframe_") === 0);
    if (frameRecs.length) {
      onProgress("Packing animation atlases…");
      const order = orderedFrameKeys([game.getAllScenesData(), game.getAllPrefabs()]);
      const rank = new Map(order.map((k, i) => [k, i]));
      frameRecs.sort((a, b) => (rank.has(a.key) ? rank.get(a.key) : 1e9) - (rank.has(b.key) ? rank.get(b.key) : 1e9));
      try {
        const packed = await packAtlases(frameRecs.map((r) => ({ key: r.key, dataUrl: r.dataUrl })), { onProgress });
        const atlasFolder = zip.folder("assets/atlases");
        for (const at of packed.atlases) {
          atlasFolder.file(at.file.replace("assets/atlases/", ""), at.bytes);
          bytesAfter += at.bytes.length;
        }
        for (const fr of packed.frames) {
          spriteManifest.push({ key: fr.key, atlas: fr.atlas, x: fr.x, y: fr.y, w: fr.w, h: fr.h });
        }
        const packedKeys = new Set(packed.frames.map((f) => f.key));
        for (const r of frameRecs) if (packedKeys.has(r.key)) bytesBefore += Math.floor(r.dataUrl.length * 0.75);
        const leftover = new Set(packed.leftover);
        singleSprites = usedSprites.filter((r) => r.key.indexOf("animframe_") !== 0 || leftover.has(r.key));
      } catch (err) {
        console.warn("[export] Atlas packing failed, shipping frames as individual files:", err);
        singleSprites = usedSprites;
      }
    }
  }

  // Images are converted a few at a time (the browser encodes them off the
  // main thread), which is much faster than one after another for big games.
  {
    const results = new Array(singleSprites.length);
    let next = 0;
    let done = 0;
    const worker = async () => {
      while (next < singleSprites.length) {
        const i = next++;
        results[i] = await transcodeImage(singleSprites[i].dataUrl);
        done++;
        if (done % 5 === 0 || done === singleSprites.length) {
          onProgress("Converting images\u2026 (" + done + "/" + singleSprites.length + ")");
        }
      }
    };
    if (singleSprites.length) onProgress("Converting images\u2026 (0/" + singleSprites.length + ")");
    await Promise.all(Array.from({ length: Math.min(3, singleSprites.length) }, worker));
    for (let i = 0; i < singleSprites.length; i++) {
      const rec = singleSprites[i];
      const result = results[i];
      results[i] = null; // free as we go
      const filename = fileName(rec.key, result.ext);
      spritesFolder.file(filename, result.bytes);
      spriteManifest.push({ key: rec.key, file: "assets/sprites/" + filename });
      bytesBefore += result.originalBytes;
      bytesAfter += result.bytes.length;
    }
  }

  // Audio clips that need re-encoding are recorded in real time, so run a
  // few at once instead of one after another. Clips that are kept as-is
  // finish instantly.
  {
    let audioDone = 0;
    const audioResults = new Array(usedAudio.length);
    let nextAudio = 0;
    const worker = async () => {
      while (nextAudio < usedAudio.length) {
        const i = nextAudio++;
        audioResults[i] = await transcodeAudio(usedAudio[i].dataUrl);
        audioDone++;
        onProgress("Converting audio\u2026 (" + audioDone + "/" + usedAudio.length + ")");
      }
    };
    if (usedAudio.length) onProgress("Converting audio\u2026 (0/" + usedAudio.length + ")");
    await Promise.all(Array.from({ length: Math.min(4, usedAudio.length) }, worker));
    for (let i = 0; i < usedAudio.length; i++) {
      const rec = usedAudio[i];
      const result = audioResults[i];
      const filename = fileName(rec.key, result.ext);
      audioFolder.file(filename, result.bytes);
      audioManifest.push({ key: rec.key, file: "assets/audio/" + filename, stream: result.bytes.length > AUDIO_STREAM_THRESHOLD_BYTES });
      bytesBefore += result.originalBytes;
      bytesAfter += result.bytes.length;
    }
  }

  // --- 4. Scenes (camera settings live on the Camera component inside
  //     each scene's own data, so they travel automatically here —
  //     the exported main.js's followMainCamera:true + RenderSystem/
  //     CameraUtils.js do the rest, identically to the Play popup). ---
  onProgress("Writing scenes…");
  const allScenes = game.getAllScenesData();
  // The exported game must run what the script editor shows (see ScriptSync.js).
  syncScriptSourcesInScenes(allScenes);
  const activeSceneId = game.getActiveSceneId();
  const activeScene = allScenes.find((s) => s.id === activeSceneId) || allScenes[0];
  zip.file("scene.json", JSON.stringify(activeScene ? activeScene.data : {}));
  const scenesFolder = zip.folder("scenes");
  const sceneName = createFileNamer();
  sceneName("index", "json"); // reserved for the list itself
  const sceneIndex = allScenes.map((scene) => {
    const file = sceneName(scene.id, "json");
    scenesFolder.file(file, JSON.stringify({ id: scene.id, name: scene.name, data: scene.data }));
    return { id: scene.id, name: scene.name, file };
  });
  zip.file("scenes/index.json", JSON.stringify(sceneIndex));

  onProgress("Writing prefabs…");
  zip.file("prefabs.json", JSON.stringify(game.getAllPrefabs()));

  // --- 5. Favicon / app icon ---
  // Written before index.html/manifest below so both know whether a
  // real icon file exists to point at (see buildIndexHtml()'s
  // `hasFavicon` param and buildWebManifest()'s icons list).
  let hasFavicon = false;
  if (faviconDataUrl) {
    onProgress("Building icons…");
    try {
      if (format === "pwa") {
        // A manifest needs multiple declared sizes — see
        // buildWebManifest() — so render the user's one source image
        // at each required size rather than shipping one size and
        // letting the OS upscale/downscale it at install time.
        const icon192 = await renderIconPng(faviconDataUrl, 192);
        const icon512 = await renderIconPng(faviconDataUrl, 512);
        zip.file("icons/icon-192.png", icon192);
        zip.file("icons/icon-512.png", icon512);
        // No separate maskable source was collected from the user (a
        // real maskable icon needs safe-zone padding authored on
        // purpose, which a single generic upload can't provide
        // correctly) — reuse the 512 icon rather than shipping a
        // manifest entry that points at a file that doesn't exist.
        zip.file("icons/icon-512-maskable.png", icon512);
      } else {
        // 256px: also the smallest size the Windows installer accepts as an icon
        const favicon = await renderIconPng(faviconDataUrl, 256);
        zip.file("icons/favicon.png", favicon);
      }
      hasFavicon = true;
    } catch (err) {
      console.warn("[export] Could not render the provided favicon, continuing without one:", err);
    }
  }
  if (!hasFavicon && format === "pwa") {
    // No favicon provided (or it failed to render) but PWA still needs
    // SOME icon set for a valid manifest — fall back to Realot's
    // own default icons, same as before this feature existed.
    onProgress("Adding offline support…");
    try {
      for (const iconFile of ["icon-192.png", "icon-512.png", "icon-512-maskable.png"]) {
        const bytes = await fetchLocalFile("../../../icons/" + iconFile);
        zip.file("icons/" + iconFile, bytes);
      }
      hasFavicon = true;
    } catch (err) {
      console.warn("[export] Could not bundle default PWA icons:", err);
    }
  }

  // --- 6. Bootstrap files ---
  onProgress("Writing game files…");
  const sceneAssets = buildSceneAssetLists(
    allScenes,
    activeScene ? activeScene.id : null,
    game.getAllPrefabs(),
    usedSpriteKeys,
    usedAudioKeys,
    new Set(spriteManifest.map((e) => e.key)),
    new Set(audioManifest.map((e) => e.key))
  );
  zip.file("main.js", buildMainJs({ spriteManifest, audioManifest, sceneAssets, gameFps: EXPORT_MAX_FPS, navAreaNames: getNavAreaNames() }));
  zip.file(
    "index.html",
    buildIndexHtml(
      title,
      format === "pwa",
      hasFavicon,
      ["./main.js"]
        .concat(RUNTIME_FILES.filter((f) => /\.js$/.test(f)).map((f) => "./runtime/" + f))
        // the physics engine is the biggest file and is only imported later
        .concat("./vendor/@dimforge/rapier2d-compat/dist/rapier.mjs"),
      { splash: options.splash === true, offlineCache: options.offlineCache !== false }
    )
  );
  zip.file(
    "EXPORT_INFO.txt",
    buildExportInfo({
      engineVersion: ENGINE_VERSION,
      format,
      spriteCount: usedSprites.length,
      audioCount: usedAudio.length,
      skippedSprites: allSprites.length - usedSprites.length,
      skippedAudio: allAudio.length - usedAudio.length,
    })
  );

  if (format === "pwa") {
    const manifest = buildWebManifest(title, slug);
    zip.file("manifest.webmanifest", JSON.stringify(manifest, null, 2));
  }

  if (options.offlineCache !== false) {
    onProgress("Adding offline support…");
    // Precache list = every file already in the zip, built from the real
    // contents so it can never drift from what's actually shipped.
    const precacheList = [];
    zip.forEach((relPath, fileObj) => {
      // (Rapier's compat build has its wasm inlined; the .wasm file is unused)
      if (!fileObj.dir && !/\.wasm$|\.txt$/.test(relPath)) precacheList.push("./" + relPath);
    });
    zip.file("sw.js", buildServiceWorker(precacheList, "realot-game-" + slug + "-v" + Date.now().toString(36)));
  }

  return {
    zip,
    stats: {
      spriteCount: usedSprites.length,
      audioCount: usedAudio.length,
      skippedSpriteCount: allSprites.length - usedSprites.length,
      skippedAudioCount: allAudio.length - usedAudio.length,
      bytesBefore,
      bytesAfter,
    },
  };
}

/**
 * @param {string} name
 * @returns {string} filesystem-safe download filename base (no extension)
 */
export { buildServiceWorker };

export function slugifyForFilename(name) {
  return slugify(name);
}
