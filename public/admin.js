'use strict';
const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (p, o = {}) => { const r = await fetch('api/' + p, { headers: { 'Content-Type': 'application/json' }, ...o, body: o.body ? JSON.stringify(o.body) : undefined });
  if (r.status === 401 && p !== 'login') { login(); throw new Error('login'); }
  const d = r.status === 204 ? null : await r.json(); if (!r.ok) { alert('❌ ' + (d?.error || r.status)); throw new Error(d?.error); } return d; };
const fd = f => Object.fromEntries(new FormData(f));
const THEMES = { gold: '🌙 Dunkel Gold', ksc: '💙 KSC Blau', kneipe: '🍺 Kneipe', stadion: '🏟️ Stadion', hell: '☀️ Hell' };
const full = p => location.origin + p;
const copy = async (txt, btn) => { try { await navigator.clipboard.writeText(txt); btn.textContent = '✅ Kopiert'; } catch { prompt('Link:', txt); } };

function login() {
  $('#who').innerHTML = '';
  app.innerHTML = `<div class="card center"><h2>🛠️ Admin-Anmeldung</h2><form id="lf"><input name="password" type="password" placeholder="Admin-Passwort" required autofocus autocomplete="current-password"><button>Anmelden</button></form></div>`;
  $('#lf').onsubmit = async e => { e.preventDefault(); await api('login', { method: 'POST', body: fd(e.target) }); show(); };
}
function groupForm(g = {}) {
  return `<form data-gid="${g.id || ''}">
  <div class="grid2"><label class="mut">Pfad (Adresse /…)<input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,30}" placeholder="z. B. colts" value="${esc(g.slug)}"></label>
  <label class="mut">Name<input name="name" required maxlength="60" placeholder="z. B. Rauchende Colts" value="${esc(g.name)}"></label>
  <label class="mut">Emoji<input name="emoji" maxlength="8" placeholder="🤠" value="${esc(g.emoji || '')}"></label>
  <label class="mut">Standard-Theme<select name="theme">${Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${k === g.theme ? 'selected' : ''}>${v}</option>`).join('')}</select></label></div>
  <label class="mut">Event-Kategorien (Komma-getrennt)<input name="categories" required value="${esc((g.categories || ['Kneipe', 'Sonstiges']).join(', '))}"></label>
  <label class="mut">Spiele für Ergebnisse (Komma-getrennt)<input name="games" value="${esc((g.games || ['Dart']).join(', '))}"></label>
  <label class="mut">Spiel mit ewiger Rangliste<input name="ranking_game" value="${esc(g.ranking_game || 'Dart')}"></label>
  <label class="mut">${g.id ? (g.site_pass_env ? 'Seitenpasswort (aktuell aus SITE_PASSWORD – leer lassen, um es zu behalten)' : 'Neues Seitenpasswort (leer = unverändert)') : 'Seitenpasswort (mind. 8 Zeichen)'}
  <input name="site_password" type="password" minlength="8" autocomplete="new-password" ${g.id ? '' : 'required'}></label>
  <label class="mut chk"><input type="checkbox" name="invite_open" ${g.invite_open !== false ? 'checked' : ''}> Gäste öffnen Einladungslinks ohne Seitenpasswort</label>
  <button>${g.id ? '💾 Speichern' : '➕ Gruppe anlegen'}</button></form>`;
}
const formBody = f => { const d = fd(f); d.invite_open = f.invite_open.checked; d.categories = d.categories.split(','); d.games = d.games.split(','); return d; };

async function show() {
  const [groups, set] = await Promise.all([api('groups'), api('settings')]);
  $('#who').innerHTML = `<button class="sec" id="lo">Abmelden</button>`; $('#lo').onclick = async () => { await api('logout', { method: 'POST' }); login(); };
  app.innerHTML = `<div class="card"><h2>🏘️ Gruppen</h2><div class="tw"><table><tr><th></th><th>Gruppe</th><th>Adresse</th><th>👥</th><th>📅</th><th>🎯</th><th>📸</th></tr>
    ${groups.map(g => `<tr><td><button class="sec" data-open="${g.id}" title="Verwalten">⚙️</button></td><td>${esc(g.emoji)} <b>${esc(g.name)}</b></td><td><a href="/${esc(g.slug)}/" target="_blank">/${esc(g.slug)}/</a></td>
    <td>${g.counts.members}</td><td>${g.counts.events}</td><td>${g.counts.games}</td><td>${g.counts.media}</td></tr>`).join('')}</table></div>
    <form id="sf" class="row" style="margin-top:.8rem"><label class="mut" style="flex:1">Startseite „/“ leitet weiter zu<select name="default_group"><option value="">– keine (neutrale Seite) –</option>
    ${groups.map(g => `<option value="${esc(g.slug)}" ${g.slug === set.default_group ? 'selected' : ''}>/${esc(g.slug)}/</option>`).join('')}</select></label><button>Speichern</button></form></div>
    <div id="detail"></div>
    <div class="card"><h2>➕ Neue Gruppe</h2>${groupForm()}</div>`;
  $('#sf').onsubmit = async e => { e.preventDefault(); await api('settings', { method: 'PUT', body: fd(e.target) }); alert('✅ Gespeichert'); };
  app.querySelector('form[data-gid=""]').onsubmit = async e => { e.preventDefault(); const g = await api('groups', { method: 'POST', body: formBody(e.target) }); await show(); detail(g.id); };
  app.querySelectorAll('[data-open]').forEach(b => b.onclick = () => detail(+b.dataset.open));
}
async function detail(id) {
  const g = (await api('groups')).find(x => x.id === id), members = await api(`groups/${id}/members`), box = $('#detail');
  box.innerHTML = `<div class="card"><div class="row"><h2>${esc(g.emoji)} ${esc(g.name)} <span class="mut">/${esc(g.slug)}/</span></h2><button class="sec" id="close">✕</button></div>
  <div class="grid"><div><h3>⚙️ Einstellungen</h3>${groupForm(g)}</div>
  <div><h3>👥 Mitglieder</h3><ul>${members.map(u => `<li><div class="row"><span><b>${esc(u.name)}</b> ${u.active ? '<span class="tag ja">aktiv</span>' : ''}${u.pending ? '<span class="tag">Einrichtungslink offen</span>' : ''}${!u.active && !u.pending ? '<span class="tag">ohne Passwort</span>' : ''}</span>
    <span class="form-actions"><button class="sec" data-setup="${u.id}">🔑 Einrichtungslink</button><button class="del" data-delu="${u.id}" data-n="${esc(u.name)}">x</button></span></div><div id="sl${u.id}"></div></li>`).join('') || '<li class="mut">Noch keine Mitglieder.</li>'}</ul>
    <form id="mf" class="row" style="margin-top:.6rem"><input name="name" placeholder="Name des neuen Mitglieds" required maxlength="40" style="flex:1"><button>➕ Hinzufügen</button></form><div id="newlink"></div>
    ${g.id !== 1 ? `<h3 style="margin-top:1.5rem">🗑️ Gruppe löschen</h3><p class="mut">Löscht alle Mitglieder, Events, Ergebnisse, Medien und Beiträge dieser Gruppe endgültig.</p>
    <form id="df" class="row"><input name="confirm" placeholder="Zum Bestätigen „${esc(g.slug)}“ eintippen" required style="flex:1"><button class="del">Endgültig löschen</button></form>` : ''}</div></div></div>`;
  box.scrollIntoView({ behavior: 'smooth' });
  $('#close').onclick = () => box.innerHTML = '';
  box.querySelector('form[data-gid]').onsubmit = async e => { e.preventDefault(); await api('groups/' + id, { method: 'PUT', body: formBody(e.target) }); await show(); detail(id); };
  const linkBox = (el, p) => { el.innerHTML = `<p class="mut">Persönlicher Link – nur einmal gültig, bitte direkt weitergeben. Vorher braucht die Person das Seitenpasswort.</p><div class="row"><code class="lnk">${esc(full(p))}</code><button class="sec">📋 Kopieren</button></div>`;
    el.querySelector('button').onclick = e => copy(full(p), e.target); };
  $('#mf').onsubmit = async e => { e.preventDefault(); const r = await api(`groups/${id}/members`, { method: 'POST', body: fd(e.target) }); await detail(id); linkBox($('#newlink'), r.setup); };
  box.querySelectorAll('[data-setup]').forEach(b => b.onclick = async () => { if (!confirm('Neuen Einrichtungslink erzeugen? Damit kann das Passwort neu gesetzt werden.')) return;
    const r = await api(`members/${b.dataset.setup}/setup`, { method: 'POST' }); linkBox($('#sl' + b.dataset.setup), r.setup); });
  box.querySelectorAll('[data-delu]').forEach(b => b.onclick = async () => { if (confirm(`${b.dataset.n} aus der Gruppe entfernen? Einträge bleiben erhalten.`)) { await api('members/' + b.dataset.delu, { method: 'DELETE' }); await show(); detail(id); } });
  $('#df') && ($('#df').onsubmit = async e => { e.preventDefault(); if (!confirm('Wirklich alles dieser Gruppe löschen?')) return; await api('groups/' + id, { method: 'DELETE', body: fd(e.target) }); box.innerHTML = ''; show(); });
}
api('groups').then(show).catch(() => {});
