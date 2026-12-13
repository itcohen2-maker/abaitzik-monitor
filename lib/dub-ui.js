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
.dubRow{display:flex;gap:8px;align-items:stretch;margin:0 0 10px}
.dubRow .dubCard{flex:1;margin:0;min-width:0}
.dubDel{flex:0 0 auto;border:0;border-radius:14px;min-width:56px;padding:0 10px;background:#fbe9e7;color:#a12a1e;font-size:15px;font-family:inherit}
.dubDel.sure{background:#c0392b;color:#fff;font-weight:700}
.dubTools{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px}
.dubTools .dubBtn,.dubTools .dubDel{min-height:46px;border-radius:12px;font-size:16px;padding:0 14px}
.dubFix{border:0;border-radius:12px;min-height:40px;background:#eceae6;color:#1c1c1e;font-size:15px;font-family:inherit}
.dubWarn{background:#fff4d6;color:#5a4300;border-radius:12px;padding:12px 14px;margin:0 0 12px;font-size:16px;line-height:1.5}
.dubLab{display:block;font-size:15px;color:#636366;margin:0 0 4px}
.dubIn{display:block;width:100%;box-sizing:border-box;border:1px solid #c7c7cc;border-radius:12px;padding:12px;background:#fff;color:#1c1c1e;font:400 19px/1.55 Heebo,system-ui,sans-serif;direction:rtl;text-align:right;resize:none;overflow:hidden}
.dubIn:focus{outline:2px solid #a78bfa;border-color:#a78bfa}
.dubEd{display:flex;gap:8px;align-items:flex-start;margin:0 0 10px}
.dubEd .dubIn{flex:1;min-width:0}
.dubEdX{flex:none;width:44px;height:44px;border:0;border-radius:12px;background:#fbe9e7;color:#a12a1e;font-size:18px;font-family:inherit}
.dubSave{border:0;border-radius:12px;min-height:50px;padding:0 24px;background:#1e8e4a;color:#fff;font-size:18px;font-weight:700;font-family:inherit}
.dubOk{color:#1e8e4a;font-size:15px;text-align:center}
.dubSay{position:sticky;bottom:0;margin:14px -16px 0;padding:12px 16px;padding-bottom:calc(env(safe-area-inset-bottom,0px) + 12px);background:#fff;border-top:1px solid #e5e5ea;font-size:16px;color:#1c1c1e;min-height:24px}
@keyframes dubPulse{0%,100%{opacity:1}50%{opacity:.7}}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]) .dubSheet{background:#1c1c1e;color:#f2f2f7}:root:not([data-theme="light"]) .dubHead,:root:not([data-theme="light"]) .dubCard,:root:not([data-theme="light"]) .dubLine,:root:not([data-theme="light"]) .dubSay{background:#2c2c2e;color:#f2f2f7;border-color:#3a3a3c}:root:not([data-theme="light"]) .dubBtn,:root:not([data-theme="light"]) .dubPlay{background:#3a3a3c;color:#f2f2f7}:root:not([data-theme="light"]) .dubX{background:#f2f2f7;color:#1c1c1e}:root:not([data-theme="light"]) .dubFix{background:#3a3a3c;color:#f2f2f7}:root:not([data-theme="light"]) .dubIn{background:#2c2c2e;color:#f2f2f7;border-color:#545458}}
`;

const JS = String.raw`
(function(){
var SH=document.getElementById('dubSheet');
/* 2.12.2026, Itzik: "אין חזרה למוניטור, אין כפתור חזרה". The phone's back gesture now walks this sheet
   too (data-xsheet, read by dlgClose in build.js): from a video back to the list, from the list back to the
   monitor. During a take it only asks to stop first, a back swipe never throws a take away. */
SH.xBack=function(){
 if(rec){say('עצור קודם את המשפט שמוקלט עכשיו.');return;}
 if(ed){leaveEdit();return;}
 if(cur){showList();return;}
 close();
};
if(!SH)return;
var cur=null,ed=null,rec=null,recN=0,recBusy=false,recStream=null,recChunks=[],audioCache={},A=null,PC=null,PS=null,playSeq=0;
var WHY={'bad-code':'הקוד לא מתאים לשרת. סגור את המוניטור ופתח שוב.','no-such-video':'הסרטון לא נמצא.','no-such-line':'המשפט לא נמצא בסרטון.','bad-type':'הפורמט של ההקלטה הזו לא נתמך בדפדפן הזה.','too-big':'ההקלטה ארוכה מדי.','empty':'ההקלטה ריקה, תנסה שוב.','no-take':'אין עדיין הקלטה למשפט הזה.','closed':'הסרטון הזה כבר הוקלט או נערך, אי אפשר לשנות אותו כאן.','has-takes':'יש כאן משפטים מוקלטים. תפתח שוב את התיקון ותשמור.','bad-lines':'צריך לפחות משפט אחד, ועד 30.','not-found':'אין חיבור לדיבוב במוניטור הזה.'};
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
 if(ed&&dirty()){leaveEdit();return;}
 if(rec)stopRec();
 SH.hidden=true;document.body.style.overflow='';
}
function showList(msg){
 cur=null;ed=null;
 SH.innerHTML=head('🎙️ דיבוב',false)+'<div class="dubBody"><p class="dubSub">בוחרים סרטון, ומקליטים משפט אחר משפט. כל הקלטה נשמרת מיד.</p><div id="dubList"><p class="dubMsg">טוען…</p></div><div class="dubSay" id="dubSay"></div></div>';
 getJson(base()).then(function(j){
  var list=j.videos||[],box=document.getElementById('dubList');if(!box)return;if(msg)say(msg);
  if(!list.length){box.innerHTML='<p class="dubMsg">אין עדיין סרטונים. כשיגיע תסריט, הוא יופיע כאן.</p>';return;}
  var card=function(v){
   var sub=v.done?'<span class="dubDone">✓ הכל הוקלט</span>':(v.fix&&v.missing?'להקליט מחדש: '+(v.missing.length>1?'שורות ':'שורה ')+v.missing.map(esc).join(' ו '):esc(v.recorded)+' מתוך '+esc(v.total)+' הוקלטו');
   if(v.built&&!v.done)sub=esc(v.built);
   var c='<button type="button" class="dubCard" data-id="'+esc(v.id)+'"><b>'+esc(v.title)+'</b><small>'+sub+'</small></button>';
   // 13.12.2026, Itzik: "אין לי אפשרות למחוק הצעות שנתת".
   return v.closed?c:'<div class="dubRow">'+c+'<button type="button" class="dubDel" data-act="del" data-id="'+esc(v.id)+'" aria-label="למחוק את '+esc(v.title)+'">🗑 למחוק</button></div>';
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
 cur=v;ed=null;
 var hasRef=v.lines.some(function(l){return l.ref&&l.ref.audio;});var hasHint=v.lines.some(function(l){return l.ref;});
 var rows=v.lines.map(function(l){
  var ok=l.recorded;
  return '<div class="dubLine'+(ok?' ok':'')+'" data-n="'+l.n+'"><div class="dubNum">'+l.n+'</div><div class="dubTxt">'+esc(l.text)+hint(l)+'</div>'
   +'<div class="dubAct">'+(l.ref&&l.ref.audio?'<button type="button" class="dubRef" data-act="ref" data-n="'+l.n+'">▶︎ מקור</button>':'')+'<button type="button" class="dubMic" data-act="rec" data-n="'+l.n+'">🎙️ '+(ok?'הקלט שוב':'הקלט')+'</button>'
   +(ok?'<button type="button" class="dubPlay" data-act="play" data-n="'+l.n+'">▶︎ האזן</button><span class="dubOk">✓</span>':'')+(v.closed?'':'<button type="button" class="dubFix" data-act="edit" data-n="'+l.n+'">✏️ תיקון</button>')+'</div></div>';
 }).join('');
 var top='<div class="dubTop"><b>'+esc(v.title)+'</b><span class="dubCount" id="dubCount">'+esc(v.recorded)+' מתוך '+esc(v.total)+' הוקלטו</span></div>';
 var all=v.done?'<div class="dubAllDone">הכל הוקלט</div>':(v.built?'<div class="dubAllDone">'+esc(v.built)+'</div>':'');
 if(!v.closed)all+='<div class="dubTools"><button type="button" class="dubBtn" data-act="edit" data-n="0">✏️ לתקן את המלל</button><button type="button" class="dubDel" data-act="del" data-id="'+esc(v.id)+'">🗑 למחוק</button><button type="button" class="dubDel" data-act="del" data-swap="1" data-id="'+esc(v.id)+'">🔄 למחוק ולהביא רעיון אחר</button></div>';
 SH.innerHTML=head(v.title,true)+'<div class="dubBody">'+top+all+''+(hasRef?'<p class="dubSub">לוחצים מקור, שומעים את הקצב והווייב, ואז מקליטים את המשפט בעברית. הפס הירוק מתמלא באורך של המקור.</p><button type="button" class="dubRef dubAll" data-act="ref" data-n="0">▶︎ לשמוע קודם את כל המקור</button>':(hasHint?'<p class="dubSub">קטעים ארוכים, בנשימה אחת. ליד כל קטע כתוב טווח הזמן, והפס הירוק מתמלא בקצב הזה.</p>':''))+'<div id="dubRows">'+rows+'</div><div class="dubSay" id="dubSay">'+(v.done?'הכל הוקלט.':'')+'</div></div>';
 v.lines.forEach(function(l){if(l.recorded)prefetch(l.n);if(l.ref&&l.ref.audio)prefetch('ref'+l.n);});
 if(hasRef)prefetch('ref0');
}
/*
  13.12.2026, Itzik: "בסרטונים לדיבוב אין לי אפשרות לתקן את המלל". The whole text opens as boxes he can write in:
  the title, every sentence, remove one, add one. Saved to the server in one tap (lib/dub.js saveScript).
*/
function post(id,what,o){
 return fetch(base()+'/'+enc(id)+'/'+what,{method:'POST',headers:hdr({'Content-Type':'application/json'}),body:JSON.stringify(o)})
  .then(function(r){return r.json().catch(function(){return {};}).then(function(j){if(!r.ok)throw new Error(j.error||('http'+r.status));return j;});});
}
function grow(t){t.style.height='auto';t.style.height=(t.scrollHeight+2)+'px';}
function edRow(text,from){return '<div class="dubEd" data-from="'+from+'"><textarea class="dubIn" rows="1" maxlength="400" aria-label="משפט">'+esc(text)+'</textarea><button type="button" class="dubEdX" data-act="edX" aria-label="להוריד את המשפט">✕</button></div>';}
function readEd(){
 var o={title:document.getElementById('dubEdT').value,lines:[],from:[]},rs=SH.querySelectorAll('.dubEd');
 for(var i=0;i<rs.length;i++){o.lines.push(rs[i].querySelector('textarea').value);o.from.push(Number(rs[i].getAttribute('data-from'))||0);}
 return o;
}
function dirty(){return !!ed&&!!document.getElementById('dubEdT')&&JSON.stringify(readEd())!==ed.was;}
function startEdit(n){
 if(rec){say('עצור קודם את המשפט שמוקלט עכשיו.');return;}
 if(!cur||cur.closed)return;
 var v=cur;
 SH.innerHTML=head('תיקון המלל',true)+'<div class="dubBody">'
  +(v.recorded?'<div class="dubWarn">כבר הקלטת כאן '+esc(v.recorded)+' מתוך '+esc(v.total)+'. אם תשנה את המלל, צריך להקליט את כל הסרטון מחדש. ההקלטות הישנות נשמרות בצד.</div>':'')
  +'<label class="dubLab" for="dubEdT">שם הסרטון</label><input class="dubIn" id="dubEdT" maxlength="400" style="margin-bottom:16px" value="'+esc(v.title)+'">'
  +'<span class="dubLab">המשפטים, לפי הסדר</span><div id="dubEds">'+v.lines.map(function(l){return edRow(l.text,l.n);}).join('')+'</div>'
  +'<div class="dubTools"><button type="button" class="dubBtn" data-act="edAdd">＋ עוד משפט</button></div>'
  +'<div class="dubTools"><button type="button" class="dubSave" data-act="edSave">לשמור</button><button type="button" class="dubBtn" data-act="back">ביטול</button></div>'
  +'<div class="dubSay" id="dubSay"></div></div>';
 ed={id:v.id,busy:false,was:JSON.stringify(readEd()),sure:false};
 var ts=SH.querySelectorAll('.dubEd textarea');for(var i=0;i<ts.length;i++)grow(ts[i]);
 if(n&&ts[n-1]){ts[n-1].focus();try{ts[n-1].scrollIntoView({block:'center'});}catch(e){}}else SH.scrollTop=0;
}
function leaveEdit(){
 if(ed&&ed.busy)return;
 if(dirty()&&!ed.sure){ed.sure=true;say('השינויים עוד לא נשמרו. לחיצה נוספת תצא בלי לשמור.');return;}
 ed=null;renderVideo(cur);
}
function saveEdit(){
 if(!ed||ed.busy)return;
 if(!dirty()){ed=null;renderVideo(cur);return;}
 var o=readEd(),id=ed.id;
 if(!o.lines.some(function(x){return x.trim();})){say('צריך לפחות משפט אחד.');return;}
 o.reset=!!cur.recorded;ed.busy=true;say('שומר…');
 post(id,'script',o).then(function(v){
  Object.keys(audioCache).forEach(function(k){if(k.indexOf(id+'/')===0)delete audioCache[k];});
  if(!cur||cur.id!==id)return;
  renderVideo(v);SH.scrollTop=0;say('המלל נשמר. אפשר להקליט.');
 }).catch(function(e){if(ed)ed.busy=false;say(why(e)+' המלל שכתבת עדיין כאן.');});
}
function del(b){
 if(rec){say('עצור קודם את המשפט שמוקלט עכשיו.');return;}
 var id=b.getAttribute('data-id'),swap=b.getAttribute('data-swap')==='1';
 if(!b.classList.contains('sure')){
  var was=b.textContent;b.classList.add('sure');b.textContent='בטוח? למחוק';
  setTimeout(function(){if(b.isConnected&&!b.disabled){b.classList.remove('sure');b.textContent=was;}},5000);
  return;
 }
 b.disabled=true;say('מוחק…');
 post(id,'delete',{replace:swap}).then(function(r){
  var m='"'+r.title+'" נמחק.'+(swap?' רשמתי להביא רעיון אחר במקומו.':'');
  if(cur){showList(m);return;}
  var row=b.closest('.dubRow');if(row)row.remove();say(m);
 }).catch(function(e){b.disabled=false;say(why(e));});
}
SH.addEventListener('input',function(e){if(ed)ed.sure=false;if(e.target&&e.target.tagName==='TEXTAREA')grow(e.target);});
function prefetch(n){
 var key=cur.id+'/'+n;
 if(audioCache[key]||!cur)return;
 fetch(base()+'/'+enc(cur.id)+'/'+n,{headers:hdr(),cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('http');return r.blob();})
  .then(function(b){if(b&&b.size&&!audioCache[key])audioCache[key]={bl:b,url:""};}).catch(function(){});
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
 playSeq++;stopPlay();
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
   if(audioCache[key]){try{if(audioCache[key].url)URL.revokeObjectURL(audioCache[key].url);}catch(e){}delete audioCache[key];}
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
/*
  9.12.2026, Itzik: "אני לא שומע את מה שהקלטתי אחרי שאני לוחץ האזן", on the iPhone only, and the first fix (playback
  session, the player opened inside the tap) did not help. What was still in the way: the tap sound of build.js runs
  before this on every button, sets the phone to 'ambient' (silent with the ringer off), and eight seconds later sets
  'auto'; and the take is Safari's own fragmented mp4, played from a blob by a player started after the fetch.
  So now: the tap sound is let go, the session is 'playback', and the take is decoded and played through an
  AudioContext that is opened inside the tap. The plain player stays as the second way. What happened is written on
  the screen (how it played, or the name of the error), so one tap of his tells which part failed.
  The context is closed when the take ends and before every recording: an open player is the 27.9 mic trap.
*/
function stopPlay(){
 try{if(PS){PS.onended=null;PS.stop();}}catch(e){}
 PS=null;
 try{if(A){A.onended=null;A.pause();}}catch(e){}
 var c=PC;PC=null;try{if(c)c.close();}catch(e){}
}
function endPlay(my,msg){
 if(my!==playSeq)return;
 stopPlay();
 if(!rec&&!recBusy)micMode('auto');
 if(msg!=null)say(msg);
}
function play(n){
 if(!cur)return;
 if(rec||recBusy){say('עצור קודם את המשפט שמוקלט עכשיו.');return;}
 var key=cur.id+'/'+n,my=++playSeq,ctx=null;
 stopPlay();
 dropSfx();try{if(typeof sfxT!=='undefined')clearTimeout(sfxT);}catch(e){}
 micMode('playback');
 var AC=window.AudioContext||window.webkitAudioContext;
 var ios=/iPhone|iPad|iPod/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 // An old iPhone with no audioSession keeps Web Audio silent when the ringer is off, so there only the plain player.
 if(AC&&(!ios||navigator.audioSession)){
  try{ctx=new AC();PC=ctx;if(ctx.resume)ctx.resume();var z=ctx.createBufferSource();z.buffer=ctx.createBuffer(1,1,22050);z.connect(ctx.destination);z.start(0);}catch(e){ctx=null;PC=null;}
 }
 if(!A){A=new Audio();A.setAttribute('playsinline','');}
 A.volume=1;
 // The plain player is opened inside the tap too, with a short silence, so it may play later without a new tap.
 try{A.src='data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';var pp=A.play();if(pp&&pp.catch)pp.catch(function(){});}catch(e){}
 var viaEl=function(bl,why){
  if(my!==playSeq)return;
  var c=PC;PC=null;PS=null;try{if(c)c.close();}catch(e){}
  var it=audioCache[key];
  if(it&&!it.url)it.url=URL.createObjectURL(bl);
  try{A.pause();}catch(e){}
  A.src=it?it.url:URL.createObjectURL(bl);
  A.onended=function(){endPlay(my,'הושמע בנגן הרגיל'+(why?' ('+why+')':'')+'. לא שמעת? תגיד לי מה כתוב כאן.');};
  return A.play().then(function(){if(my===playSeq)say('מנגן בנגן הרגיל'+(why?' ('+why+')':'')+'.');},
   function(e){endPlay(my,'לא הצלחתי לנגן ('+((e&&e.name)||'?')+(A.error?', קוד '+A.error.code:'')+(why?', '+why:'')+'). תנסה שוב.');});
 };
 var viaCtx=function(bl){
  return new Response(bl).arrayBuffer().then(function(ab){
   return new Promise(function(ok,no){try{var p=ctx.decodeAudioData(ab,ok,no);if(p&&p.catch)p.catch(no);}catch(e){no(e);}});
  }).then(function(buf){
   if(!buf||!buf.duration)throw new Error('ריק');
   return Promise.resolve(ctx.resume?ctx.resume():0).catch(function(){}).then(function(){
    if(my!==playSeq)return;
    if(ctx.state!=='running'){var er=new Error('הקשר '+ctx.state);throw er;}
    var sec=(Math.round(buf.duration*10)/10)+' שניות';
    var src=ctx.createBufferSource();src.buffer=buf;src.connect(ctx.destination);
    src.onended=function(){endPlay(my,'הושמע, '+sec+'. לא שמעת? תגיד לי מה כתוב כאן.');};
    try{A.pause();}catch(e){}
    PS=src;src.start(0);
    say('מנגן, '+sec+'.');
   });
  });
 };
 var go=function(bl){
  if(my!==playSeq)return;
  if(!ctx)return viaEl(bl,'');
  return viaCtx(bl).catch(function(e){return viaEl(bl,'פענוח: '+((e&&(e.name||e.message))||'נכשל'));});
 };
 if(audioCache[key]){go(audioCache[key].bl);return;}
 say('טוען את ההקלטה…');
 fetch(base()+'/'+enc(cur.id)+'/'+n,{headers:hdr(),cache:'no-store'}).then(function(r){if(!r.ok)throw new Error('http'+r.status);return r.blob();})
  .then(function(bl){
   if(!bl.size)throw new Error('ריק');
   audioCache[key]={bl:bl,url:''};
   return go(bl);
  })
  .catch(function(e){endPlay(my,'ההקלטה לא נטענה ('+((e&&e.message)||'?')+'). תנסה שוב.');});
}
SH.addEventListener('click',function(e){
 var t=e.target&&e.target.closest?e.target:null;
 if(!t)return;
 var el;
 if((el=t.closest('[data-act]'))){
  var act=el.getAttribute('data-act');
  if(act==='close'){close();return;}
  if(act==='back'){if(ed){leaveEdit();return;}if(rec)stopRec();showList();return;}
  if(act==='edit'){startEdit(Number(el.getAttribute('data-n')));return;}
  if(act==='edSave'){saveEdit();return;}
  if(act==='edX'){if(ed){ed.sure=false;el.closest('.dubEd').remove();}return;}
  if(act==='edAdd'){var bx=document.getElementById('dubEds');if(bx){bx.insertAdjacentHTML('beforeend',edRow('',0));var nt=bx.lastElementChild.querySelector('textarea');grow(nt);nt.focus();}return;}
  if(act==='del'){del(el);return;}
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
