/**
 * relay/mcp-core.js — the MCP (Model Context Protocol) side of the Realot
 * bridge, with NO runtime-specific APIs so the exact same code runs in the
 * Cloudflare Worker and in the local Node relay.
 *
 * Transport: MCP "Streamable HTTP", stateless — every JSON-RPC request is a
 * POST and gets a JSON answer. Tool calls are forwarded to the user's open
 * editor tab through `callEditor(tool, args)`.
 */
import TOOLS from "./tools.json" with { type: "json" };
import PROMPTS from "./prompts.json" with { type: "json" };

export const SERVER_INFO = { name: "realot-bridge", version: "2.0.0" };
const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

/**
 * @param {any} msg one JSON-RPC message
 * @param {{ callEditor:(tool:string,args:object)=>Promise<{content?:any[],isError?:boolean,text?:string}>, isEditorConnected?:()=>Promise<boolean>|boolean }} env
 * @returns {Promise<object|null>} response, or null for notifications
 */
export async function handleMcpMessage(msg, env) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return fail(msg && msg.id !== undefined ? msg.id : null, -32600, "Invalid Request");
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  switch (method) {
    case "initialize": {
      const asked = params && params.protocolVersion;
      return ok(id, {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false }, prompts: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          "ENGINE DOCUMENTATION RULE: This is the engine's full documentation: https://realot-studio-documentation.pages.dev/ . Use that website for all the information you want about the engine. If you are unsure, use the engine API. Maximize using the engine API and components instead of writing complicated code: the engine has already solved common problems with a simple API, so use it and the user is not overwhelmed with code you provide. Use that URL and open https://realot-studio-documentation.pages.dev/llms.txt , or https://realot-studio-documentation.pages.dev/llms-full.txt for the complete documentation in one file. If you do not know the path of a page, search within the documentation using https://realot-studio-documentation.pages.dev/api/search?q=... (paths look like https://realot-studio-documentation.pages.dev/docs/api/components/transform.html). " +
          "Controls a live Realot 2D game-engine editor. New to the engine? Call get_engine_guide first. To TEST a game call check_project, then play_restart, then play_input (press keys, click, wait, assert, screenshot) and play_screenshot / play_get_state to see what happened; get_console and play_get_errors show script errors. Start with get_editor_state, then inspect entities and list_assets, list_animations, list_tilesets, list_tilemaps, list_navigation_worlds, list_physics_layers, list_scenes, list_tags, or list_prefabs as needed. " +
          "For file imports, call begin_asset_upload, send sequential base64 chunks using the returned chunk_size_bytes with append_asset_upload_chunk, then call complete_asset_upload. Use animation-zip for image ZIPs, animation-gif for GIF clips, animation-sheet for sprite sheets, tileset-sheet or tileset-tile for custom tiles, and frame-asset or tile-asset for loose images that go to the Animation Clips or Tiles folders. Animation frames are listed under Animation Clips and tile images under Tiles (list_assets kind animation / tile); reuse any sprite, frame or tile with add_animation_frames, set_tileset_slot or slice_asset_into_tileset. " +
          "FILE TOO BIG TO IMPORT? If a sprite, sprite sheet, audio file or any asset is over an import limit (20 MiB per upload, sprite-sheet grids over 512 cells, or the upload tools fail), do NOT just stop or silently skip it. Tell the user what went over the limit and ask if they want you to build a .realot project file that already contains all the assets. If they say yes: build it yourself with a zip tool (a .realot is an ordinary zip, so you can write it with any zip library and name it with the .realot extension): manifest.json {\"manifestVersion\":1,\"engineVersion\":\"1.0.0\",\"projectName\":\"<name>\",\"activeSceneId\":\"scene1\"}; scenes/index.json [{\"id\":\"scene1\",\"name\":\"Main\",\"file\":\"scene1.json\"}]; scenes/scene1.json {\"sceneName\":\"Main\",\"hierarchyFolders\":[],\"entities\":[]}; assets/sprites.json (array of {key (use sprite_<n>_<name> / audio_<n>_<name>, n=1,2,3...),name,width,height,file:\"bin/<key>.png\",mime:\"image/png\"}; audio goes in assets/audio.json with duration instead of width/height; loose animation frames in assets/frames.json); the real files go in assets/bin/. Then tell the user how to open it: (1) in the editor open the project menu, choose Load Project… and pick the .realot file; or (2) if they installed Realot as a PWA (app), download the file and just double-click it and Realot opens it with the assets loaded. WARN THEM: opening a .realot REPLACES the whole open project (scenes, scripts and assets), so they must start from a BLANK project (or save/back up their current one first), or they will lose their work. After they open it, call list_assets to confirm the assets arrived, add a Main Camera if the scene has none, and continue building with them. " +
          "KNOW THE ENGINE OFFLINE: search_docs(query), get_script_api(topic), get_recipe(name) and the realot:// resources are generated from the engine itself — check them before guessing an API, and run validate_script on every script you write. MOVE FAST AND SAFELY: take snapshot_project before big changes, group many edits in one batch call (it rolls back on error), and use find_entities / get_hierarchy / get_selection instead of listing everything. LOOK: focus_entity or set_viewport_camera, then screenshot; play_record films the running game. Every editing tool ends with a CHANGES line listing exactly what it altered — read it to confirm the edit did what you meant. " +
          "Animation and map edits are undoable where supported (undo). The user must have the editor open with the AI bridge connected; read-only mode blocks project changes.",
      });
    }
    case "ping":
      return isNotification ? null : ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS });
    case "resources/list": {
      try {
        const res = await env.callEditor("__resources_list", {});
        const parts = Array.isArray(res.content) ? res.content : [];
        const list = JSON.parse(parts.filter((p) => p.type === "text").map((p) => p.text).join("") || "[]");
        return ok(id, { resources: res.isError ? [] : list });
      } catch { return ok(id, { resources: [] }); }
    }
    case "resources/templates/list":
      return ok(id, { resourceTemplates: [] });
    case "resources/read": {
      const uri = params && params.uri;
      if (typeof uri !== "string" || !uri.startsWith("realot://")) return fail(id, -32602, "Unknown resource uri: " + uri);
      try {
        const res = await env.callEditor("__resources_read", { uri });
        const parts = Array.isArray(res.content) ? res.content : [];
        const body = parts.filter((p) => p.type === "text").map((p) => p.text).join("");
        if (res.isError) return fail(id, -32002, body || "Resource not found");
        return ok(id, { contents: [JSON.parse(body)] });
      } catch (err) { return fail(id, -32002, String((err && err.message) || err)); }
    }
    case "prompts/list":
      return ok(id, { prompts: PROMPTS.map(({ name, description, arguments: args }) => ({ name, description, arguments: args })) });
    case "prompts/get": {
      const prompt = PROMPTS.find((p) => p.name === (params && params.name));
      if (!prompt) return fail(id, -32602, "Unknown prompt: " + (params && params.name));
      const given = (params && params.arguments) || {};
      for (const a of prompt.arguments) if (a.required && !String(given[a.name] || "").trim()) return fail(id, -32602, "Missing argument: " + a.name);
      const textOut = prompt.template.replace(/\{(\w+)\}/g, (_, k) => String(given[k] ?? ""));
      return ok(id, { description: prompt.description, messages: [{ role: "user", content: { type: "text", text: textOut } }] });
    }
    case "tools/call": {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      if (!TOOLS.some((t) => t.name === name)) return fail(id, -32602, "Unknown tool: " + name);
      try {
        const res = await env.callEditor(name, args);
        const content = Array.isArray(res.content) ? res.content : [{ type: "text", text: String(res.text ?? "") }];
        return ok(id, { content, isError: !!res.isError });
      } catch (err) {
        return ok(id, {
          content: [{ type: "text", text: String((err && err.message) || err) }],
          isError: true,
        });
      }
    }
    default:
      if (method.startsWith("notifications/")) return null;
      if (isNotification) return null;
      return fail(id, -32601, "Method not found: " + method);
  }
}

/** Handles a POST body that may be one message or a batch. Returns {status, body}. */
export async function handleMcpBody(raw, env) {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return { status: 400, body: fail(null, -32700, "Parse error") }; }
  if (Array.isArray(parsed)) {
    const out = (await Promise.all(parsed.map((m) => handleMcpMessage(m, env)))).filter(Boolean);
    return out.length ? { status: 200, body: out } : { status: 202, body: null };
  }
  const res = await handleMcpMessage(parsed, env);
  return res ? { status: 200, body: res } : { status: 202, body: null };
}

export const KEY_PATTERN = /^[a-f0-9]{64}$/;
export const NOT_CONNECTED_MESSAGE =
  "The Realot editor is not connected. Open the editor, click the AI button in the toolbar and press Connect, then try again.";
