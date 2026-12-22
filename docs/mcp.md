# Layers agent workflow

Use the local MCP server (stdio) or the editor's WebMCP tool registration.
All tools have JSON schemas, available through the MCP tools/list method or
the browser API's tools property. Mutating calls persist their .rlay changes;
check results visually before moving on.

1. List files: listFiles({})
2. Discover the selected bundle: getGraphics({"path":"graphics/world.rgfx"})
3. Inspect its frame sheet: renderTilesPng({"path":"graphics/world.rgfx","image":0,"start":1,"count":32,"columns":8,"scale":2})
4. Create an independent map: createLayer({"path":"layers/trees.rlay","name":"Trees","width":40,"height":24})
5. Bind the selected image: bindImage({"path":"layers/trees.rlay","graphics":"graphics/world.rgfx","image":0})
6. Set parallax and wrapping: configureLayer({"path":"layers/trees.rlay","factorX":0.5,"factorY":0.5,"wrapX":true,"wrapY":false})
7. Paint a batch: paintCells({"path":"layers/trees.rlay","cells":[{"x":2,"y":5,"frame":3},{"x":3,"y":5,"frame":4,"h":true}]})
8. See the map: renderPng({"layers":["layers/trees.rlay"],"cx":28,"cy":0,"tick":60,"scale":2})
9. Composite: renderPng({"layers":["layers/far.rlay","layers/trees.rlay","layers/ground.rlay",""],"tick":60})

In the browser these paths are exact portable filenames (e.g. world.rgfx
and trees.rlay), without directories. Use listFiles to discover them; the
server does not create directories. Graphics are referenced inside RLAY by
portable basename and image name/ordinal rather than disk location.

Coordinates are zero-based cells for editing and pixels for the camera.
Use frame 0 to erase. Cell flags are horizontal/vertical flips, clockwise
quarter-turn (square tiles), two-bit priority and relative palette bank.
Individual disabled maps may be shown using showDisabled. Animation tick
is in 1/60 seconds. For composites use up to four paths back to front, with
empty strings representing vacant slots. Cell priority is processed before
slot order, as in the browser editor.

renderPng defaults to a 320×180 camera viewport and nearest-neighbor 2×
output. Render a smaller or larger viewport with width and height (1–1024).
Scale is 1–4, limited to 2048 pixels on each output side. Transparent
backgrounds are optional. Render results include any unresolved source,
frame or palette warnings. The tile sheet returns its frame range and
column count; an agent can infer individual frame numbers from the row
and column. Images are real PNG MCP image content, or data URLs in the
browser's object-returning WebMCP API variant.


## Linked backdrops

Join existing independent sections with linkLayers:

```json
{"path":"layers/skyline.rlay","name":"Skyline","axis":"horizontal","sources":["layers/skyline-a.rlay","layers/skyline-b.rlay","layers/skyline-c.rlay","layers/skyline-d.rlay"]}
```

Then configureLayer with wrapX=true and wrapY=false for horizontal-only
repetition. Render skyline.rlay as one slot. linkLayers with replace=true
updates an existing linked layer's sources/direction. Edit source sections
rather than painting or resizing the combined layer. Source edits made
through MCP automatically refresh compatible dependents. After editing
source files outside MCP, call refreshLinkedLayer with the linked path before
building the game. Rendering and inspection resolve the current source maps
and report incompatible or missing sections instead of silently using them.
