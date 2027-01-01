import {packReply,unpackReply,validateSuggestion,noMatch,sameSuggestion} from './suggestions.js';
import {invitationPath,uniquePlans,storedHostKey,resolveAccess} from './access.js';
import {requestJson,retryRead,isTemporary} from './connection.js';
'use strict';
const $=s=>document.querySelector(s), app=$('#app'), zone=Intl.DateTimeFormat().resolvedOptions().timeZone, esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
function savePlan(id,title,key,kind){try{let plans=uniquePlans(JSON.parse(store.get('saved-plans')||'[]'));const old=plans.find(x=>x.id===id&&x.kind==='host');plans=plans.filter(x=>x.id!==id);plans.unshift(kind==='guest'&&old?old:{id,title,key:kind==='host'?key:null,kind});store.set('saved-plans',JSON.stringify(plans.slice(0,50)))}catch{}}
function forgetHost(id){store.set('host:'+id,'');try{const plans=JSON.parse(store.get('saved-plans')||'[]').filter(x=>x.id!==id||x.kind!=='host');store.set('saved-plans',JSON.stringify(plans))}catch{}}
function savedPlans(){try{const plans=uniquePlans(JSON.parse(store.get('saved-plans')||'[]'));if(!plans.length)return '';return `<section class="panel"><h2>My plans on this device</h2>${plans.map(p=>`<a class="saved-link" href="${esc(invitationPath(p.id))}">${esc(p.title)}<span>${p.kind==='host'?'Manage invitation':'View invitation'}</span></a>`).join('')}</section>`}catch{return ''}}
const api=requestJson;
function openPoll(url,key){
 app.innerHTML='<section class="panel"><h2>Opening your invitation…</h2><p role="status" id="connection-status" class="muted">Connecting to ForTwo. This may take a moment.</p></section>';
 return retryRead(()=>api(url,'GET',null,key),{onRetry:()=>{const p=$('#connection-status');if(p)p.textContent="ForTwo is taking a little longer to connect. We’re trying again automatically. Please leave this page open."}});
}
const error=e=>{const t=$('#error');if(t)t.textContent=e.message||e;else{
 const temporary=isTemporary(e);
 app.innerHTML=`<section class="panel"><h2>${temporary?'Still connecting…':'Unable to open'}</h2><p>${temporary?'ForTwo may be waking up or having a connection problem. Your invitation link is still the same.':esc(e.message||e)}</p><div class="row"><button type="button" class="primary" id="retry-open">Try again</button><a href="/" class="button outline">Home</a></div></section>`;
 $('#retry-open').onclick=()=>location.reload();
 }};
