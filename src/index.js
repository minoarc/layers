// SPDX-License-Identifier: GPL-3.0-only
import { readChunks, writeChunks } from '../lib/chunks.mjs';
import { defaultPalette } from './quantize.js';
import { valueToArgb } from './pixels.js';
import { readRgfx, bankColours, animEntryAt } from './rgfx.js';
import { fitLayerName, makeLayerFile, readRlay, writeRlay, resizeMapLayer, tileEntry, rawLayer, resolveImage, cellAt } from './map.js';
const LAYERS = { readRgfx, bankColours, animEntryAt, valueToArgb, fitLayerName, makeLayerFile, readRlay, writeRlay, resizeMapLayer, tileEntry, rawLayer, resolveImage, cellAt };
export default LAYERS;
