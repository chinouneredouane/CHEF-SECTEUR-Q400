const fs=require('fs'); const F=require('../js/rules.js');
const R=JSON.parse(fs.readFileSync(process.argv[2]));
const out=F.evaluate(R,{});
const c={}; out.alerts.forEach(a=>{c[a.rule+'/'+a.sev]=(c[a.rule+'/'+a.sev]||0)+1});
console.log(c);
out.alerts.filter(a=>a.sev==='VIOLATION').forEach(a=>console.log(a.name,a.rule,a.msg,'|',a.calc));
console.log('pairings',F.pairings(R).length, F.pairings(R).filter(p=>p.crew.length!==2).slice(0,5).map(p=>p.flt+' '+p.start+' '+p.crew.map(x=>x.name+(x.dh?'(DH)':'')).join(',')));
const s=F.swap(R,'40542','40745',4,4); console.log('swap range',s.from,s.to);
try{F.swap(R,'40542','43138',1,1)}catch(e){console.log('blocked:',e.message)}
const d=F.diff(R,s.roster); console.log('diff',d.length,d.slice(0,3));
