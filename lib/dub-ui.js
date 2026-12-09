'use strict';
/*
  1.12.2026, Itzik: the dubbing screen 🎙️ דיבוב. The data is in lib/dub.js, the routes in lib/upload-server.js (handleDub).
  The page is shown only where instance.json has dub: true (Itzik's own monitor). The recording uses the monitor's
  own type picker (recPickType in build.js) and its upload address and code (UPURL, sendCode), and keeps the iPhone
  rules of the voice recorder: nothing asks the recorder for data during a take, and a take ends only on its real
  stop event, with the type read from the recorder itself.
*/

const CSS = String.raw`
.dubSheet{position:fixed;inset:0;z-index:9000;background:#f7f6f3;color:#1c1c1e;overflow-y:auto;-webkit-overflow-scrolling:touch;font-family:Heebo,system-ui,sans-serif;direction:rtl}
.dubSheet[hidden]{display:none}
.dubHead{position:sticky;top:0;display:flex;align-items:center;gap:10px;padding:14px 16px;padding-top:calc(env(safe-area-inset-top,0px) + 14px);background:#fff;border-bottom:1px solid #e5e5ea;z-index:1}
.dubHead b{flex:1;font-size:20px}
.dubBtn{border:0;background:#eceae6;color:#1c1c1e;border-radius:10px;min-height:44px;padding:0 14px;font-size:16px;font-family:inherit}
.dubX{flex:none;width:44px;height:44px;border:0;border-radius:50%;background:#1c1c1e;color:#fff;font-size:22px;line-height:44px;padding:0;cursor:pointer;font-family:inherit}
.dubBody{padding:16px;max-width:720px;margin:0 auto}
.dubSub{margin:0 0 12px;color:#636366;font-size:16px;line-height:1.5}
.dubMsg{color:#636366;font-size:16px}
.dubLine.dubNext{outline:2px solid #a78bfa;box-shadow:0 0 0 6px rgba(167,139,250,.18)}
.dubGrp{margin:18px 0 10px;font-size:18px;font-weight:700}
.dubCard{display:block;width:100%;text-align:right;border:0;background:#fff;border-radius:14px;padding:16px;margin:0 0 10px;box-shadow:0 1px 2px rgba(0,0,0,.06);font-family:inherit;color:inherit}
.dubCard b{display:block;font-size:19px;margin-bottom:4px}
.dubCard small{color:#636366;font-size:15px}
.dubCard .dubDone{color:#1e8e4a;font-weight:700}
.dubTop{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:12px}
.dubTop b{font-size:20px}
.dubCount{color:#636366;font-size:16px}
.dubAllDone{background:#e6f6ea;color:#1e6b3a;border-radius:12px;padding:12px 14px;margin:0 0 12px;font-size:17px;font-weight:700}
.dubLine{background:#fff;border-radius:14px;padding:14px;margin:0 0 10px;box-shadow:0 1px 2px rgba(0,0,0,.06);display:flex;gap:12px;align-items:flex-start}
.dubLine.ok{box-shadow:inset 4px 0 0 #1e8e4a,0 1px 2px rgba(0,0,0,.06)}
.dubNum{flex:0 0 auto;color:#8e8e93;font-size:15px;min-width:22px;padding-top:3px}
.dubTxt{flex:1;font-size:21px;line-height:1.6;word-break:break-word}
.dubAct{flex:0 0 auto;display:flex;flex-direction:column;gap:8px;align-items:stretch}
.dubMic{border:0;border-radius:12px;min-height:46px;min-width:112px;padding:0 12px;background:#2a1240;color:#fff;font-size:16px;font-family:inherit}
.dubMic.on{background:#e2574c;animation:dubPulse 1.1s ease-in-out infinite}
.dubPlay{border:0;border-radius:12px;min-height:40px;background:#eceae6;color:#1c1c1e;font-size:15px;font-family:inherit}
.dubRef{border:0;border-radius:12px;min-height:46px;background:#a78bfa;color:#1c1c1e;font-size:16px;font-family:inherit}
.dubHint{display:block;margin-top:6px;font-size:15px;line-height:1.5;color:#8e8e93}
.dubBar{display:block;height:8px;border-radius:4px;background:rgba(142,142,147,.3);margin-top:10px;overflow:hidden}
.dubBar i{display:block;height:100%;width:0;background:#1e8e4a}
.dubLine.recOn .dubBar i{width:100%;transition:width linear}
.dubAll{width:100%;margin:0 0 12px}
.dubOk{color:#1e8e4a;font-size:15px;text-align:center}
.dubSay{position:sticky;bottom:0;margin:14px -16px 0;padding:12px 16px;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 12px);background:#fff;border-top:1px solid #e5e5ea;font-size:16px;color:#1c1c1e;min-height:24px}
@keyframes dubPulse{0%,100%{opacity:1}50%{opacity:.7}}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .dubSheet{background:#1c1c1e;color:#f2f2f7}:root:not([data-theme="light"]) .dubHead,:root:not([data-theme="light"]) .dubCard,:root:not([data-theme="light"]) .dubLine,:root:not([data-theme="light"]) .dubSay{background:#2c2c2e;color:#f2f2f7;border-color:#3a3a3c}:root:not([data-theme="light"]) .dubBtn,:root:not([data-theme="light"]) .dubPlay{background:#3a3a3c;color:#f2f2f7}:root:not([data-theme="light"]) .dubX{background:#f2f2f7;color:#1c1c1e}}
`;

