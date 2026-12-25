// Sanity check on baked trails. Run from the repo root: node tools/check.mjs
import {readFileSync} from 'fs';
globalThis.fetch=async u=>({ok:true,json:async()=>JSON.parse(readFileSync('public/'+u))});
const {loadTrail}=await import('../public/js/trail.js');
for(const id of JSON.parse(readFileSync('public/data/index.json')).trails.map(t=>t.id)){const t=await loadTrail(id);let mx=0,gm=0;for(let i=0;i<t.ele.length;i++){const s=i*t.length/(t.ele.length-1),[a,b]=t.raw(s);mx=Math.max(mx,Math.abs(t.dem(a,b)-t.elevation(s)));gm=Math.max(gm,Math.abs(t.grade(s)))}console.log(id,'dem-vs-trail max',mx.toFixed(1),'max grade',(gm*100).toFixed(0)+'%')}
