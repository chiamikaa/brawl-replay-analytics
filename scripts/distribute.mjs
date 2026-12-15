// Portable, dependency-free ZIP (stored entries) for corresponding source.
import fs from 'node:fs/promises';
import path from 'node:path';
const names=['src','tests','scripts','docs','.github','.gitattributes','LICENSE','NOTICE','README.md','package.json','pnpm-lock.yaml','pnpm-workspace.yaml','tsconfig.json','vite.config.ts','index.html','.gitignore','.npmrc','example-synthetic.brep','Start-App.cmd'];
const entries=[];
async function collect(name){const stat=await fs.stat(name);if(stat.isDirectory()){for(const child of (await fs.readdir(name)).sort())await collect(path.join(name,child));}else entries.push({name:name.replaceAll('\\','/'),bytes:await fs.readFile(name)});}
for(const name of names)await collect(name);
const crc=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return(c^0xffffffff)>>>0;};
const local=[],central=[];let offset=0;
for(const entry of entries){const name=Buffer.from(entry.name),sum=crc(entry.bytes),h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(33,12);h.writeUInt32LE(sum,14);h.writeUInt32LE(entry.bytes.length,18);h.writeUInt32LE(entry.bytes.length,22);h.writeUInt16LE(name.length,26);local.push(h,name,entry.bytes);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);c.writeUInt32LE(sum,16);c.writeUInt32LE(entry.bytes.length,20);c.writeUInt32LE(entry.bytes.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);central.push(c,name);offset+=h.length+name.length+entry.bytes.length;}
const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
await fs.mkdir('dist',{recursive:true});await fs.writeFile('dist/source.zip',Buffer.concat([...local,directory,end]));
for(const name of ['LICENSE','NOTICE'])await fs.copyFile(name,path.join('dist',name));await fs.copyFile('docs/SLIPPI-LICENSE','dist/SLIPPI-LICENSE');
console.log(`Packaged corresponding source (${entries.length} files), LICENSE and NOTICE in dist/.`);
