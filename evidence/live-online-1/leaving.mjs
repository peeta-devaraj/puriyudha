// 14 visitors leave while she is thinking. Then one asks until refused. An address gets 20
// questions a minute, so 20 minus the answered ones is how many of the 14 were counted.
import fs from "node:fs";
const SITE="https://puriyudha.peetadevaraj.workers.dev";
const ask=async(line,leaveAfter)=>{const at=new Date().toISOString(),t=performance.now(),c=new AbortController(),timer=leaveAfter===undefined?null:setTimeout(()=>c.abort(),leaveAfter);
 try{const r=await fetch(SITE+"/api/believe",{method:"POST",headers:{origin:SITE,"content-type":"application/json"},body:JSON.stringify({lines:[line]}),signal:c.signal});const j=await r.json();return {at,status:r.status,ms:Math.round(performance.now()-t),error:j.error,queue:j.probabilities?.queue}}
 catch(e){return {at,status:e.name==="AbortError"?"left":e.name,ms:Math.round(performance.now()-t)}}finally{clearTimeout(timer)}};
const open=async()=>(await (await fetch(SITE+"/api/open")).json()).open; const wait=(ms)=>new Promise(r=>setTimeout(r,ms)); const line="Whoever has waited longest is served next.";
const out={before:await open(),leaving:[],after:[]};
for(const ms of [90,110,130,150,170,190,210,95,115,135,155,175,195,215]){out.leaving.push({leavesAfter:ms,...await ask(line,ms)});await wait(350)}
out.openRightAfter=await open();
while(out.after.length<21){const a=await ask(line);out.after.push(a);if(a.status!==200)break}
const answered=out.after.filter(a=>a.status===200).length; const inTime=out.leaving.filter(a=>a.status===200).length;
out.open=await open(); out.summary={left:out.leaving.filter(a=>a.status==="left").length,answeredBeforeLeaving:inTime,answeredAfterwards:answered,countedOfThe14:20-answered,last:out.after.at(-1)};
console.log(out.before,out.leaving.map(a=>`${a.leavesAfter}:${a.status}`).join(" "),out.openRightAfter,JSON.stringify(out.summary),out.open);
fs.writeFileSync(process.argv[2],JSON.stringify(out,null,1));
