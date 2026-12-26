# Realot — Client Distribution

This is the static Realot editor, runtime, player, and game exporter. It
does not include an Android SDK, Gradle, or an APK build server. Android APKs
are built by the external API server configured in the editor.

## Run the editor

Upload this folder to any static host that serves ES modules, JSON, WASM, and
the included vendor files. The included `_redirects` and `_headers` files configure Cloudflare Pages
(friendly `/editor` and `/play` routes, cache headers). For a local preview, use any static HTTP server, for
example:

```bash
python3 -m http.server 5000
```

Open `http://localhost:5000/` and choose **Open Editor**.

## Android APK export

The editor builds an HTML5 or PWA game ZIP in the browser, then sends that ZIP
to the Android build API. The service URL and API key are set in
`project/editor/state/ApkBuildConfig.js` (`APK_SERVICE_URL`, `APK_API_KEY`);
edit that file to rotate the key. If no key is set, the editor falls back to
requesting a temporary bearer key automatically. These keys expire after 48 hours. Key issuance is public
self-service, not user authentication; anyone who can reach the service can
request a temporary key.

```text
POST /api/v1/build?name=<url-encoded-game-title>
```

with the ZIP as the request body and the headers documented in
`project/editor/export/ANDROID_EXPORT_CONTRACT.md`.


## Documentation and safety

- Engine documentation: https://realot-studio-documentation.pages.dev/ (linked from the hub's Learn tab).
  

## Folder map

- `project/runtime/` — the game engine shipped with games
- `project/editor/` — the development editor and HTML5/PWA exporter
- `project/player/` — the standalone player
- `project/vendor/` — required local Pixi, Hammer, Rapier, Monaco, JSZip, and
  other vendor files
- `css/`, `icons/`, and `js/` — the engine hub client
- `sw.js` and `offline-manifest.json` — offline PWA support


## AI bridge (let any MCP-capable AI edit your project)
Press **AI** in the editor toolbar and follow the four steps (no terminal needed).
Details and safety notes: `relay/README.md`.



## License

The source is available to read, download and run locally, but it is not open source. You may not publish, host, sell or redistribute the engine, use it as the base for another engine, or claim it as yours. Games you make with it are yours. Third-party licenses must be kept (see [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)). Full terms: [LICENSE](LICENSE).

## Native exports (Android APK + Linux AppImage + Windows .exe)

Windows export uses the same build service and key as APK and Linux; the build repo does the Windows part.

Built in the cloud: editor → Cloudflare Worker → GitHub Actions → back to the editor.
Set `APK_SERVICE_URL` in `project/editor/state/ApkBuildConfig.js` to your Worker URL.
Setup guides are in the `cloudflare-worker` and `github-build-repo` packages.
