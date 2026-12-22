# Reusable tile layers (.rlay), versions 1 and 2

RLAY uses the Minoarc chunk container (magic RLAY, container version 1,
little-endian integers, padded chunks with CRCs, END terminator). Each file
contains one DVER (uint32 = 1 or 2), one NAME (UTF-8 display name, at most 64 bytes), and exactly
one LAYR chunk. No hardware layer slot or draw position is stored.

LAYR payload:

| Offset | Type | Meaning |
|---:|---|---|
| 0 | u8 | Reserved, 0 |
| 1 | u8 | bit 0 enabled; bit 1 clips both axes; DVER 2 adds bit 2 clip X, bit 3 clip Y; others zero |
| 2 | u8 | Reserved, 0 (draw position is chosen by game/presentation) |
| 3 | u8 | Base palette bank, 0–15 |
| 4, 6 | u16 | Map width and height in cells, 1–256 each in this version |
| 8, 10 | u16 | Tile width and height in pixels, 1–256 each |
| 12, 16 | i32 | Suggested horizontal/vertical camera multiplier, signed 16.16 |
| 20, 22 | i16 | Suggested horizontal/vertical scroll offsets, pixels |
| 24, 26, 28 | u16 | Byte lengths of layer label, RGFX filename, image name |
| 30 | u16 | Image ordinal in the RGFX (zero-based) |
| 32… | UTF-8 | Three strings, consecutive; no terminators |
| after strings | u32[] | Row-major map entries, width × height; no internal padding |

DVER 1 remains valid: bit 1 disables both repeat axes. DVER 2 adds
independent axis clipping; unset axes repeat, including at negative camera
coordinates. Writers may use DVER 1 when both axes have the same setting.
A repeating SDK camera normalizes large scroll values by the map pixel period
when necessary to fit the signed 16-bit TileLayer scroll fields.

## Linked sections

Optional private editor chunk `xLNK` is UTF-8 JSON containing
`{"axis":"horizontal","sources":["left.rlay","right.rlay"]}` (or vertical).
The source filenames are exact and portable, unique within a project. Join
2–64 independent maps in order, all using the same RGFX image/ordinal and
tile dimensions. Horizontal sections share the map height, vertical sections
share the width. The resulting map must fit 256 × 256 cells. Source relative
palette banks are adjusted to preserve absolute banks. The combined layer
owns parallax, offsets, enabled and repeat axes; source camera settings are
not applied. Nested links are not supported.

LAYR always contains the entire baked map; xLNK is ignored by the native
reader and driver. No extra hardware slots or runtime source files are needed.
Edit source files and regenerate the linked map before using it. Layers/MCP
refresh saved dependents on compatible source edits and offer explicit refresh
after external edits; incompatible or missing sources retain the last valid
bake and report an error.

The map uses the console tile-entry ABI: bits 0–15 tile/frame number
(0 is transparent/empty), 16 horizontal flip, 17 vertical flip, 18–19
cell priority, 20–23 relative palette bank, 24 clockwise quarter-turn,
25–31 reserved zero. Rotate before flips, and ignore rotation on
non-square tiles. Base and relative banks add modulo 16. Raw .bin export
contains only the u32 array, exactly as it can be copied to video memory.

The graphics asset's pixels and palettes are not duplicated. A map
references an existing RGFX in its project by exact portable file name
and image name/ordinal. Resolve the ordinal if it still has the expected
name; otherwise use a unique exact name. Require matching dimensions.
An unresolved or ambiguous asset must be rebound. A tile animation
uses an RGFX ANIM entry targeting a nonzero tile in the selected image.

A game can assign the layer to any of its four slots. Presentation slot
selections are saved separately in the editor's view state. The scroll
defaults may be overridden by the game, as may the base palette bank.
The editor previews regular tiled layers; a game can configure other
video mode flags separately. Minoarc provides the game-side reader in `firmware/include/minoarc_rlay.h`.
See `docs/layer-format.md` in the console repository for loading and tests.
