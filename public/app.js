const $ = s => document.querySelector(s);
let token = sessionStorage.getItem('token') || '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const api = (p, o = {}) => fetch('/api/' + p, { ...o, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token } });
const del = (c, id) => token ? ` <button class="del" onclick="remove('${c}','${id}')">x</button>` : '';
const avatar = a => /^https?:\/\//.test(a || '') ? `<img class="av" src="${esc(a)}" alt="">` : `<span class="av">${esc(a || '🙂')}</span>`;
const fmt = d => new Date(d).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const render = {
  scores: l => { $('#scores').innerHTML = l.map(s => `<li><span><b>${esc(s.game)}</b>: ${esc(s.winner)} schlägt ${esc(s.loser)} ${esc(s.result)}</span>${del('scores', s.id)}</li>`).join('');
    const w = {}; l.forEach(s => { w[s.game] ??= {}; w[s.game][s.winner] = (w[s.game][s.winner] || 0) + 1; });
    $('#ranking').innerHTML = Object.entries(w).map(([g, m]) => `<b>${esc(g)}</b>: ` + Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, c]) => `${esc(n)} (${c})`).join(', ')).join('<br>'); },
  news: l => $('#news').innerHTML = l.map(n => `<li><span><b>${esc(n.title)}</b><br>${esc(n.text)}<br><small>${fmt(n.created)}</small></span>${del('news', n.id)}</li>`).join(''),
  events: l => $('#events').innerHTML = l.sort((a, b) => a.date.localeCompare(b.date)).map(e => `<li><span><b>${esc(e.title)}</b><br>${fmt(e.date)} ${esc(e.place)}</span>${del('events', e.id)}</li>`).join(''),
  members: l => $('#members').innerHTML = l.map(m => `<li>${avatar(m.avatar)} ${esc(m.name)}${del('members', m.id)}</li>`).join(''),
};
const load = () => Object.keys(render).forEach(async c => render[c](await (await api(c)).json()));
window.remove = async (c, id) => { if (confirm('Wirklich löschen?')) { await api(c + '/' + id, { method: 'DELETE' }); load(); } };
document.querySelectorAll('form').forEach(f => f.onsubmit = async e => { e.preventDefault();
  const r = await api(f.dataset.coll, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(f))) });
  if (r.ok) { f.reset(); load(); } else alert((await r.json()).error); });
const setAdmin = () => { document.body.classList.toggle('admin', !!token); $('#login').textContent = token ? 'Abmelden' : 'Admin'; };
$('#login').onclick = () => { token = token ? '' : (prompt('Admin-Token:') || ''); sessionStorage.setItem('token', token); setAdmin(); load(); };
setAdmin(); load();