const fmt=(v,opts,z=zone)=>new Intl.DateTimeFormat(undefined,{...opts,timeZone:z}).format(new Date(v));
const label=s=>`${fmt(s.start,{weekday:'long',day:'numeric',month:'long',year:'numeric'})} · ${fmt(s.start,{hour:'numeric',minute:'2-digit'})} – ${fmt(s.end,{hour:'numeric',minute:'2-digit',...((new Date(s.end).toDateString()!==new Date(s.start).toDateString())?{weekday:'short',day:'numeric',month:'short'}:{})})}`;
const stamp=v=>new Date(v).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
function cal(p,s){const u=new URL('https://calendar.google.com/calendar/render');u.search=new URLSearchParams({action:'TEMPLATE',text:p.title,dates:stamp(s.start)+'/'+stamp(s.end),details:p.message,location:p.place});return `<div class="row"><a class="button primary" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">Google Calendar</a><button id="ics">Save .ics</button></div>`}
function calendarBind(p,s){$('#ics')?.addEventListener('click',()=>{const e=x=>String(x||'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');const content=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ForTwo//EN','BEGIN:VEVENT','UID:'+p.id+'-'+s.id+'@freeforus','DTSTAMP:'+stamp(new Date()),'DTSTART:'+stamp(s.start),'DTEND:'+stamp(s.end),'SUMMARY:'+e(p.title),'DESCRIPTION:'+e(p.message),'LOCATION:'+e(p.place),'END:VEVENT','END:VCALENDAR'].join('\r\n')+'\r\n';const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:'text/calendar'}));a.download='fortwo.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)})}
function confirmed(p){const s=p.slots.find(s=>s.id===p.confirmed);return s?`<section class="panel"><span class="badge">✓ Confirmed</span><h2>It's happening!</h2><h3>${esc(label(s))}</h3><p>${esc(s.label||p.place||'See you there!')}</p>${cal(p,s)}</section>`:''}
async function copy(v,button){try{await navigator.clipboard.writeText(v);const old=button.textContent;button.textContent='Copied ✓';setTimeout(()=>button.textContent=old,1500)}catch{window.prompt('Copy this link:',v)}}
const local=x=>new Date(+x-x.getTimezoneOffset()*60000).toISOString().slice(0,16);
const dayKey=x=>{const d=new Date(x);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const dateText=v=>fmt(v,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
const timeRange=s=>fmt(s.start,{hour:'numeric',minute:'2-digit'})+' – '+fmt(s.end,{hour:'numeric',minute:'2-digit',...(dayKey(s.start)!==dayKey(s.end)?{weekday:'short',day:'numeric',month:'short'}:{})});
const ordered=p=>[...p.slots].sort((a,b)=>a.start.localeCompare(b.start));
const closed=p=>!!p.confirmed||!!(p.deadline&&Date.parse(p.deadline)<=Date.now());
const labels={yes:'Yes',maybe:'Maybe',no:'No'};
const stateIcon={yes:'✓',maybe:'?',no:'×'};
function header(p,sub){
 return `<section class="hero invite-hero"><span class="seal" aria-hidden="true">♥</span><div class="eyebrow">${esc(sub)}</div><h1>${esc(p.title)}</h1><p>${esc(p.message||'Let’s make a little time for each other.')}</p><div class="meta-line"><span class="person"><span class="avatar">${esc(p.name.charAt(0).toUpperCase())}</span>From ${esc(p.name)}</span><span class="status ${closed(p)?'closed':''}">${p.confirmed?'✓ Date confirmed':closed(p)?'Voting closed':'● Voting open'}</span>${p.deadline?`<span class="deadline">Reply by ${esc(fmt(p.deadline,{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'}))}</span>`:''}</div>${p.place?`<div class="location">⌖ ${esc(p.place)}</div>`:''}</section>`;
}
const dayTile=s=>`<div class="day-tile"><div class="day-icon"><div class="month">${esc(fmt(s.start,{month:'short'}))}</div><div class="num">${esc(fmt(s.start,{day:'numeric'}))}</div></div><div class="day-detail"><strong>${esc(fmt(s.start,{weekday:'long'}))}</strong><span>${esc(timeRange(s))}</span><span>${esc(fmt(s.start,{year:'numeric'}))}${s.label?' · '+esc(s.label):''}</span></div></div>`;
function create(){
 let theme='rose';
 app.innerHTML=`<section class="hero"><span class="seal">♥</span><h1>Make a little time for us.</h1><p>Invite someone special, find a date that works and make a memory together.</p><button type="button" class="primary" id="start-invite">Create an invitation</button></section>`+savedPlans()+`<form id="create" class="form-panel"><section class="panel"><h2>Your invitation</h2><div class="field"><label for="title">What's the plan?</label><input id="title" required maxlength="100" placeholder="Invitation title"></div><div class="row"><div class="field"><label for="name">Your name</label><input id="name" required maxlength="50" autocomplete="given-name" placeholder="Your name"></div><div class="field"><label for="place">Location (optional)</label><input id="place" maxlength="200" placeholder="Somewhere lovely, or a surprise"></div></div><div class="field"><label for="message">Your message (optional)</label><textarea id="message" maxlength="1000" placeholder="Write your own message…"></textarea></div><label>Choose an invitation style</label><div class="theme-picker">${[['rose','Rose garden'],['forest','Countryside'],['night','Moonlight'],['blue','Blue skies']].map(([t,n])=>`<button type="button" data-theme="${t}" aria-pressed="${t===theme}">${n}</button>`).join('')}</div></section><section class="panel"><h2>Suggest dates and times</h2><p class="muted">Times shown in ${esc(zone)}. Guests see their own local time.</p><div id="slots"></div><button type="button" id="add" class="wide outline">+ Add another time</button><div class="divider"></div><div class="field"><label for="deadline">Reply deadline (optional)</label><input id="deadline" type="datetime-local"><p class="hint">Voting stops automatically at this time.</p></div></section><section class="panel"><h2>Ready to ask them?</h2><p>Share a private invitation link. They can choose their availability without signing in, and only you can see their answers.</p><div id="error" class="error" role="alert"></div><button class="primary wide" id="submit">Create my invitation ♥</button></section></form>`;
 $('#start-invite').onclick=()=>$('#create').scrollIntoView({behavior:'smooth',block:'start'});
 let count=0;function add(){if($('#slots').children.length>=24)return;const i=++count,d=new Date();d.setDate(d.getDate()+i);d.setHours(18,0,0,0);const end=new Date(+d+2*3600000),el=document.createElement('div');el.className='slot';el.innerHTML=`<div class="row"><h3>Time option</h3><button type="button" class="small fixed remove outline">Remove</button></div><div class="row date-fields"><div class="field"><label for="s${i}">Starts</label><input id="s${i}" class="start" type="datetime-local" required value="${local(d)}"></div><div class="field"><label for="e${i}">Ends</label><input id="e${i}" class="end" type="datetime-local" required value="${local(end)}"></div></div><input class="option-label" maxlength="100" placeholder="Optional: Dinner, drinks, a walk…" aria-label="Option description">`;el.querySelector('.remove').onclick=()=>{if($('#slots').children.length>1)el.remove()};el.querySelector('.start').onchange=()=>{const s=new Date(el.querySelector('.start').value),e=el.querySelector('.end');if(Number.isFinite(+s)&&new Date(e.value)<=s)e.value=local(new Date(+s+2*3600000))};$('#slots').append(el)}
 add();add();$('#add').onclick=add;
 document.querySelectorAll('.theme-picker button').forEach(b=>b.onclick=()=>{theme=b.dataset.theme;document.body.dataset.theme=theme;document.querySelectorAll('.theme-picker button').forEach(x=>x.setAttribute('aria-pressed',x===b))});
 $('#create').onsubmit=async e=>{e.preventDefault();const btn=$('#submit');btn.disabled=true;try{const slots=[...document.querySelectorAll('#slots .slot')].map(el=>({start:new Date(el.querySelector('.start').value).toISOString(),end:new Date(el.querySelector('.end').value).toISOString(),label:el.querySelector('.option-label').value}));const p=await api('/api/polls','POST',{title:$('#title').value,name:$('#name').value,place:$('#place').value,message:$('#message').value,deadline:$('#deadline').value?new Date($('#deadline').value).toISOString():null,theme,zone,slots});store.set('host:'+p.id,p.key);savePlan(p.id,$('#title').value,p.key,'host');location.href=storedHostKey(p.id,k=>store.get(k))===p.key?invitationPath(p.id):'/host/'+p.id+'#'+p.key}catch(e){error(e);btn.disabled=false}};
}
function voteButton(s,v,votes,disabled){return `<button type="button" class="vote-button" data-id="${s.id}" data-v="${v}" aria-label="${labels[v]} for ${esc(label(s))}" aria-pressed="${votes[s.id]===v}" ${disabled?'disabled':''}><span class="vote-icon" aria-hidden="true">${stateIcon[v]}</span><span class="vote-word">${labels[v]}</span></button>`}
function votesTable(slots,votes,disabled){return `<table class="poll-table"><thead><tr><th scope="col">Date & time</th><th scope="col">Yes</th><th scope="col">Maybe</th><th scope="col">No</th></tr></thead><tbody>${slots.map(s=>`<tr><td>${dayTile(s)}</td>${['yes','maybe','no'].map(v=>`<td>${voteButton(s,v,votes,disabled)}</td>`).join('')}</tr>`).join('')}</tbody></table>`}
function calendarView(slots,votes,month,selected,disabled){
 const date=new Date(month+'-01T12:00:00'),y=date.getFullYear(),m=date.getMonth(),first=(new Date(y,m,1).getDay()+6)%7,n=new Date(y,m+1,0).getDate();
 const groups={};for(const s of slots)(groups[dayKey(s.start)]??=[]).push(s);
 let cells=Array.from({length:first},()=>'<span></span>');
 for(let i=1;i<=n;i++){const k=dayKey(new Date(y,m,i,12)),ss=groups[k]||[],nYes=ss.filter(s=>votes[s.id]==='yes').length,nMaybe=ss.filter(s=>votes[s.id]==='maybe').length,nNo=ss.filter(s=>votes[s.id]==='no').length;
 cells.push(`<button type="button" class="cal-day ${ss.length?'has-slots':''}" data-date="${k}" aria-label="${esc(fmt(new Date(y,m,i,12),{weekday:'long',day:'numeric',month:'long'}))}, ${ss.length} proposed times" aria-pressed="${selected===k}" ${ss.length?'':'disabled'}>${i}${ss.length?`<span class="cal-tally">${nYes?'✓'+nYes:''}${nMaybe?' ?'+nMaybe:''}${nNo?' ×'+nNo:''}${!nYes&&!nMaybe&&!nNo?'• '+ss.length:''}</span>`:''}</button>`)}
 return `<div class="calendar-title"><button type="button" class="outline" id="prev-month" aria-label="Previous month">‹</button><h3>${esc(fmt(date,{month:'long',year:'numeric'}))}</h3><button type="button" class="outline" id="next-month" aria-label="Next month">›</button></div><div class="calendar-grid">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<div class="weekday">${d}</div>`).join('')}${cells.join('')}</div><div class="calendar-options">${(groups[selected]||[]).map(s=>`<div class="slot">${dayTile(s)}<div class="votes">${['yes','maybe','no'].map(v=>voteButton(s,v,votes,disabled)).join('')}</div></div>`).join('')||'<p class="empty-state">Choose a highlighted date to vote.</p>'}</div>`;
}
async function guest(id,preview=false){
 const k='reply:'+id;
 let key=preview?null:store.get(k),p=await openPoll('/api/polls/'+id,key),votes={...p.own?.votes},name=p.own?.name||'';
 let {note,suggestion}=unpackReply(p.own?.note),priorNoMatch=false;
 const slots=ordered(p);let view='table',month=dayKey(slots[0].start).slice(0,7),selected=dayKey(slots[0].start),queued=false,saving=false,dirty=false,saveTimer=null;
 if(!preview)savePlan(id,p.title,null,'guest');document.body.dataset.theme=p.theme;
 const status=t=>{const el=$('#success');if(el)el.textContent=t};
 function progress(){const n=slots.filter(s=>votes[s.id]).length;const el=$('#response-count');if(el)el.textContent=n+' of '+slots.length+' dates answered';}
 async function sync(){
   if(preview||closed(p))return;
   if(!name.trim()){status('Add your name to save your choices.');return}
   if(!Object.keys(votes).length&&!note.trim()&&!suggestion&&!p.own)return;
   if(saving){queued=true;return}
   if(!key){key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+','-').replaceAll('/','_');store.set(k,key)}
   let wireNote;
   try{wireNote=packReply(note,suggestion)}catch(e){dirty=true;status('Not saved.');$('#error').textContent=e.message;if($('#retry'))$('#retry').hidden=false;return}
   saving=true;queued=false;dirty=false;status('Saving…');
   const snapshot={name:name.trim(),note:wireNote,votes:{...votes},partial:true};
   const saved=unpackReply(wireNote);
   try{const r=await api('/api/polls/'+id+'/reply','POST',snapshot,key);key=r.key;store.set(k,key);p.own=snapshot;status(slots.every(slot=>snapshot.votes[slot.id])?'✓ All dates saved. You’re all set!':'✓ Saved automatically');if($('#retry'))$('#retry').hidden=true;if($('#note-status')&&saved.note===note.trim()&&note.trim())$('#note-status').textContent='Message saved.';if(sameSuggestion(saved.suggestion,suggestion))showSuggestionState(saved.suggestion);if($('#error'))$('#error').textContent='';}
   catch(e){dirty=true;status('Not saved. Try again.');if($('#retry'))$('#retry').hidden=false;if($('#error'))$('#error').textContent=e.message;if($('#suggestion-status')&&suggestion)$('#suggestion-status').textContent='Not saved yet. Please try again.'}
   finally{saving=false;if(queued){queued=false;sync()}}
 }
 function schedule(){dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(sync,350)}
 function showSuggestionState(saved){
   const el=$('#suggestion-status'), remove=$('#remove-suggestion');
   if(el)el.textContent=saved?'✓ Suggested date saved. '+p.name+' can see it.':'';
   if(remove)remove.hidden=!saved;
 }
 function updateSuggestionPrompt(){
   const match=noMatch(slots,votes),detail=$('#suggestion-details'),intro=$('#suggestion-intro');
   if(!detail||!intro)return;
   intro.textContent=match?'None of these times quite work? Pick another time that suits you.':'If these times don’t suit you, suggest a different date and time.';
   if(match&&!priorNoMatch&&!closed(p)&&!preview)detail.open=true;
   priorNoMatch=match;
 }
 function suggestionPanel(isClosed){
   const saved=unpackReply(p.own?.note).suggestion;
   return `<details id="suggestion-details" class="optional-note suggestion-panel" ${suggestion||noMatch(slots,votes)?'open':''}><summary>Suggest another date &amp; time</summary><div class="optional-note-body"><p id="suggestion-intro" class="muted"></p><div class="row date-fields"><div class="field"><label for="suggest-start">Starts</label><input id="suggest-start" type="datetime-local" value="${suggestion?local(new Date(suggestion.start)):''}" ${isClosed?'disabled':''}></div><div class="field"><label for="suggest-end">Ends</label><input id="suggest-end" type="datetime-local" value="${suggestion?local(new Date(suggestion.end)):''}" ${isClosed?'disabled':''}></div></div><p class="hint">Times are shown in ${esc(zone)}. No message needed.</p>${isClosed?'':`<div class="row"><button id="send-suggestion" type="button" class="primary">Send suggestion</button><button id="remove-suggestion" type="button" class="outline" ${saved?'':'hidden'}>Remove suggestion</button></div>`}<p id="suggestion-status" class="muted" role="status">${saved?'✓ Suggested date saved. '+esc(p.name)+' can see it.':isClosed?(preview?'Guest preview only.':'Voting is closed.'):''}</p></div></details>`;
 }
 function bindSuggestion(){
   const start=$('#suggest-start'),end=$('#suggest-end');
   if(!start)return;
   start.onchange=()=>{const s=new Date(start.value);if(Number.isFinite(+s)&&(!end.value||new Date(end.value)<=s))end.value=local(new Date(+s+2*3600000))};
   if($('#send-suggestion'))$('#send-suggestion').onclick=()=>{
     if(closed(p))return;
     if(!name.trim()){$('#guestname').focus();status('Add your name first.');return}
     try{
       const next=validateSuggestion(start.value,end.value);
       packReply(note,next);
       suggestion=next;
       $('#suggestion-status').textContent='Saving suggestion…';
       clearTimeout(saveTimer);sync();
     }catch(e){$('#suggestion-status').textContent=e.message}
   };
   if($('#remove-suggestion'))$('#remove-suggestion').onclick=()=>{
     if(closed(p))return;
     suggestion=null;start.value='';end.value='';
     $('#suggestion-status').textContent='Removing suggestion…';clearTimeout(saveTimer);sync();
   };
   updateSuggestionPrompt();
 }
 function drawVotes(){
   const box=$('#vote-area');if(!box)return;box.innerHTML=view==='table'?votesTable(slots,votes,preview||closed(p)):calendarView(slots,votes,month,selected,preview||closed(p));progress();
   box.querySelectorAll('.vote-button').forEach(b=>b.onclick=()=>{if(preview||closed(p))return;if(!name.trim()){$('#guestname').focus();status('Add your name first, then choose your dates.');return}votes[b.dataset.id]=b.dataset.v;drawVotes();schedule()});
   updateSuggestionPrompt();
   box.querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>{selected=b.dataset.date;drawVotes()});
   const shift=step=>{const d=new Date(month+'-01T12:00:00');d.setMonth(d.getMonth()+step);month=dayKey(d).slice(0,7);selected=slots.map(s=>dayKey(s.start)).find(k=>k.startsWith(month))||'';drawVotes()};
   if($('#prev-month'))$('#prev-month').onclick=()=>shift(-1);if($('#next-month'))$('#next-month').onclick=()=>shift(1);
 }
 function render(){
   const isClosed=preview||closed(p);
   app.innerHTML=(preview?`<section class="panel"><div class="row"><strong>Guest preview</strong><a href="${esc(invitationPath(id))}" class="button outline">Back to your dashboard</a></div><p class="muted">This is how your invitation looks to your guest. You can’t submit a reply in preview mode.</p></section>`:'')+header(p,'You’re invited')+(p.confirmed?confirmed(p):`<section class="panel poll-panel"><div class="poll-head"><div><h2>When are you free?</h2><p class="muted">${preview?'This is what your guest will see.':isClosed?'Voting has closed. Your saved choices are below.':'Pick the times that work for you. Your votes save automatically.'}</p></div><div class="switch"><button type="button" data-view="table" aria-pressed="${view==='table'}">▤ Table</button><button type="button" data-view="calendar" aria-pressed="${view==='calendar'}">▦ Calendar</button></div></div><div class="guest-ident"><div><strong>Your RSVP</strong><p class="muted">Your votes and message are only visible to ${esc(p.name)}.</p></div><div><label for="guestname">Your name</label><input id="guestname" autocomplete="given-name" maxlength="60" value="${esc(name)}" placeholder="Add your name" ${isClosed?'disabled':''}></div></div><p class="muted">Time zone: ${esc(zone)}</p><div id="vote-area"></div><div class="save-line"><span id="success" role="status">${p.own?(slots.every(slot=>p.own.votes[slot.id])?'✓ All dates saved. You’re all set!':'✓ Saved response'):isClosed?(preview?'Read-only preview.':'Voting is closed.'):'Add your name first.'}</span><span class="muted" id="response-count"></span></div><div id="error" class="error" role="alert"></div>${isClosed?'':'<button type="button" class="outline small" id="retry" hidden>Retry saving</button>'}</section>${suggestionPanel(isClosed)}<details class="optional-note"><summary>${note?'View or edit your note':'Add a note (optional)'}</summary><div class="optional-note-body"><div class="field"><label for="note">Message to ${esc(p.name)} (optional)</label><textarea id="note" maxlength="500" placeholder="Only if you feel like it" ${isClosed?'disabled':''}>${esc(note)}</textarea></div><button id="send-note" class="outline" ${isClosed?'disabled':''}>Save note</button> <span class="muted" id="note-status" role="status"></span></div></details>`);
   if(p.confirmed){calendarBind(p,p.slots.find(s=>s.id===p.confirmed));return}
   document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',x===b));drawVotes()});
   $('#guestname').oninput=e=>{name=e.target.value;status(name.trim()?'Ready to vote.':'Add your name first.')};
   $('#guestname').onchange=()=>{if(p.own||Object.keys(votes).length||note.trim()||suggestion)schedule()};
   $('#note').oninput=e=>{note=e.target.value;$('#note-status').textContent='Unsaved message'};
   $('#send-note').onclick=async()=>{if(!name.trim()){$('#guestname').focus();status('Add your name first.');return}if(!note.trim()&&!Object.keys(votes).length&&!suggestion&&!p.own){$('#note-status').textContent='Write a message first.';return}if(saving){queued=true;$('#note-status').textContent='Saving message…';return}await sync();$('#note-status').textContent=dirty?'Message not saved yet.':'Message saved.'};
   if($('#retry'))$('#retry').onclick=()=>{if(!name.trim())$('#guestname').focus();sync()};
   bindSuggestion();drawVotes();
 }
 render();
 setInterval(async()=>{try{const fresh=await api('/api/polls/'+id,'GET',null,key);const change=fresh.confirmed!==p.confirmed||fresh.deadline!==p.deadline||fresh.votingClosed!==p.votingClosed;p=fresh;if(change){if(p.confirmed||p.votingClosed){votes={...p.own?.votes};name=p.own?.name||name;({note,suggestion}=unpackReply(p.own?.note));}render()}}catch{}},5000);
}
async function dashboard(id,key){
 const k='host:'+id;let p=await openPoll('/api/polls/'+id+'/host',key);
 store.set(k,key);savePlan(id,p.title,key,'host');const remembered=storedHostKey(id,k=>store.get(k))===key;
 if(remembered&&(location.pathname!==invitationPath(id)||location.search||location.hash))history.replaceState(null,'',invitationPath(id));
 document.body.dataset.theme=p.theme;
 const invite=location.origin+invitationPath(id),hostlink=location.origin+'/host/'+id+'#'+key;
 let updating=false;
 function render(){
   const replies=p.replies.map(r=>({...r,...unpackReply(r.note)})),suggestions=replies.filter(r=>r.suggestion);
   const slots=ordered(p),scores=slots.map(s=>{const v={yes:0,maybe:0,no:0};p.replies.forEach(r=>{if(r.votes[s.id] in v)v[r.votes[s.id]]++});return {s,v}}).sort((a,b)=>b.v.yes-a.v.yes||b.v.maybe-a.v.maybe||a.v.no-b.v.no||a.s.start.localeCompare(b.s.start));
   app.innerHTML=`<div class="invite-grid">${header(p,'Your invitation')}<section class="panel"><h2>Share your invitation</h2><p>${remembered?"One link for both of you. This browser remembers that you’re the host; your guest sees the RSVP page.":"This browser couldn’t remember your host access. Use the private recovery link below to manage this invitation later."}</p><div class="row"><button class="primary" id="invite">Copy invitation link</button><button id="share" class="outline">Share</button></div><a class="text-btn" href="${esc(invite+'?preview=1')}" target="_blank" rel="noopener">Preview guest page</a>${remembered?'':'<div class="divider"></div><p class="hint">Keep your recovery link somewhere safe. Don’t share it with your guest.</p>'}</section></div>`+confirmed(p)+`<section class="panel"><div class="poll-head"><div><h2>Live availability</h2><p>Your replies update automatically.</p></div><span class="badge">${p.replies.length} ${p.replies.length===1?'reply':'replies'}</span></div><div class="matrix"><table><thead><tr><th>Guest</th>${slots.map(s=>`<th>${esc(fmt(s.start,{weekday:'short',month:'short',day:'numeric'}))}<br><span class="muted">${esc(timeRange(s))}</span></th>`).join('')}</tr></thead><tbody>${p.replies.map(r=>`<tr><td>${esc(r.name)}</td>${slots.map(s=>{const v=r.votes[s.id];return `<td class="${labels[v]?v:''}">${labels[v]?stateIcon[v]+' '+labels[v]:'Not yet'}</td>`}).join('')}</tr>`).join('')||`<tr><td colspan="${slots.length+1}">Waiting for your first reply.</td></tr>`}</tbody></table></div></section><section class="panel"><h2>Suggested alternatives</h2>${suggestions.length?suggestions.map(r=>`<div class="slot"><div class="row"><div>${dayTile(r.suggestion)}<p class="hint">Suggested by ${esc(r.name)}</p></div><button type="button" class="outline small fixed copy-suggestion" data-suggestion="${esc(label(r.suggestion))}">Copy time</button></div></div>`).join(''):'<p class="muted">If your dates don’t work for a guest, their suggested times will appear here.</p>'}</section><section class="panel"><h2>Find your date</h2><p class="muted">Ranked by the most Yes votes, then Maybe votes.</p>${scores.map(({s,v},i)=>`<div class="slot"><div class="row">${dayTile(s)}${i===0&&v.yes+v.maybe>0?'<span class="badge fixed">Best match</span>':''}</div><div class="score"><span class="yes">${v.yes} Yes</span><span class="maybe">${v.maybe} Maybe</span><span class="no">${v.no} No</span><span>${p.replies.length-v.yes-v.maybe-v.no} Pending</span></div><button class="small ${p.confirmed===s.id?'':'primary'} choose" data-slot="${s.id}" ${p.confirmed===s.id?'disabled':''}>${p.confirmed===s.id?'✓ Confirmed':'Confirm this date ♥'}</button></div>`).join('')}${p.confirmed?'<button id="reopen" class="outline">Reopen voting</button>':''}<div id="error" class="error" role="alert"></div></section><section class="panel"><h2 class="note-heading"><span>♡</span> Messages</h2>${replies.filter(r=>r.note).map(r=>`<div class="slot"><h3>${esc(r.name)}</h3><p>${esc(r.note)}</p></div>`).join('')||'<p>No messages yet.</p>'}</section><section class="panel"><h2>Invitation settings</h2><div class="field"><label for="edit-deadline">Reply deadline</label><input id="edit-deadline" type="datetime-local" value="${p.deadline?local(new Date(p.deadline)):''}"></div><div class="row"><button id="save-deadline" class="outline">Save deadline</button><button id="clear-deadline" class="outline">Remove deadline</button></div><div class="divider"></div><details class="optional-note" ${remembered?'':'open'}><summary>Host access on another device</summary><div class="optional-note-body"><p>Only needed if you change devices, browsers or clear your browser data.</p><button type="button" id="hostlink" class="small outline">Copy private recovery link</button><p class="hint">Keep this private. It provides host access; share only the invitation link.</p></div></details><button id="delete-plan" class="text-btn">Delete invitation</button></section>`;
   document.querySelectorAll('.copy-suggestion').forEach(b=>b.onclick=()=>copy(b.dataset.suggestion,b));
   $('#invite').onclick=e=>copy(invite,e.currentTarget);$('#hostlink').onclick=e=>copy(hostlink,e.currentTarget);
   $('#delete-plan').onclick=async()=>{if(!confirm('Delete this invitation and all replies? This cannot be undone.'))return;try{await api('/api/polls/'+id+'/host','DELETE',null,key);const plans=JSON.parse(store.get('saved-plans')||'[]').filter(x=>x.id!==id);store.set('saved-plans',JSON.stringify(plans));store.set(k,'');location.href='/'}catch(e){error(e)}};
   $('#share').onclick=async()=>{const msg=`${p.title}\n${p.message||'When are you free?'}\n${invite}`;if(navigator.share){try{await navigator.share({title:p.title,text:p.message||'When are you free?',url:invite})}catch(err){if(err.name!=='AbortError')copy(msg,$('#share'))}}else copy(msg,$('#share'))};
   async function set(endpoint,data){updating=true;try{await api('/api/polls/'+id+'/'+endpoint,'POST',data,key);p=await api('/api/polls/'+id+'/host','GET',null,key);render()}catch(e){error(e)}finally{updating=false}}
   document.querySelectorAll('.choose').forEach(b=>b.onclick=()=>{if(confirm('Confirm this date and close voting? Your guests will see the final plan.'))set('confirm',{slot:b.dataset.slot})});
   $('#reopen')?.addEventListener('click',()=>set('confirm',{slot:null}));
   $('#save-deadline').onclick=()=>{const x=$('#edit-deadline').value;set('deadline',{deadline:x?new Date(x).toISOString():null})};
   $('#clear-deadline').onclick=()=>set('deadline',{deadline:null});
   if(p.confirmed)calendarBind(p,p.slots.find(s=>s.id===p.confirmed));
 }
 render();setInterval(async()=>{if(updating||document.activeElement?.id==='edit-deadline')return;try{const next=await api('/api/polls/'+id+'/host','GET',null,key);if(JSON.stringify(next)!==JSON.stringify(p)){p=next;render()}}catch{}},5000);
}
(async()=>{try{
 const access=resolveAccess(location,k=>store.get(k));
 if(access.mode==='host'){
   try{await dashboard(access.id,access.key)}
   catch(e){
     // A rejected remembered credential must never grant host access. An
     // explicitly opened recovery link gets its own error instead.
     if(!access.legacy&&[401,403].includes(e.status)){forgetHost(access.id);await guest(access.id)}
     else throw e;
   }
 }else if(access.mode==='guest')await guest(access.id,access.preview);
 else create();
}catch(e){error(e)}})();
