// Every line here was written by Claude on 28 December 2026 for this check.
import fs from "node:fs";
const SITE="https://puriyudha.peetadevaraj.workers.dev";
const cards={
overfitting:["The model learns its practice examples by heart, noise included.","It scores nearly perfectly on what it has seen and badly on anything new."],
underfitting:["The model is too weak to catch the pattern.","It does badly even on the examples it learned from, and on new ones too."],
data_leakage:["The model was given a hint that it would never have in real use.","Its score looks wonderful because the answer had slipped into its inputs."],
precision:["Of everything the model flagged, how much really deserved it?","If it marks ten mails as spam and nine are spam, that is nine out of ten."],
recall:["Of all the sick people there really are, how many did the screening catch?","Letting one slip through lowers it, but flagging healthy people doesn't."],
accuracy:["The share of all answers that were right.","It can look great when one group is rare: say no every time and you are right 99 times in 100."],
recursion:["To solve the big problem, hand the same procedure a smaller version of it.","That goes on until the problem is so small that the answer is obvious, and then the answers travel back up."],
loop:["Do the same block of steps for every name on the list.","A condition is checked each time round, and when it turns false you stop."],
dynamic_programming:["Break a big question into small ones that keep coming back.","Write each small answer in a table, so that nobody has to work it out twice."],
stack:["What you put on top most recently is what you take off next.","It is how the undo button finds your latest change."],
queue:["Whoever has waited longest is served next.","New arrivals join at the back, and people leave from the front."],
linked_list:["Every item knows only where the next one is.","Inserting in the middle is cheap, but to reach the tenth you walk past nine others."],
};
const queue={hi:"टिकट काउंटर पर जो सबसे पहले आया, उसी का काम सबसे पहले होता है। नए लोग पीछे खड़े होते हैं।",bn:"টিকিট কাউন্টারে যে আগে আসে, তার কাজ আগে হয়। নতুন লোকেরা পেছনে দাঁড়ায়।",ta:"டிக்கெட் கவுண்டரில் யார் முதலில் வந்தாரோ அவருக்கு முதலில் சேவை. புதியவர்கள் பின்னால் நிற்பார்கள்.",te:"టికెట్ కౌంటర్ దగ్గర ముందు వచ్చినవారికే ముందు సేవ. కొత్తవారు వెనుక నిలబడతారు.",mr:"तिकीट काउंटरवर जो आधी आला त्याचे काम आधी होते. नवीन लोक मागे उभे राहतात.",gu:"ટિકિટ કાઉન્ટર પર જે પહેલા આવ્યો તેનું કામ પહેલા થાય છે. નવા લોકો પાછળ ઊભા રહે છે.",kn:"ಟಿಕೆಟ್ ಕೌಂಟರ್‌ನಲ್ಲಿ ಮೊದಲು ಬಂದವರಿಗೆ ಮೊದಲು ಸೇವೆ. ಹೊಸಬರು ಹಿಂದೆ ನಿಲ್ಲುತ್ತಾರೆ.",ml:"ടിക്കറ്റ് കൗണ്ടറിൽ ആദ്യം വന്നയാൾക്ക് ആദ്യം സേവനം. പുതിയവർ പിന്നിൽ നിൽക്കും.",pa:"ਟਿਕਟ ਕਾਊਂਟਰ 'ਤੇ ਜੋ ਪਹਿਲਾਂ ਆਇਆ, ਉਸਦਾ ਕੰਮ ਪਹਿਲਾਂ ਹੁੰਦਾ ਹੈ। ਨਵੇਂ ਲੋਕ ਪਿੱਛੇ ਖੜ੍ਹਦੇ ਹਨ।",or:"ଟିକେଟ କାଉଣ୍ଟରରେ ଯିଏ ଆଗ ଆସିଲା, ତାଙ୍କ କାମ ଆଗ ହୁଏ। ନୂଆ ଲୋକ ପଛରେ ଠିଆ ହୁଅନ୍ତି।"};
const jobs=[];
for(const [card,[a,b]] of Object.entries(cards))jobs.push({card,lines:[a]},{card,lines:[a,b]});
for(const [lang,l] of Object.entries(queue))jobs.push({card:"queue",lang,lines:[l]});
const out=[]; let last=0;
for(const job of jobs){
 await new Promise(r=>setTimeout(r,Math.max(0,last+3_250-Date.now()))); last=Date.now();
 const t=performance.now(); let status,reply;
 try{const r=await fetch(SITE+"/api/believe",{method:"POST",headers:{origin:SITE,"content-type":"application/json"},body:JSON.stringify({lines:job.lines}),signal:AbortSignal.timeout(20000)});status=r.status;reply=await r.json()}catch(e){status=e.name}
 const ms=Math.round(performance.now()-t); const p=reply?.probabilities; const top=p?Object.entries(p).sort((x,y)=>y[1]-x[1]).slice(0,2):[];
 out.push({...job,at:new Date().toISOString(),status,ms,error:reply?.error,probabilities:p});
 console.log(status,String(ms).padStart(5),"ms",(job.lang??"en").padEnd(3),job.lines.length,job.card.padEnd(20),top[0]?.[0]===job.card?(top[0][1]>=0.8?"NAMES IT ":"leans    "):"other    ",top.map(([k,v])=>`${k} ${(v*100).toFixed(1)}`).join(", "),reply?.error??"");
 fs.writeFileSync(process.argv[2],JSON.stringify(out,null,1));
}
