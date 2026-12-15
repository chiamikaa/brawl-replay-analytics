import fs from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { transform } from 'esbuild';
const printer=ts.createPrinter({newLine:ts.NewLineKind.LineFeed});
async function walk(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const name=path.join(dir,entry.name);if(entry.isDirectory())await walk(name);else if(name.endsWith('.ts')){const source=await fs.readFile(name,'utf8');await fs.writeFile(name,printer.printFile(ts.createSourceFile(name,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS)));}}}
for(const dir of ['src','tests','scripts'])await walk(dir);
const css=await fs.readFile('src/style.css','utf8');await fs.writeFile('src/style.css',(await transform(css,{loader:'css',minify:false})).code);
