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
  resize the map and set scroll/parallax defaults and wrapping.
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
the documented Minoarc tile word.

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
