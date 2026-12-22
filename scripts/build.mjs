// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, fillPage, moduleScript } from '../lib/build-tools.mjs';
import { MINOARC_FAVICON, MINOARC_LOGO_SVG } from '../lib/brand.mjs';
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const html=fillPage(root,'page/index.html',[
  ['<!--MINOARC_FAVICON-->',MINOARC_FAVICON,'html'],['<!--MINOARC_LOGO-->',MINOARC_LOGO_SVG,'html'],
  ['/*THEME*/',read('lib/minoarc-theme.css')],['/*STORE*/',read('lib/minoarc-store.js')],
  ['/*PICKER*/',read('lib/minoarc-picker.js')],['/*FILES*/',read('lib/minoarc-files.js')],
  ['/*TEXT*/',moduleScript(root,'lib/text.mjs','MinoarcText')],['/*KINDS*/',moduleScript(root,'lib/kinds.mjs','MinoarcKinds')],
  ['/*LAYERS*/',bundle(root,'LAYERS')],['/*APP*/',read('page/app.js')]
]);
const out=process.argv[2]||path.join(root,'dist'); fs.mkdirSync(out,{recursive:true}); fs.writeFileSync(path.join(out,'index.html'),html);