const JS = String.raw`
(function(){
var SH=document.getElementById('dubSheet');
/* 2.12.2026, Itzik: "אין חזרה למוניטור, אין כפתור חזרה". The phone's back gesture now walks this sheet
   too (data-xsheet, read by dlgClose in build.js): from a video back to the list, from the list back to the
   monitor. During a take it only asks to stop first, a back swipe never throws a take away. */
SH.xBack=function(){
 if(rec){say('עצור קודם את המשפט שמוקלט עכשיו.');return;}
 if(cur){showList();return;}
 close();
};
if(!SH)return;
var cur=null,rec=null,recN=0,recBusy=false,recStream=null,recChunks=[],audioCache={},A=null;
var WHY={'bad-code':'הקוד לא מתאים לשרת. סגור את המוניטור ופתח שוב.','no-such-video':'הסרטון לא נמצא.','no-such-line':'המשפט לא נמצא בסרטון.','bad-type':'הפורמט של ההקלטה הזו לא נתמך בדפדפן הזה.','too-big':'ההקלטה ארוכה מדי.','empty':'ההקלטה ריקה, תנסה שוב.','no-take':'אין עדיין הקלטה למשפט הזה.','not-found':'אין חיבור לדיבוב במוניטור הזה.'};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function base(){
 var u=(typeof UPURL!=='undefined'&&UPURL)?String(UPURL):'';
 if(!u)return '';
 if(u.slice(-8)==='/uploads')u=u.slice(0,-8);
 if(u.slice(-1)==='/')u=u.slice(0,-1);
 return u+'/dub';
}
function code(){try{return (typeof sendCode==='function'&&sendCode())||(typeof secret==='function'&&secret('upKey'))||'';}catch(e){return '';}}
function hdr(extra){var h={'X-Monitor-Code':code()};if(extra)for(var k in extra)h[k]=extra[k];return h;}
function say(t){var s=document.getElementById('dubSay');if(s)s.textContent=t;}
function why(e){return WHY[e&&e.message]||'לא הצלחתי להתחבר לשרת. תנסה שוב בעוד רגע.';}
function enc(s){return encodeURIComponent(String(s));}
function getJson(url){
 return fetch(url,{headers:hdr(),cache:'no-store'}).then(function(r){
  return r.json().catch(function(){return {};}).then(function(j){
   if(!r.ok){var er=new Error(j.error||('http'+r.status));throw er;}
   return j;
  });
 });
}
function head(title,back){
 return '<div class="dubHead">'+(back?'<button type="button" class="dubBtn" data-act="back">→ חזרה</button>':'')+'<b>'+esc(title)+'</b><button type="button" class="dubX" data-act="close" aria-label="סגירה וחזרה למוניטור">✕</button></div>';
}
function open(){
 SH.hidden=false;document.body.style.overflow='hidden';
 if(!base()){SH.innerHTML=head('🎙️ דיבוב',false)+'<div class="dubBody"><p class="dubMsg">הדיבוב לא מחובר לשרת במוניטור הזה.</p></div>';return;}
 showList();
}
function close(){
 if(rec)stopRec();
 SH.hidden=true;document.body.style.overflow='';
}
function showList(){
 cur=null;
 SH.innerHTML=head('🎙️ דיבוב',false)+'<div class="dubBody"><p class="dubSub">בוחרים סרטון, ומקליטים משפט אחר משפט. כל הקלטה נשמרת מיד.</p><div id="dubList"><p class="dubMsg">טוען…</p></div><div class="dubSay" id="dubSay"></div></div>';
 getJson(base()).then(function(j){
  var list=j.videos||[],box=document.getElementById('dubList');if(!box)return;
  if(!list.length){box.innerHTML='<p class="dubMsg">אין עדיין סרטונים. כשיגיע תסריט, הוא יופיע כאן.</p>';return;}
  var card=function(v){
   var sub=v.done?'<span class="dubDone">✓ הכל הוקלט</span>':(v.fix&&v.missing?'להקליט מחדש: '+(v.missing.length>1?'שורות ':'שורה ')+v.missing.map(esc).join(' ו '):esc(v.recorded)+' מתוך '+esc(v.total)+' הוקלטו');
   return '<button type="button" class="dubCard" data-id="'+esc(v.id)+'"><b>'+esc(v.title)+'</b><small>'+sub+'</small></button>';
  };
  // 2.12.2026, Itzik: two groups, posts that need a lead funnel first, then the rest.
  // 2.12.2026, Itzik: "סרטונים שאנחנו הקלטנו תעביר לרשימה למטה". A video recorded to the end leaves its group
  // and goes to the last group, so the top of the list is only what still waits for him.
  var todo=list.filter(function(v){return !v.done;}),done=list.filter(function(v){return v.done;});
  // 9.12.2026, Itzik: "תסדר המוניטור לפי הסדר ואני אקליט". Lines to fix come first, in the set order.
  var fix=todo.filter(function(v){return v.fix;}).sort(function(a,b){var x=a.pri<0?99:a.pri,y=b.pri<0?99:b.pri;return x-y;});todo=todo.filter(function(v){return !v.fix;});
  // 9.12.2026, Itzik: "אני צריך גם את האסימון וגם את הכבאית". Videos reset to record again stand first (meta section 'now').
  var now=todo.filter(function(v){return v.section==='now';});todo=todo.filter(function(v){return v.section!=='now';});
  var law=todo.filter(function(v){return v.section==='law';});todo=todo.filter(function(v){return v.section!=='law';});
  var refs=todo.filter(function(v){return v.ref;});todo=todo.filter(function(v){return !v.ref;});
  var fun=todo.filter(function(v){return v.funnel;}),rest=todo.filter(function(v){return !v.funnel;});
  var grp=function(t,a){return a.length?'<h3 class="dubGrp">'+t+' ('+a.length+')</h3>'+a.map(card).join(''):'';};
  box.innerHTML=grp('🔁 לתקן קודם, לפי הסדר',fix)+grp('🔁 להקליט מחדש',now)+grp('⚖️ עובד על החוק',law)+grp('🎬 סיפורים באנימציה',refs)+grp('📩 מבקשים משפך לידים',fun)+grp('💬 פוסטים אחרים',rest)+grp('✓ הוקלטו',done);
 },function(e){say(why(e));});
}
function showVideo(id){
 SH.innerHTML=head('',true)+'<div class="dubBody"><p class="dubMsg">טוען…</p><div class="dubSay" id="dubSay"></div></div>';
 getJson(base()+'/'+enc(id)).then(function(v){renderVideo(v);},function(e){say(why(e));});
}
// 7.12.2026, Itzik: a strip of the reference, the seconds, the mood and what will be on screen, next to each line.
function hint(l){
 if(!l.ref)return '';
 return '<span class="dubHint">⏱ '+esc(l.ref.range||(l.ref.sec+' שניות'))+' · '+esc(l.ref.vibe)+'</span><span class="dubHint">🎬 '+esc(l.ref.shot)+'</span><span class="dubBar"><i style="transition-duration:'+esc(l.ref.sec)+'s"></i></span>';
}
function renderVideo(v){
 cur=v;
 var hasRef=v.lines.some(function(l){return l.ref&&l.ref.audio;});var hasHint=v.lines.some(function(l){return l.ref;});
 var rows=v.lines.map(function(l){
  var ok=l.recorded;
  return '<div class="dubLine'+(ok?' ok':'')+'" data-n="'+l.n+'"><div class="dubNum">'+l.n+'</div><div class="dubTxt">'+esc(l.text)+hint(l)+'</div>'
   +'<div class="dubAct">'+(l.ref&&l.ref.audio?'<button type="button" class="dubRef" data-act="ref" data-n="'+l.n+'">▶︎ מקור</button>':'')+'<button type="button" class="dubMic" data-act="rec" data-n="'+l.n+'">🎙️ '+(ok?'הקלט שוב':'הקלט')+'</button>'
   +(ok?'<button type="button" class="dubPlay" data-act="play" data-n="'+l.n+'">▶︎ האזן</button><span class="dubOk">✓</span>':'')+'</div></div>';
 }).join('');
 var top='<div class="dubTop"><b>'+esc(v.title)+'</b><span class="dubCount" id="dubCount">'+esc(v.recorded)+' מתוך '+esc(v.total)+' הוקלטו</span></div>';
 var all=v.done?'<div class="dubAllDone">הכל הוקלט</div>':'';
 SH.innerHTML=head(v.title,true)+'<div class="dubBody">'+top+all+''+(hasRef?'<p class="dubSub">לוחצים מקור, שומעים את הקצב והווייב, ואז מקליטים את המשפט בעברית. הפס הירוק מתמלא באורך של המקור.</p><button type="button" class="dubRef dubAll" data-act="ref" data-n="0">▶︎ לשמוע קודם את כל המקור</button>':(hasHint?'<p class="dubSub">קטעים ארוכים, בנשימה אחת. ליד כל קטע כתוב טווח הזמן, והפס הירוק מתמלא בקצב הזה.</p>':''))+'<div id="dubRows">'+rows+'</div><div class="dubSay" id="dubSay">'+(v.done?'הכל הוקלט.':'')+'</div></div>';
 v.lines.forEach(function(l){if(l.recorded)prefetch(l.n);if(l.ref&&l.ref.audio)prefetch('ref'+l.n);});
 if(hasRef)prefetch('ref0');
}
function prefetch(n){
 var key=cur.id+'/'+n;
 if(audioCache[key]||!cur)return;
 fetch(base()+'/'+enc(cur.id)+'/'+n,{headers:hdr(),cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('http');return r.blob();})
  .then(function(b){audioCache[key]=URL.createObjectURL(b);}).catch(function(){});
}
function paintRec(){
 var rw=SH.querySelectorAll('.dubLine');
 for(var k=0;k<rw.length;k++)rw[k].classList.toggle('recOn',!!rec&&rec.state==='recording'&&recN===Number(rw[k].getAttribute('data-n')));
 var btns=SH.querySelectorAll('[data-act="rec"]');
 for(var i=0;i<btns.length;i++){
  var b=btns[i],n=Number(b.getAttribute('data-n')),on=!!rec&&recN===n;
  b.classList.toggle('on',on);
  b.textContent=on?'⏹ עצור':'🎙️ '+(cur&&cur.lines[n-1]&&cur.lines[n-1].recorded?'הקלט שוב':'הקלט');
 }
}
function toggleRec(n){
 if(recBusy)return;
 if(rec&&recN===n){stopRec();return;}
 if(rec){say('עצור קודם את המשפט שמוקלט עכשיו.');return;}
 startRec(n);
}
/*
  2.12.2026, Itzik: "המיקרופון לא נפתח" on his iPhone, every time. The tap sound (sfx in build.js) leaves the
  phone's audio session on 'ambient' and Safari then refuses the mic (InvalidStateError), the same trap the main
  recorder fixed on 27.9. So: let go of the tap sound, ask for play-and-record, and one retry after 'auto' landed.
*/
function micMode(m){try{if(typeof audioMode==='function')audioMode(m);else if(navigator.audioSession)navigator.audioSession.type=m;}catch(e){}}
function dropSfx(){try{if(typeof sfx!=='undefined'&&sfx){var c=sfx;sfx=null;c.close();}}catch(e){}}
function startRec(n,retried){
 if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder){say('הדפדפן הזה לא תומך בהקלטה.');return;}
 recBusy=true;recN=n;say(retried?'רגע, פותח שוב את המיקרופון…':'פותח את המיקרופון. אם הדפדפן שואל, תאשר.');paintRec();
 try{if(A)A.pause();}catch(e){}
 dropSfx();micMode('play-and-record');
 navigator.mediaDevices.getUserMedia({audio:retried?true:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}).then(function(st){
  recBusy=false;
  var track=st.getAudioTracks()[0];
  if(!track||track.readyState!=='live'){try{st.getTracks().forEach(function(t){t.stop();});}catch(e){}recN=0;say('המיקרופון לא זמין עכשיו. תנסה שוב.');paintRec();return;}
  recStream=st;recChunks=[];
  var mt=(typeof recPickType==='function')?recPickType():'';
  var me;
  try{me=mt?new MediaRecorder(st,{mimeType:mt,audioBitsPerSecond:192000}):new MediaRecorder(st);}catch(e){me=new MediaRecorder(st);}
  me.ondataavailable=function(ev){if(ev.data&&ev.data.size)recChunks.push(ev.data);};
  me.onstop=function(){finishRec(me,n,mt);};
  rec=me;say('מקליט'+(track.label?' דרך: '+track.label:'')+'. לחיצה נוספת על עצור שולחת את המשפט.');paintRec();
  me.start();paintRec();
 },function(e){
  recBusy=false;
  var nm=(e&&e.name)||'';
  if(!retried&&nm!=='NotAllowedError'){micMode('auto');setTimeout(function(){recBusy=false;startRec(n,true);},400);return;}
  recN=0;micMode('auto');
  say(nm==='NotAllowedError'?'המיקרופון חסום. בהגדרות של ספארי, מיקרופון, תבחר לאפשר ותנסה שוב.':'המיקרופון לא נפתח ('+(nm||'?')+'). תסגור את המוניטור לגמרי ותפתח שוב.');
  paintRec();
 });
}
function stopRec(){
 if(!rec)return;
 try{rec.stop();}catch(e){}
}
function finishRec(me,n,mt){
 if(!me._waited&&!recChunks.length){me._waited=true;setTimeout(function(){try{me.onstop();}catch(e){}},1500);return;}
 if(me._done)return;
 me._done=true;
 try{if(recStream)recStream.getTracks().forEach(function(t){t.stop();});}catch(e){}
 recStream=null;
 micMode('auto');
 var type=me.mimeType||mt||(recChunks[0]&&recChunks[0].type)||'audio/webm';
 var b=new Blob(recChunks,{type:type});
 recChunks=[];
 if(rec===me)rec=null;
 recN=0;paintRec();
 if(!b.size){say('ההקלטה לא נקלטה. לחץ שוב ודבר.');return;}
 upload(n,b,type);
}
function upload(n,b,type){
 var id=cur.id;
 say('שומר את המשפט '+n+'…');
 fetch(base()+'/'+enc(id)+'/'+n,{method:'POST',headers:hdr({'Content-Type':type}),body:b})
  .then(function(r){return r.json().catch(function(){return {};}).then(function(j){if(!r.ok)throw new Error(j.error||('http'+r.status));return j;});})
  .then(function(r){
   var key=id+'/'+n;
   if(audioCache[key]){try{URL.revokeObjectURL(audioCache[key]);}catch(e){}delete audioCache[key];}
   if(!cur||cur.id!==id)return;
   return getJson(base()+'/'+enc(id)).then(function(v){
    renderVideo(v);
    say(r.justDone?'הכל הוקלט. נשלח למחשב לדיבוב ולרינדור.':'נשמר. משפט '+n+' הוקלט.');
    goNext(v,n);
   });
  })
  .catch(function(e){say(why(e));});
}
// 2.12.2026, Itzik: after stop, the next sentence comes up in front of him, centered and lit, no scrolling.
function goNext(v,n){
 var nx=null;
 v.lines.forEach(function(l){if(!nx&&l.n>n&&!l.recorded)nx=l;});
 if(!nx)v.lines.forEach(function(l){if(!nx&&!l.recorded)nx=l;});
 if(!nx)return;
 var el=SH.querySelector('.dubLine[data-n="'+nx.n+'"]');if(!el)return;
 el.classList.add('dubNext');
 try{el.scrollIntoView({behavior:'smooth',block:'center'});}catch(e){el.scrollIntoView();}
}
function play(n){
 if(!cur)return;
 if(rec||recBusy){say('עצור קודם את המשפט שמוקלט עכשיו.');return;}
 var key=cur.id+'/'+n;
 // 9.12.2026, Itzik: "אני לא שומע את מה שהקלטתי אחרי שאני לוחץ האזן". After the mic, iPhone keeps a record session (quiet, earpiece)
 // and a play() after the fetch is no longer inside the tap. So: playback session, and the player is opened inside the tap with a short silence.
 micMode('playback');
 if(!A){A=new Audio();A.setAttribute('playsinline','');}
 A.volume=1;
 if(!audioCache[key]){try{A.src='data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';var pp=A.play();if(pp&&pp.catch)pp.catch(function(){});}catch(e){}}
 if(audioCache[key]){try{A.pause();}catch(e){}A.src=audioCache[key];A.play().catch(function(){say('לא הצלחתי לנגן. תנסה שוב.');});return;}
 say('טוען את ההקלטה…');
 fetch(base()+'/'+enc(cur.id)+'/'+n,{headers:hdr(),cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('http');return r.blob();})
  .then(function(bl){audioCache[key]=URL.createObjectURL(bl);A.src=audioCache[key];return A.play();})
  .then(function(){say('');},function(){say('לא הצלחתי לנגן. תנסה שוב.');});
}
SH.addEventListener('click',function(e){
 var t=e.target&&e.target.closest?e.target:null;
 if(!t)return;
 var el;
 if((el=t.closest('[data-act]'))){
  var act=el.getAttribute('data-act');
  if(act==='close'){close();return;}
  if(act==='back'){if(rec)stopRec();showList();return;}
  if(act==='rec'){toggleRec(Number(el.getAttribute('data-n')));return;}
  if(act==='ref'){play('ref'+el.getAttribute('data-n'));return;}
  if(act==='play'){play(Number(el.getAttribute('data-n')));return;}
 }
 if((el=t.closest('.dubCard'))){showVideo(el.getAttribute('data-id'));return;}
});
document.addEventListener('click',function(e){
 var t=e.target&&e.target.closest?e.target.closest('#icDub'):null;
 if(t){e.preventDefault();open();}
},true);
})();
`;

/** The sheet and its script, at the end of the page. Empty for every other monitor. */
function tail(inst) {
  if (!inst || inst.dub !== true) return '';
  return '<style>' + CSS + '</style><div id="dubSheet" class="dubSheet" data-xsheet hidden></div><script>' + JS + '</script>';
}

module.exports = { tail };
