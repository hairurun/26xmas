import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
await build({entryPoints:['firebase-client.mjs'],bundle:true,minify:true,outfile:'dist/firebase.js'});
const html=await readFile('26クリスマス会合.html','utf8');
await writeFile('dist/index.html',html.replace('<script>','<script src="/firebase.js"></script>\n<script>'));
