const box=document.querySelector('#box'),t=location.pathname.split('/').filter(Boolean).pop()||'';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICON={Konzert:'🎸',Sport:'⚽',Dart:'🎯',Kneipe:'🍺',Kegeln:'🎳',Radfahren:'🚴',Billard:'🎱',Sonstiges:'✨'};
const fmt=d=>new Date(d).toLocaleString('de-DE',{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'});
async function load(){const r=await fetch('api/invite/'+encodeURIComponent(t));const e=await r.json();
 if(!r.ok){box.innerHTML=`<h2>😕 ${esc(e.error)}</h2>`;return;}
 const yes=e.rsvps.filter(x=>x.status==='ja');
 const lk=(e.links||'').split('\n').filter(Boolean).map(l=>{let h=l;try{h=new URL(l).hostname.replace(/^www\./,'')}catch{}return `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(h)}</a>`}).join(' · ');
 box.innerHTML=`${e.image?`<img class="evimg" src="api/invite/${encodeURIComponent(t)}/image" alt="">`:''}<h2>${ICON[e.category]||'✨'} Du bist eingeladen!</h2><h3 class="big">${esc(e.title)}</h3>
 <p>📅 ${fmt(e.date)}${e.place?`<br>📍 ${esc(e.place)}`:''}</p>${e.description?`<p>${esc(e.description).replace(/\n/g,'<br>')}</p>`:''}${lk?`<p class="links">${lk}</p>`:''}
 <p><a class="btnlink sec" href="api/invite/${encodeURIComponent(t)}/ics">📆 In meinen Kalender</a></p>
 <p class="mut">✅ Zusagen: ${yes.length?yes.map(x=>esc(x.name)).join(', '):'noch keine'}</p>
 <form id="f"><input name="name" placeholder="Dein Name" required maxlength="60" value="${esc(localStorage.getItem('gastname')||'')}">
 <textarea name="comment" placeholder="Kommentar (optional)" maxlength="300"></textarea>
 <div class="form-actions"><button name="status" value="ja">👍 Ich bin dabei</button><button class="sec" name="status" value="nein">👎 Leider nicht</button></div></form><p id="msg"></p>`;
 document.querySelector('#f').onsubmit=async ev=>{ev.preventDefault();const d=Object.fromEntries(new FormData(ev.target));d.status=ev.submitter.value;
  localStorage.setItem('gastname',d.name);
  const r=await fetch('api/invite/'+encodeURIComponent(t),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});
  if(r.ok){await load();document.querySelector('#msg').textContent=d.status==='ja'?'🎉 Danke, du bist eingetragen!':'👋 Schade, danke für die Rückmeldung.';}
  else document.querySelector('#msg').textContent='❌ '+(await r.json()).error;};}
load();
