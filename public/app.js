'use strict';
const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = { Konzert: '🎸', Sport: '⚽', Dart: '🎯', Kneipe: '🍺', Kegeln: '🎳', Radfahren: '🚴', Billard: '🎱', Sonstiges: '✨', Kicker: '⚽', Poker: '🃏', Karten: '🃏', Heimspiel: '🏟️', 'Auswärtsspiel': '🚌', Stammtisch: '🍻', Padel: '🎾', Tennis: '🎾', Match: '🎾', Turnier: '🏆', Training: '💪', Grillen: '🍖', Ausflug: '🚗', Kino: '🎬', Essen: '🍽️', Fußball: '⚽' };
const ic = c => ICON[c] || '✨';
const fmt = d => new Date(d).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtD = d => new Date(d).toLocaleDateString('de-DE');
const api = async (p, o = {}) => { const r = await fetch('api/' + p, { headers: { 'Content-Type': 'application/json' }, ...o, body: o.body && typeof o.body !== 'string' && !(o.body instanceof Blob) ? JSON.stringify(o.body) : o.body });
  if (r.status === 401 && p !== 'login') { showLogin(); throw new Error('login'); }
  const d = r.status === 204 ? null : await r.json(); if (!r.ok) { alert('❌ ' + (d?.error || r.status)); throw new Error(d?.error); } return d; };
const formData = f => Object.fromEntries(new FormData(f));
let ME = null;
const RG = () => ME?.ranking_game || 'Dart';
const VIEWS = { start: '🏠 Start', events: '📅 Events', dart: '🎯 Dart', spiele: '🎱 Ergebnisse', medien: '📸 Medien', posts: '📰 News & Ideen', konto: '👤 Konto' };

function showLogin() {
  ME = null; $('#nav').hidden = true; $('#bgt').hidden = true; $('#bgimg').classList.remove('on'); document.body.classList.remove('has-bg'); $('#who').textContent = '';
  app.innerHTML = `<div class="card center"><h2>🔐 Anmelden</h2><form id="lf"><input name="name" placeholder="Name" required autocomplete="username">
  <input name="password" type="password" placeholder="Passwort" required autocomplete="current-password"><button>Anmelden</button></form>
  <p class="mut">Noch kein Passwort? <a href="setup">Ersteinrichtung</a></p></div>`;
  $('#lf').onsubmit = async e => { e.preventDefault(); await api('login', { method: 'POST', body: formData(e.target) }); init(); };
}
async function init() {
  try { ME = await api('me'); } catch { return; }
  $('#who').innerHTML = `👋 ${esc(ME.name)} <button class="sec" id="lo">Abmelden</button>`;
  $('#lo').onclick = async () => { await api('logout', { method: 'POST' }); showLogin(); };
  VIEWS.dart = ic(RG()) + ' ' + RG(); if (!ME.games.some(g => g !== RG())) delete VIEWS.spiele;
  $('#nav').hidden = false; $('#nav').innerHTML = Object.entries(VIEWS).map(([k, v]) => { const [ic, ...t] = v.split(" "); return `<button data-v="${k}"><span class="ic">${ic}</span><span>${t.join(" ")}</span></button>`; }).join('');
  $('#nav').onclick = e => { const b = e.target.closest("button"); if (b?.dataset.v) location.hash = b.dataset.v; };
  setBackground();
  route();
}
window.onhashchange = () => ME && route();
function route() { const v = location.hash.slice(1) || 'start'; document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); (R[v] || R.start)(); }
const memberOpts = (sel = '') => ME.members.map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
const mediaTile = m => {
  const src = 'file/' + m.id, cap = `<figcaption><span>${esc(m.name)}</span><button class="del" data-delmedia="${m.id}">x</button></figcaption>`;
  if (m.mime.startsWith('image/')) return `<figure><img loading="lazy" src="${src}" alt="${esc(m.name)}" data-light="${src}">${cap}</figure>`;
  if (m.mime.startsWith('video/')) return `<figure><video preload="metadata" src="${src}#t=0.5" data-lightv="${src}"></video>${cap}</figure>`;
  return `<figure><a class="pdf" href="${src}" target="_blank" rel="noopener">📄</a>${cap}</figure>`;
};
app.onclick = async e => {
  const t = e.target;
  if (t.dataset.light) { $('#lightbox').innerHTML = `<img src="${t.dataset.light}">`; $('#lightbox').classList.add('on'); }
  if (t.dataset.lightv) { $('#lightbox').innerHTML = `<video controls autoplay src="${t.dataset.lightv}" onclick="event.stopPropagation()"></video>`; $('#lightbox').classList.add('on'); }
  if (t.dataset.delmedia && confirm('Datei löschen?')) { await api('media/' + t.dataset.delmedia, { method: 'DELETE' }); route(); }
};

