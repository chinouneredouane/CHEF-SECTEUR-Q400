import fs from 'fs';
import pdfjsPkg from 'pdfjs-dist/legacy/build/pdf.js';
const pdfjs = pdfjsPkg.default || pdfjsPkg;
const f=process.argv[2], name=process.argv[3];
const doc=await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(f))}).promise;
let pg, tc0; for (let i=1;i<=doc.numPages;i++){ const P=await doc.getPage(i); const T=await P.getTextContent(); if (T.items.some(x=>x.str.includes(name))) { pg=P; break; } }
if(!pg) pg=await doc.getPage(1); const tc=await pg.getTextContent(); const vp=pg.getViewport({scale:1});
const W=tc.items.filter(i=>i.str.trim()).map(i=>({t:i.str,x:+i.transform[4].toFixed(1),y:+(vp.height-i.transform[5]).toFixed(1),w:+i.width.toFixed(1)}));
const n=W.find(w=>w.t.includes(name)); console.log('name',n);
const rows=W.filter(w=>w.y>n.y-15&&w.y<n.y+Number(process.argv[4]||120)).sort((a,b)=>a.y-b.y||a.x-b.x);
let y=null,line=[];for(const w of rows){if(y===null||Math.abs(w.y-y)>1.5){if(line.length)console.log(y.toFixed(1),line.join(' | '));line=[];y=w.y}line.push(`${w.t}@${w.x}`)}console.log(y,line.join(' | '));
