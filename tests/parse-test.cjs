// node tests/parse-test.cjs <roster.pdf>  — needs `npm i pdfjs-dist@3.11.174`
const fs=require('fs'), path=require('path');
const pdfjs=require(require.resolve('pdfjs-dist/legacy/build/pdf.js',{paths:[process.cwd()]}));
const P=require('../js/parser.js');
(async()=>{
  const r=await P.parseBuffer(fs.readFileSync(process.argv[2]),pdfjs,path.basename(process.argv[2]));
  let bad=0;
  for(const c of r.crews){
    const b=c.acts.reduce((s,a)=>s+a.block,0), aims=c.aimsBlock.split(':').map(Number);
    const ok=b===aims[0]*60+aims[1]; if(!ok) bad++;
    console.log((ok?'OK ':'XX ')+c.name.padEnd(26),c.rank,c.id,'acts',c.acts.length,'block',Math.floor(b/60)+':'+String(b%60).padStart(2,'0'),'aims',c.aimsBlock);
  }
  console.log(r.period, 'crews', r.crews.length, 'mismatch', bad);
  if(process.argv[3]) fs.writeFileSync(process.argv[3],JSON.stringify(r));
  process.exit(bad?1:0);
})();
