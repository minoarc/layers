// SPDX-License-Identifier: GPL-3.0-only
import { readChunks, writeChunks } from '../lib/chunks.mjs';
import { defaultPalette } from './quantize.js';
import { valueToArgb } from './pixels.js';
import { readRgfx, bankColours, animEntryAt } from './rgfx.js';
import { makeLayerFile, readRlay, writeRlay, resizeMapLayer, tileEntry, rawLayer, resolveImage, cellAt } from './map.js';
import { layerOffsets, layerBounds, tilePixels, presentLayers } from './presentation.js';
const LAYERS = { layerOffsets, layerBounds, tilePixels, presentLayers, readRgfx, bankColours, animEntryAt, valueToArgb, makeLayerFile, readRlay, writeRlay, resizeMapLayer, tileEntry, rawLayer, resolveImage, cellAt };
export default LAYERS;