const R = {
  async start() {
    const [today, events, rank, posts] = await Promise.all([api('today'), api('events'), api('ranking'), api('posts')]);
    const now = new Date().toISOString().slice(0, 16), next = events.filter(e => e.date >= now).reverse().slice(0, 3);
    app.innerHTML = `<div class="grid">
    <div class="card"><h2>💬 Spruch des Tages</h2><p class="quote">„${esc(today.quote)}“</p></div>
    <div class="card"><h2>🖼️ Bild des Tages</h2>${today.image ? `<img class="potd" src="file/${today.image.id}" alt="${esc(today.image.name)}" data-light="file/${today.image.id}">` : '<p class="mut">Noch keine Bilder hochgeladen.</p>'}</div>
    <div class="card"><h2>📅 Nächste Events</h2><ul>${next.map(e => `<li>${ic(e.category)} <b>${esc(e.title)}</b><br><span class="mut">${fmt(e.date)} · ${esc(e.place)} · ✅ ${e.yes}</span></li>`).join('') || '<li class="mut">Nichts geplant.</li>'}</ul></div>
    <div class="card"><h2>🏆 ${esc(RG())} – ewige Rangliste</h2><ol>${rank.filter(r => r.member).slice(0, 3).map(r => `<li>${esc(r.name)} – ${r.wins} Siege (${r.quote} %)</li>`).join('') || '<li class="mut">Noch keine Spiele.</li>'}</ol></div>
    <div class="card"><h2>📰 Neuestes</h2><ul>${posts.slice(0, 3).map(p => `<li>${p.type === 'idee' ? '💡' : '📰'} <b>${esc(p.title)}</b> <span class="mut">${esc(p.author || '')}</span></li>`).join('') || '<li class="mut">Noch nichts.</li>'}</ul></div>
    </div>`;
  },
  async events() {
    const events = await api('events'), now = new Date().toISOString().slice(0, 16);
    const linkList = e => (e.links || '').split('\n').filter(Boolean).map(l => { let h = l; try { h = new URL(l).hostname.replace(/^www\./, ''); } catch {} return `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(h)}</a>`; }).join(' · ');
    const item = e => `<li class="ev">${e.image_id ? `<img class="evimg" loading="lazy" src="file/${e.image_id}" alt="" data-light="file/${e.image_id}">` : ''}
      <div class="row"><span>${ic(e.category)} <b>${esc(e.title)}</b> <span class="tag">${esc(e.category)}</span></span></div>
      <span class="mut">📅 ${fmt(e.date)}${e.place ? ' · 📍 ' + esc(e.place) : ''}${e.media ? ' · 📸 ' + e.media : ''}${e.author ? ' · von ' + esc(e.author) : ''}</span>
      ${e.description ? `<p>${esc(e.description).replace(/\n/g, '<br>')}</p>` : ''}${e.links ? `<p class="links">${linkList(e)}</p>` : ''}
      <div class="vote"><span class="mut">Bist du dabei?</span><button class="${e.mine === 'ja' ? '' : 'sec'}" data-rsvp="${e.id}" data-s="ja">👍 Dabei</button><button class="${e.mine === 'nein' ? 'no' : 'sec'}" data-rsvp="${e.id}" data-s="nein">👎 Nicht dabei</button></div>
      <p class="mut">✅ ${e.yes ? esc(e.going) : 'Noch keine Zusagen'}</p>
      <span class="form-actions"><button class="sec" data-inv="${e.invite}">🔗 Einladen</button><a class="btnlink sec" href="api/events/${e.id}/ics" title="In den Kalender">📆</a><button class="sec" data-rs="${e.id}">👥 ${e.yes}</button><button class="sec" data-edit="${e.id}">✏️</button><button class="del" data-del="${e.id}">x</button></span>
      <div id="rs${e.id}"></div></li>`;
    app.innerHTML = `<div class="grid"><div class="card"><h2>➕ Neues Event</h2>${evForm()}</div>
    <div class="card"><h2>📅 Kommende Events</h2><ul>${events.filter(e => e.date >= now).reverse().map(item).join('') || '<li class="mut">Nichts geplant.</li>'}</ul></div></div>
    <div class="card"><h2>🕰️ Vergangene Events</h2><ul>${events.filter(e => e.date < now).map(item).join('') || '<li class="mut">Noch keine.</li>'}</ul></div>`;
    const bind = (f, ev) => f.onsubmit = async x => { x.preventDefault(); const d = formData(f), file = f.bild.files[0]; delete d.bild;
      d.image_id = f.nobild?.checked ? null : ev?.image_id || null; const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = '⏳ Speichern …';
      try { let id = ev?.id;
        if (id) await api('events/' + id, { method: 'PUT', body: d }); else id = (await api('events', { method: 'POST', body: d })).id;
        if (file) { const m = await api(`media?name=${encodeURIComponent(file.name)}&event=${id}`, { method: 'PUT', body: file, headers: { 'Content-Type': 'application/octet-stream' } });
          await api('events/' + id, { method: 'PUT', body: { ...d, image_id: m.id } }); }
        route(); } catch { btn.disabled = false; btn.textContent = 'Erneut versuchen'; } };
    bind($('#evf'));
    app.querySelectorAll('[data-rsvp]').forEach(b => b.onclick = async () => { const ev = events.find(x => x.id == b.dataset.rsvp);
      if (ev.mine === b.dataset.s) await api(`events/${ev.id}/rsvp`, { method: 'DELETE' }); else await api(`events/${ev.id}/rsvp`, { method: 'POST', body: { status: b.dataset.s } }); route(); });
    app.querySelectorAll('[data-inv]').forEach(b => b.onclick = async () => { const link = new URL('e/' + b.dataset.inv, document.baseURI).href;
      if (navigator.share) { try { await navigator.share({ title: 'Einladung', url: link }); return; } catch {} }
      try { await navigator.clipboard.writeText(link); b.textContent = '✅ Kopiert'; } catch { prompt('Einladungslink:', link); } });
    app.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => { const l = await api(`events/${b.dataset.rs}/rsvps`), ev = events.find(x => x.id == b.dataset.rs);
      $('#rs' + b.dataset.rs).innerHTML = `<ul>${l.map(r => `<li class="${r.status}">${r.status === 'ja' ? '👍' : '👎'} ${esc(r.name)}${r.comment ? ' – ' + esc(r.comment) : ''}</li>`).join('') || '<li class="mut">Noch keine Antworten.</li>'}</ul>
      <button class="sec" data-newinv="${ev.id}">♻️ Neuen Link erzeugen (alter wird ungültig)</button>`;
      $(`[data-newinv="${ev.id}"]`).onclick = async () => { if (confirm('Alten Einladungslink ungültig machen?')) { await api(`events/${ev.id}/invite`, { method: 'POST' }); route(); } }; });
    app.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { const ev = events.find(x => x.id == b.dataset.edit), box = $('#rs' + ev.id);
      box.innerHTML = evForm(ev); bind(box.querySelector('form'), ev); });
    app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (confirm('Event löschen? Zu- und Absagen gehen verloren.')) { await api('events/' + b.dataset.del, { method: 'DELETE' }); route(); } });
  },
  async dart() {
    const [rank, games] = await Promise.all([api('ranking'), api('games')]), dart = games.filter(g => g.game === RG());
    const tbl = l => `<div class="tw"><table><tr><th>#</th><th>Name</th><th>Siege</th><th>Spiele</th><th>Quote</th><th>Serie</th><th>Form</th></tr>${l.map((r, i) => `<tr><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td>${esc(r.name)}</td><td>${r.wins}</td><td>${r.games}</td><td>${r.quote} %</td>
      <td>${r.streak > 0 ? '🔥 ' + r.streak + ' S' : r.streak < 0 ? -r.streak + ' N' : '–'}</td><td>${r.form.map(f => f === 'S' ? '🟢' : '🔴').join('')}</td></tr>`).join('')}</table></div>`;
    app.innerHTML = `<div class="card"><h2>🏆 Ewige ${esc(RG())}-Rangliste</h2>${rank.some(r => r.member) ? tbl(rank.filter(r => r.member)) : '<p class="mut">Noch keine Spiele eingetragen.</p>'}
    ${rank.some(r => !r.member) ? `<h3 class="mut">Gäste</h3>${tbl(rank.filter(r => !r.member))}` : ''}</div>
    <div class="grid"><div class="card"><h2>➕ ${esc(RG())} eintragen</h2>${gameForm(RG())}</div>
    <div class="card"><h2>🎯 Letzte Spiele</h2><ul>${dart.slice(0, 30).map(gameItem).join('') || '<li class="mut">Noch keine.</li>'}</ul></div></div>`;
    bindGame();
  },
  async spiele() {
    const games = (await api('games')).filter(g => g.game !== RG());
    app.innerHTML = `<div class="grid"><div class="card"><h2>➕ Ergebnis eintragen</h2>${gameForm()}</div>
    <div class="card"><h2>🎱 Weitere Ergebnisse</h2><ul>${games.map(gameItem).join('') || '<li class="mut">Noch keine.</li>'}</ul></div></div>`;
    bindGame();
  },
  async medien() {
    const [media, events] = await Promise.all([api('media'), api('events')]);
    const groups = [...events.filter(e => media.some(m => m.event_id === e.id)).map(e => [ic(e.category) + ' ' + e.title + ' · ' + fmtD(e.date), media.filter(m => m.event_id === e.id)]), ['🗂️ Ohne Event', media.filter(m => !m.event_id)]].filter(g => g[1].length);
    app.innerHTML = `<div class="card"><h2>⬆️ Hochladen</h2><form id="uf"><input type="file" name="f" multiple required accept="image/*,video/mp4,video/quicktime,video/webm,application/pdf">
    <select name="event"><option value="">– ohne Event –</option>${events.map(e => `<option value="${e.id}">${ic(e.category)} ${esc(e.title)} (${fmtD(e.date)})</option>`).join('')}</select>
    <button>Hochladen</button><span id="up" class="mut"></span></form></div>
    ${groups.map(([t, l]) => `<div class="card"><h2>${esc(t)}</h2><div class="gal">${l.map(mediaTile).join('')}</div></div>`).join('') || '<div class="card mut">Noch keine Dateien.</div>'}`;
    $('#uf').onsubmit = async e => { e.preventDefault(); const files = [...e.target.f.files], ev = e.target.event.value;
      for (const [i, f] of files.entries()) { $('#up').textContent = `⏳ ${i + 1}/${files.length}: ${f.name}`;
        await api(`media?name=${encodeURIComponent(f.name)}&event=${ev}`, { method: 'PUT', body: f, headers: { 'Content-Type': 'application/octet-stream' } }); }
      route(); };
  },
  async posts() {
    const posts = await api('posts'), ideas = posts.filter(p => p.type === 'idee').sort((a, b) => b.votes - a.votes), news = posts.filter(p => p.type === 'news');
    const item = p => `<li><div class="row"><b>${esc(p.title)}</b><span class="form-actions">${p.type === 'idee' ? `<button class="${p.voted ? '' : 'sec'}" data-vote="${p.id}">👍 ${p.votes}</button>` : ''}<button class="del" data-dp="${p.id}">x</button></span></div>
      ${p.text ? `<p>${esc(p.text).replace(/\n/g, '<br>')}</p>` : ''}<span class="mut">${esc(p.author || '')} · ${fmtD(p.created + 'Z')}</span></li>`;
    app.innerHTML = `<div class="grid"><div class="card"><h2>✍️ Neuer Beitrag</h2><form id="pf"><select name="type"><option value="news">📰 Neuigkeit</option><option value="idee">💡 Idee fürs nächste Treffen</option></select>
    <input name="title" placeholder="Titel" required maxlength="150"><textarea name="text" placeholder="Text (optional)" rows="3"></textarea><button>Veröffentlichen</button></form>
    <h2 style="margin-top:1rem">💬 Eigener Spruch</h2><form id="qf"><input name="text" placeholder="Spruch für den Spruch des Tages" required maxlength="300"><button>Hinzufügen</button></form></div>
    <div class="card"><h2>💡 Ideen</h2><ul>${ideas.map(item).join('') || '<li class="mut">Noch keine Ideen.</li>'}</ul></div></div>
    <div class="card"><h2>📰 Neuigkeiten</h2><ul>${news.map(item).join('') || '<li class="mut">Noch keine Neuigkeiten.</li>'}</ul></div>`;
    $('#pf').onsubmit = async e => { e.preventDefault(); await api('posts', { method: 'POST', body: formData(e.target) }); route(); };
    $('#qf').onsubmit = async e => { e.preventDefault(); await api('quotes', { method: 'POST', body: formData(e.target) }); e.target.reset(); alert('✅ Spruch gespeichert'); };
    app.querySelectorAll('[data-vote]').forEach(b => b.onclick = async () => { await api(`posts/${b.dataset.vote}/vote`, { method: 'POST' }); route(); });
    app.querySelectorAll('[data-dp]').forEach(b => b.onclick = async () => { if (confirm('Beitrag löschen?')) { await api('posts/' + b.dataset.dp, { method: 'DELETE' }); route(); } });
  },
  konto() {
    app.innerHTML = `<div class="card center"><h2>👤 ${esc(ME.name)} – Passwort ändern</h2><form id="cf"><input name="old" type="password" placeholder="Altes Passwort" required autocomplete="current-password">
    <input name="password" type="password" placeholder="Neues Passwort (mind. 8 Zeichen)" minlength="8" required autocomplete="new-password"><button>Ändern</button></form></div>`;
    $('#cf').onsubmit = async e => { e.preventDefault(); await api('me', { method: 'POST', body: formData(e.target) }); e.target.reset(); alert('✅ Passwort geändert'); };
  },
};
function evForm(e = {}) {
  return `<form ${e.id ? '' : 'id="evf"'}><select name="category">${ME.categories.map(c => `<option value="${c}" ${c === e.category ? 'selected' : ''}>${ic(c)} ${c}</option>`).join('')}</select>
  <input name="title" placeholder="Titel, z. B. KSC gegen Schalke" required maxlength="120" value="${esc(e.title)}">
  <label class="mut">📅 Datum und Uhrzeit<input name="date" type="datetime-local" required value="${esc(e.date)}"></label>
  <input name="place" placeholder="📍 Ort" maxlength="120" value="${esc(e.place)}">
  <textarea name="description" placeholder="📝 Beschreibung, Treffpunkt, Kosten …" rows="3">${esc(e.description)}</textarea>
  <textarea name="links" placeholder="🔗 Links, einer pro Zeile (Tickets, Spielplan, Karte …)" rows="2">${esc(e.links)}</textarea>
  <label class="mut">🖼️ ${e.image_id ? 'Bild ersetzen' : 'Bild (optional)'}<input name="bild" type="file" accept="image/*"></label>
  ${e.image_id ? '<label class="mut"><input type="checkbox" name="nobild" style="min-height:auto"> Bild entfernen</label>' : ''}
  <button>${e.id ? 'Speichern' : 'Anlegen'}</button></form>`;
}
function gameForm(game) {
  const today = new Date().toISOString().slice(0, 10);
  return `<form id="gf">${game ? `<input type="hidden" name="game" value="${game}">` : `<select name="game">${ME.games.filter(g => g !== RG()).map(g => `<option>${g}</option>`).join('')}</select>`}
  <input name="player1" list="ml" placeholder="Spieler 1" required value="${esc(ME.name)}"><input name="player2" list="ml" placeholder="Spieler 2 (Mitglied oder Gast)" required>
  <datalist id="ml">${memberOpts()}</datalist><select name="winner" required><option value="">Sieger wählen …</option></select>
  <input name="result" placeholder="Ergebnis, z. B. 3:1 Legs" maxlength="30"><input name="played" type="date" value="${today}"><button>Eintragen</button></form>`;
}
function bindGame() {
  const f = $('#gf'), upd = () => { const a = f.player1.value.trim(), b = f.player2.value.trim(), w = f.winner.value;
    f.winner.innerHTML = '<option value="">Sieger wählen …</option>' + [a, b].filter(Boolean).map(n => `<option ${n === w ? 'selected' : ''}>${esc(n)}</option>`).join(''); };
  f.player1.oninput = f.player2.oninput = upd; upd();
  f.onsubmit = async e => { e.preventDefault(); await api('games', { method: 'POST', body: formData(f) }); route(); };
  app.querySelectorAll('[data-dg]').forEach(b => b.onclick = async () => { if (confirm('Spiel löschen?')) { await api('games/' + b.dataset.dg, { method: 'DELETE' }); route(); } });
}
const gameItem = g => `<li><div class="row"><span>${ic(g.game)} <b>${esc(g.winner)}</b> schlägt ${esc(g.winner === g.player1 ? g.player2 : g.player1)} ${esc(g.result)}</span><button class="del" data-dg="${g.id}">x</button></div><span class="mut">${fmtD(g.played)}${g.author ? ' · eingetragen von ' + esc(g.author) : ''}</span></li>`;
init();

// Hintergrund: Bild des Tages unscharf hinter der Seite
async function setBackground() {
  const el = $('#bgimg'), btn = $('#bgt'), on = localStorage.getItem('bg') !== 'aus';
  btn.hidden = false; btn.style.opacity = on ? 1 : .5;
  btn.onclick = () => { localStorage.setItem('bg', on ? 'aus' : 'an'); setBackground(); };
  if (!on) { el.classList.remove('on'); document.body.classList.remove('has-bg'); return; }
  try { const t = await api('today'); if (!t.image) return;
    const img = new Image(); img.onload = () => { el.style.backgroundImage = `url(file/${t.image.id})`; el.classList.add('on'); document.body.classList.add('has-bg'); };
    img.src = 'file/' + t.image.id; } catch {}
}
