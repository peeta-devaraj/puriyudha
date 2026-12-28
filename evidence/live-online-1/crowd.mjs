// Lines by Claude. At most 24 answered questions: 20 a minute is the limit of one address.
import fs from "node:fs";
const SITE="https://puriyudha.peetadevaraj.workers.dev", out={};
const ask=async(line,leaveAfter)=>{const t=performance.now();const c=new AbortController();const timer=leaveAfter===undefined?null:setTimeout(()=>c.abort(),leaveAfter);
 try{const r=await fetch(SITE+"/api/believe",{method:"POST",headers:{origin:SITE,"content-type":"application/json"},body:JSON.stringify({lines:[line]}),signal:c.signal});const j=await r.json();
  const p=j.probabilities;const sum=p?Object.values(p).reduce((a,b)=>a+b,0):null;const top=p?Object.entries(p).sort((a,b)=>b[1]-a[1])[0]:null;
  return {status:r.status,ms:Math.round(performance.now()-t),error:j.error,top:top?.[0],sure:top?+(top[1]*100).toFixed(1):undefined,sum:sum===null?undefined:+sum.toFixed(3)}}
 catch(e){return {status:e.name==="AbortError"?"left":e.name,ms:Math.round(performance.now()-t)}}finally{clearTimeout(timer)}};
const open=async()=>(await (await fetch(SITE+"/api/open")).json()).open;
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
out.crowd=await Promise.all(["What you put on top last comes off first.","Whoever has waited longest is served next.","Every item knows only where the next one is.","The share of all answers that were right.","The model learned its practice examples by heart.","Do the same steps for every name on the list."].map(l=>ask(l)));
console.log("crowd of 6 at once");console.table(out.crowd); console.log("open:",await open());
out.leaving=[];for(const ms of [20,60,100,140,180,240,320])out.leaving.push(await ask("Whoever has waited longest is served next.",ms));
console.log("7 visitors who leave");console.table(out.leaving); await wait(1500);
out.openAfter=await open(); out.next=await ask("What you put on top last comes off first."); console.log("open:",out.openAfter,"next question:",out.next);
out.flood=[];for(let i=0;i<12;i++)out.flood.push(await ask("The share of all answers that were right."));
console.log("one visitor who doesn't stop");console.table(out.flood); console.log("open:",out.openEnd=await open(), new Date().toISOString());
fs.writeFileSync(process.argv[2],JSON.stringify(out,null,1));
