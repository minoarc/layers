# Minoarc Layers

The browser-only tile layer editor for Minoarc. **Live (after deployment):**
https://minoarc.com/layers/

Layers makes individual, reusable tile layers. A game chooses which layer goes
in each of its four hardware layer positions; a layer file never specifies a
hardware slot. In the editor, **Presentation** lets you select up to four
saved project layers, back to front, and preview them with a shared camera.

- Open a project created in Studio, Pixels or Voices, or create one.
- Select a project graphics bundle (.rgfx) and any of its unified pixel images.
  Image frames are tile indices; frame 0 is always empty. Tile animations
  assigned in Pixels animate their mapped tiles.
- Paint, erase, pick and flood-fill; use undo/redo, flips, square-tile rotations,
  tile priorities and relative palette banks. Pan the 320×180 preview, zoom,
  resize the map and set scroll/parallax defaults and independent horizontal/vertical repeating.
- Layers are automatically stored in the same IndexedDB database as the other
  tools. Studio lists, opens, imports and exports them; graphics changes in
  another tab are picked up through the shared BroadcastChannel.
- Export a single layer (.rlay), or raw little-endian 32-bit tile entries
  (.bin) for game code. Format details: [docs/rlay.md](docs/rlay.md).

A layer references its graphics bundle by file name and its image by
name/ordinal. Keep graphics file names unique within a project. Missing,
ambiguous or resized images need to be rebound explicitly. The presentation
is editor state (four file names in the layer's IndexedDB view), not part of
the exported layer bytes.

The presentation previews ordinary tiled layers and their cell/layer order;
it does not simulate affine transforms, text layers, sprites, special blend
modes or the console's global palette conflicts. The console repository provides a native reader in
`firmware/include/minoarc_rlay.h` and four editable maps in `demos/layers_demo/`.
Run `make test-rlay-parity` there to compare presentation and compositor pixels. Raw entries use
the documented Minoarc tile word. Display titles are limited to 64 UTF-8 bytes.

## Build and test

Node 24.22.1 or newer, no dependencies.

    npm test
    npm run build

Open dist/index.html directly, or host that single HTML file as a static
page. No server, npm serve command, backend, login, or upload is required.
The deployed tools must share the same origin (minoarc.com) to share
IndexedDB. A disk-opened page has separate browser storage.

GitHub Actions builds, tests and deploys the static page on main. Enable
GitHub Pages with GitHub Actions as the publishing source.

## Shared source

The files in lib/ are copies from minoarc/library, with the new layer kind
registered in its shared kind registry. The RGFX reader and pixel utilities
in src/rgfx.js, src/pixels.js and src/quantize.js are unchanged copies from
[Minoarc Pixels](https://github.com/minoarc/pixels/tree/ea7a27fad44446347ec8fc72afa8d7f26c085889)
(the unified RGFX v2 reader also supports legacy v1 files). Keep them in
sync with Pixels as its format evolves.

GPL-3.0-only. See LICENSE.

## AI tools (MCP and WebMCP)

The editor, local MCP and WebMCP share the same tool table and software
preview renderer. No dependencies or server are needed for the static editor.

Run the local MCP server over stdio (Node 24.22.1+):

```sh
npm run mcp -- --root /path/to/game/project
# or: node /path/to/layers/mcp/server.mjs --root /path/to/game/project
```

Example MCP client configuration (substitute absolute paths):

```json
{
  "mcpServers": {
    "minoarc-layers": {
      "command": "node",
      "args": ["/path/to/layers/mcp/server.mjs", "--root", "/path/to/game/project"]
    }
  }
}
```

The client discovers the tools using MCP. Local edits save directly to .rlay
files inside the root; existing files are never replaced by createLayer.
RGFX files are read-only, and the same portable graphics filename must be
unique under the selected root. Subfolders are supported; use paths returned
by listFiles. The root file helper refuses paths outside the root (including
escaping symbolic links). Review direct file edits with version control.

In the deployed editor, WebMCP registers automatically once a Studio project
is open, on browsers that expose a supported WebMCP interface. Tools operate
on that project's exact IndexedDB filenames, not the local filesystem, and
writes use the same Studio store and change notifications as the editor.
The active layer receives an undo step. Other files are saved directly.
The API can also be called via document.minoarc.layers.call(name, arguments).
Browser support for WebMCP varies; the editor still works without it.

| Tool | Purpose |
| --- | --- |
| listFiles | Discover available layer and graphics files |
| getLayer | Inspect settings and optionally the full raw map |
| getGraphics | Inspect image dimensions, frame counts, banks and animations |
| createLayer | Create a new independent layer |
| configureLayer | Edit name, dimensions, repeat X/Y, enabled, parallax, offsets and bank |
| linkLayers | Join independent source maps edge-to-edge into one linked layer |
| refreshLinkedLayer | Regenerate a linked layer from its source maps |
| bindImage | Bind a uniquely named RGFX image |
| paintCells | Batch paint or erase explicit cells with flip, rotation, bank and priority |
| fillArea | Fill or erase a rectangle |
| floodFill | Fill a connected region |
| transformArea | Mirror or rotate a region and its tile artwork |
| renderPng | Preview one to four layer slots, camera, zoom and animation tick |
| renderTilesPng | Inspect a range of frames in a tile sheet |

The render tools return real PNG image content in local MCP and compatible
WebMCP interfaces (the shared helper uses a PNG data URL for APIs that return
objects). The image is generated from live .rlay and .rgfx data, not a screenshot
of browser chrome. Frame 0 is always empty; tile-sheet metadata identifies the
first frame and column count. The preview shares the browser's regular tiled
rendering, not the entire console compositor (sprites, text, affine modes,
line effects and game logic are outside scope). Set showDisabled to true to
preview disabled maps as in the editor. See docs/mcp.md for example calls.


## Repeating and linked layers

Toggle Repeat X and Repeat Y independently. To build a longer backdrop, use
**Link maps…**, pick horizontal or vertical joining, and list the source maps
in order. The result uses one presentation/hardware slot, and repeating
applies to the entire joined strip. Each source remains editable; use the
linked layer's Edit links and Refresh controls to change its composition or
re-bake after an external edit. Compatible source edits in Layers and MCP
automatically refresh saved dependent layers. If a source is missing or
incompatible, the last valid baked map remains available, and the editor
reports the source problem. Refresh before exporting from Studio after
external file modifications.

All sections must use the same RGFX image and tile dimensions, and the same
height for a horizontal strip or width for a vertical strip. The output may
contain up to 64 sections and fit up to 256 × 256 cells; nested linked layers
are not supported. Parallax, scroll and repeat settings belong to the
combined map. The file includes both the links and its normal baked map,
so runtime loading requires only the combined RLAY and referenced RGFX.
