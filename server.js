// hAI.Männerabend – Server ohne externe Abhängigkeiten (Node 22, node:sqlite)
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = +process.env.PORT || 8080;
const DATA = process.env.DATA_DIR || '/data';
const MEDIA = path.join(DATA, 'media');
const IMPORT = path.join(DATA, 'import');
const SETUP_TOKEN = process.env.SETUP_TOKEN || '';
const MEMBERS = (process.env.MEMBERS || 'Line,Timo,Willi').split(',').map(s => s.trim()).filter(Boolean);
const MAX_UPLOAD = (+process.env.MAX_UPLOAD_MB || 200) * 1024 * 1024;
const SEED = process.env.SEED_DEMO === 'true';
const SESSION_DAYS = 30;
const SITE_PASSWORD = process.env.SITE_PASSWORD || '';
const INVITE_OPEN = process.env.INVITE_WITHOUT_SITE_PASSWORD !== 'false';
if (!SITE_PASSWORD) { console.error('SITE_PASSWORD fehlt – ohne Seitenpasswort startet hAI.Männerabend nicht.'); process.exit(1); }
const GATE = require('crypto').createHmac('sha256', SITE_PASSWORD).update('hai-maennerabend-gate-v1').digest('base64url');

fs.mkdirSync(MEDIA, { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'maennerabend.db'));
const q = (sql, ...a) => db.prepare(sql).all(...a);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, pass TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, date TEXT NOT NULL, place TEXT, description TEXT, invite TEXT UNIQUE, created_by INTEGER REFERENCES users(id), created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS rsvps(id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, name TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('ja','nein')), comment TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(event_id,name));
CREATE TABLE IF NOT EXISTS games(id INTEGER PRIMARY KEY, game TEXT NOT NULL, player1 TEXT NOT NULL, player2 TEXT NOT NULL, winner TEXT NOT NULL, result TEXT, played TEXT NOT NULL, created_by INTEGER REFERENCES users(id), created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY, file TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER, event_id INTEGER REFERENCES events(id) ON DELETE SET NULL, created_by INTEGER REFERENCES users(id), created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK(type IN ('news','idee')), title TEXT NOT NULL, text TEXT, created_by INTEGER REFERENCES users(id), created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS votes(post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(post_id,user_id));
CREATE TABLE IF NOT EXISTS quotes(id INTEGER PRIMARY KEY, text TEXT NOT NULL UNIQUE, created_by INTEGER REFERENCES users(id));`);
// Migrationen: neue Spalten für Events
const evCols = q('PRAGMA table_info(events)').map(c => c.name);
if (!evCols.includes('links')) db.exec('ALTER TABLE events ADD COLUMN links TEXT');
if (!evCols.includes('image_id')) db.exec('ALTER TABLE events ADD COLUMN image_id INTEGER REFERENCES media(id) ON DELETE SET NULL');

const one = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const tok = () => crypto.randomBytes(24).toString('base64url');

for (const n of MEMBERS) run('INSERT OR IGNORE INTO users(name) VALUES(?)', n);
if (!one('SELECT 1 x FROM quotes LIMIT 1')) {
  for (const t of JSON.parse(fs.readFileSync(path.join(__dirname, 'quotes.json'), 'utf8'))) run('INSERT OR IGNORE INTO quotes(text) VALUES(?)', t);
}
if (SEED && !one('SELECT 1 x FROM events LIMIT 1')) {
  const s = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
  for (const e of s.events) run('INSERT INTO events(title,category,date,place,description,invite) VALUES(?,?,?,?,?,?)', e.title, e.category, e.date, e.place, e.description, tok());
  for (const g of s.games) run('INSERT INTO games(game,player1,player2,winner,result,played) VALUES(?,?,?,?,?,?)', g.game, g.player1, g.player2, g.winner, g.result || '', g.played);
  for (const p of s.posts) run('INSERT INTO posts(type,title,text) VALUES(?,?,?)', p.type, p.title, p.text);
}

// Passwörter: scrypt
const hash = pw => { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); };
const verify = (pw, h) => { if (!h) return false; const [s, k] = h.split(':'); const d = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64); return crypto.timingSafeEqual(d, Buffer.from(k, 'hex')); };
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// Medien
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.pdf': 'application/pdf' };
const importDir = () => { if (!fs.existsSync(IMPORT)) return; for (const f of fs.readdirSync(IMPORT)) {
  const ext = path.extname(f).toLowerCase(); if (!TYPES[ext]) continue;
  const file = tok() + ext; fs.renameSync(path.join(IMPORT, f), path.join(MEDIA, file));
  run('INSERT INTO media(file,name,mime,size) VALUES(?,?,?,?)', file, f, TYPES[ext], fs.statSync(path.join(MEDIA, file)).size);
  console.log('Importiert:', f); } };
try { importDir(); } catch (e) { console.error('Import fehlgeschlagen:', e.message); }

// HTTP-Helfer
const STATIC = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const HDR = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };
const json = (res, code, body, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...HDR, ...extra }); res.end(body === undefined ? '' : JSON.stringify(body)); };
const err = (res, code, msg) => json(res, code, { error: msg });
const body = req => new Promise((ok, no) => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e6) { no(new Error('zu groß')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { no(new Error('JSON ungültig')); } }); });
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(c => c[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const userOf = req => { const t = cookies(req).sid; if (!t) return null; return one('SELECT u.id,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>?', t, Date.now()) || null; };
const secure = req => req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const links = v => String(v || '').split(/[\s,]+/).map(s => s.trim()).filter(s => /^https?:\/\/[^\s<>"]+$/i.test(s) && s.length <= 300).slice(0, 5).join('\n');
const CATS = ['Konzert', 'Sport', 'Dart', 'Kneipe', 'Kegeln', 'Radfahren', 'Billard', 'Sonstiges'];
const GAMES = ['Dart', 'Billard', 'Kegeln', 'Kicker'];
const dayIndex = n => { const d = new Date().toISOString().slice(0, 10); return n ? parseInt(crypto.createHash('sha256').update(d).digest('hex').slice(0, 8), 16) % n : 0; };
const login_fail = new Map();

// Kalender (.ics)
const icsEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
const icsDate = d => d.replace(/[-:]/g, '').slice(0, 13) + '00';
function ics(res, e) {
  const start = icsDate(e.date), endD = new Date(new Date(e.date).getTime() + 3 * 36e5), pad = n => String(n).padStart(2, '0');
  const end = `${endD.getFullYear()}${pad(endD.getMonth() + 1)}${pad(endD.getDate())}T${pad(endD.getHours())}${pad(endD.getMinutes())}00`;
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hAI//Maennerabend//DE', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:event-${e.id}@hai-maennerabend`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;TZID=Europe/Berlin:${start}`, `DTEND;TZID=Europe/Berlin:${end}`, `SUMMARY:${icsEsc(e.title)}`,
    e.place ? `LOCATION:${icsEsc(e.place)}` : '', e.description ? `DESCRIPTION:${icsEsc(e.description)}` : '',
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n') + '\r\n';
  res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="maennerabend-${e.id}.ics"`, ...HDR }); res.end(body);
}
// Datenbank-Sicherung: täglich konsistente Kopie nach /data/backup (für hAI.BackupServer), 7 Stück
const BACKUP_DIR = path.join(DATA, 'backup'), BACKUP_KEEP = +process.env.DB_BACKUP_KEEP || 7;
function dbBackup() {
  try { fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const f = path.join(BACKUP_DIR, `maennerabend-${new Date().toISOString().slice(0, 10)}.db`);
    if (!fs.existsSync(f)) { db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); console.log('DB-Sicherung:', path.basename(f)); }
    fs.readdirSync(BACKUP_DIR).filter(x => /^maennerabend-\d{4}-\d{2}-\d{2}\.db$/.test(x)).sort().reverse().slice(BACKUP_KEEP).forEach(x => fs.rmSync(path.join(BACKUP_DIR, x)));
  } catch (e) { console.error('DB-Sicherung fehlgeschlagen:', e.message); }
}
dbBackup(); setInterval(dbBackup, 36e5).unref();

function dartRanking() {
  const members = new Set(q('SELECT name FROM users').map(u => u.name));
  const games = q("SELECT * FROM games WHERE game='Dart' ORDER BY played, id");
  const st = {};
  for (const g of games) for (const p of [g.player1, g.player2]) {
    const s = st[p] ??= { name: p, member: members.has(p), games: 0, wins: 0, streak: 0, form: [] };
    const w = g.winner === p; s.games++; if (w) s.wins++;
    s.streak = w ? (s.streak > 0 ? s.streak + 1 : 1) : (s.streak < 0 ? s.streak - 1 : -1);
    s.form.push(w ? 'S' : 'N'); if (s.form.length > 5) s.form.shift();
  }
  return Object.values(st).map(s => ({ ...s, quote: s.games ? Math.round(100 * s.wins / s.games) : 0 }))
    .sort((a, b) => b.member - a.member || b.wins - a.wins || b.quote - a.quote);
}

async function api(req, res, parts, url) {
  const [, , r, id, sub] = parts; const m = req.method;
  // Öffentlich
  if (r === 'login' && m === 'POST') {
    const ip = req.socket.remoteAddress, f = login_fail.get(ip) || { n: 0, t: 0 };
    if (f.n >= 10 && Date.now() - f.t < 15 * 60e3) return err(res, 429, 'Zu viele Versuche, bitte später erneut');
    const b = await body(req); const u = one('SELECT * FROM users WHERE name=?', str(b.name));
    if (!u || !verify(String(b.password || ''), u.pass)) { login_fail.set(ip, { n: f.n + 1, t: Date.now() }); return err(res, 401, 'Name oder Passwort falsch'); }
    login_fail.delete(ip); const t = tok();
    run('INSERT INTO sessions VALUES(?,?,?)', t, u.id, Date.now() + SESSION_DAYS * 864e5);
    return json(res, 200, { name: u.name }, { 'Set-Cookie': `sid=${t}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure(req)}` });
  }
  if (r === 'setup') {
    if (m === 'GET') return json(res, 200, q('SELECT name, pass IS NOT NULL AS done FROM users ORDER BY id'));
    if (m === 'POST') {
      const b = await body(req);
      if (!SETUP_TOKEN || !safeEq(b.token || '', SETUP_TOKEN)) return err(res, 403, 'Setup-Token falsch');
      const u = one('SELECT * FROM users WHERE name=?', str(b.name));
      if (!u) return err(res, 404, 'Mitglied unbekannt'); if (u.pass) return err(res, 409, 'Passwort ist schon gesetzt');
      if (String(b.password || '').length < 8) return err(res, 400, 'Passwort braucht mindestens 8 Zeichen');
      run('UPDATE users SET pass=? WHERE id=?', hash(b.password), u.id); return json(res, 200, { ok: true });
    }
  }
  if (r === 'invite' && id) {
    const e = one('SELECT id,title,category,date,place,description,links,image_id FROM events WHERE invite=?', id);
    if (!e) return err(res, 404, 'Einladung ungültig oder abgelaufen');
    if (m === 'GET' && sub === 'ics') return ics(res, e);
    if (m === 'GET' && sub === 'image') return e.image_id ? sendMedia(req, res, e.image_id, true) : err(res, 404, 'Kein Bild');
    if (m === 'GET') return json(res, 200, { ...e, image: !!e.image_id, image_id: undefined, rsvps: q('SELECT name,status FROM rsvps WHERE event_id=? ORDER BY created', e.id) });
    if (m === 'POST') {
      const b = await body(req); const name = str(b.name, 60);
      if (!name || !['ja', 'nein'].includes(b.status)) return err(res, 400, 'Name und Zu- oder Absage nötig');
      run('INSERT INTO rsvps(event_id,name,status,comment) VALUES(?,?,?,?) ON CONFLICT(event_id,name) DO UPDATE SET status=excluded.status, comment=excluded.comment, created=CURRENT_TIMESTAMP', e.id, name, b.status, str(b.comment, 300));
      return json(res, 200, { ok: true });
    }
  }
  // Ab hier nur Mitglieder
  const me = userOf(req); if (!me) return err(res, 401, 'Bitte anmelden');
  if (r === 'logout' && m === 'POST') { run('DELETE FROM sessions WHERE token=?', cookies(req).sid); return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; Path=/; Max-Age=0' }); }
  if (r === 'me') {
    if (m === 'GET') return json(res, 200, { name: me.name, members: q('SELECT name FROM users ORDER BY id').map(u => u.name), categories: CATS, games: GAMES });
    if (m === 'POST') { const b = await body(req); const u = one('SELECT pass FROM users WHERE id=?', me.id);
      if (!verify(String(b.old || ''), u.pass)) return err(res, 403, 'Altes Passwort falsch');
      if (String(b.password || '').length < 8) return err(res, 400, 'Passwort braucht mindestens 8 Zeichen');
      run('UPDATE users SET pass=? WHERE id=?', hash(b.password), me.id); return json(res, 200, { ok: true }); }
  }
  if (r === 'today' && m === 'GET') {
    const quotes = q('SELECT text FROM quotes ORDER BY id'), imgs = q("SELECT id,name FROM media WHERE mime LIKE 'image/%' ORDER BY id");
    return json(res, 200, { quote: quotes[dayIndex(quotes.length)]?.text || '', image: imgs.length ? imgs[dayIndex(imgs.length)] : null });
  }
  if (r === 'quotes' && m === 'POST') { const b = await body(req); const t = str(b.text, 300); if (!t) return err(res, 400, 'Text fehlt');
    run('INSERT OR IGNORE INTO quotes(text,created_by) VALUES(?,?)', t, me.id); return json(res, 201, { ok: true }); }
  if (r === 'events') {
    if (m === 'GET' && !id) return json(res, 200, q(`SELECT e.*, u.name author, (SELECT count(*) FROM rsvps r WHERE r.event_id=e.id AND r.status='ja') yes,
      (SELECT group_concat(name, ', ') FROM rsvps r WHERE r.event_id=e.id AND r.status='ja') going,
      (SELECT status FROM rsvps r WHERE r.event_id=e.id AND r.name=?) mine,
      (SELECT count(*) FROM media x WHERE x.event_id=e.id) media FROM events e LEFT JOIN users u ON u.id=e.created_by ORDER BY e.date DESC`, me.name));
    if (m === 'GET' && sub === 'ics') { const e = one('SELECT * FROM events WHERE id=?', +id); return e ? ics(res, e) : err(res, 404, 'Nicht gefunden'); }
    if (m === 'GET' && sub === 'rsvps') return json(res, 200, q('SELECT name,status,comment,created FROM rsvps WHERE event_id=? ORDER BY created', +id));
    if (id && sub === 'rsvp') {
      if (!one('SELECT 1 x FROM events WHERE id=?', +id)) return err(res, 404, 'Nicht gefunden');
      if (m === 'DELETE') { run('DELETE FROM rsvps WHERE event_id=? AND name=?', +id, me.name); return json(res, 200, { ok: true }); }
      const b = await body(req); if (!['ja', 'nein'].includes(b.status)) return err(res, 400, 'Zu- oder Absage nötig');
      run('INSERT INTO rsvps(event_id,name,status,comment) VALUES(?,?,?,?) ON CONFLICT(event_id,name) DO UPDATE SET status=excluded.status, comment=excluded.comment, created=CURRENT_TIMESTAMP', +id, me.name, b.status, str(b.comment, 300));
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && id && sub === 'invite') { run('UPDATE events SET invite=? WHERE id=?', tok(), +id); return json(res, 200, one('SELECT invite FROM events WHERE id=?', +id)); }
    if (m === 'POST' || m === 'PUT') {
      const b = await body(req); const v = [str(b.title, 120), CATS.includes(b.category) ? b.category : 'Sonstiges', str(b.date, 20), str(b.place, 120), str(b.description, 2000), links(b.links), one("SELECT id FROM media WHERE id=? AND mime LIKE 'image/%'", +b.image_id || 0)?.id ?? null];
      if (!v[0] || !v[2]) return err(res, 400, 'Titel und Datum nötig');
      if (m === 'PUT' && id) { run('UPDATE events SET title=?,category=?,date=?,place=?,description=?,links=?,image_id=? WHERE id=?', ...v, +id); return json(res, 200, { ok: true }); }
      const x = run('INSERT INTO events(title,category,date,place,description,links,image_id,invite,created_by) VALUES(?,?,?,?,?,?,?,?,?)', ...v, tok(), me.id);
      return json(res, 201, { id: Number(x.lastInsertRowid) });
    }
    if (m === 'DELETE' && id) { run('DELETE FROM events WHERE id=?', +id); return json(res, 204); }
  }
  if (r === 'games') {
    if (m === 'GET') return json(res, 200, q('SELECT g.*, u.name author FROM games g LEFT JOIN users u ON u.id=g.created_by ORDER BY played DESC, id DESC LIMIT 300'));
    if (m === 'POST') { const b = await body(req); const p1 = str(b.player1, 60), p2 = str(b.player2, 60), w = str(b.winner, 60);
      if (!GAMES.includes(b.game) || !p1 || !p2 || p1 === p2 || ![p1, p2].includes(w)) return err(res, 400, 'Spiel, zwei verschiedene Spieler und Sieger nötig');
      run('INSERT INTO games(game,player1,player2,winner,result,played,created_by) VALUES(?,?,?,?,?,?,?)', b.game, p1, p2, w, str(b.result, 30), str(b.played, 10) || new Date().toISOString().slice(0, 10), me.id);
      return json(res, 201, { ok: true }); }
    if (m === 'DELETE' && id) { run('DELETE FROM games WHERE id=?', +id); return json(res, 204); }
  }
  if (r === 'ranking' && m === 'GET') return json(res, 200, dartRanking());
  if (r === 'media') {
    if (m === 'GET') return json(res, 200, q('SELECT m.id,m.name,m.mime,m.size,m.event_id,m.created,u.name author FROM media m LEFT JOIN users u ON u.id=m.created_by ORDER BY m.id DESC'));
    if (m === 'PUT') { // Upload: roher Body, Dateiname per ?name=
      const name = str(url.searchParams.get('name'), 200), ext = path.extname(name).toLowerCase();
      if (!TYPES[ext]) return err(res, 415, 'Erlaubt: Bilder, Videos (mp4, mov, webm) und PDFs');
      if (+req.headers['content-length'] > MAX_UPLOAD) return err(res, 413, 'Datei zu groß');
      const file = tok() + ext, dest = path.join(MEDIA, file), out = fs.createWriteStream(dest); let size = 0, bad = false;
      req.on('data', c => { size += c.length; if (size > MAX_UPLOAD && !bad) { bad = true; req.unpipe(out); out.destroy(); fs.rm(dest, () => {}); err(res, 413, 'Datei zu groß'); } });
      req.pipe(out); out.on('finish', () => { if (bad) return; const ev = +url.searchParams.get('event') || null;
        const x = run('INSERT INTO media(file,name,mime,size,event_id,created_by) VALUES(?,?,?,?,?,?)', file, name, TYPES[ext], size, ev, me.id);
        json(res, 201, { id: Number(x.lastInsertRowid) }); });
      return;
    }
    if (m === 'POST' && id) { const b = await body(req); run('UPDATE media SET event_id=? WHERE id=?', +b.event_id || null, +id); return json(res, 200, { ok: true }); }
    if (m === 'DELETE' && id) { const x = one('SELECT file FROM media WHERE id=?', +id); if (x) { fs.rm(path.join(MEDIA, x.file), () => {}); run('DELETE FROM media WHERE id=?', +id); } return json(res, 204); }
  }
  if (r === 'posts') {
    if (m === 'GET') return json(res, 200, q(`SELECT p.*, u.name author, (SELECT count(*) FROM votes v WHERE v.post_id=p.id) votes,
      EXISTS(SELECT 1 FROM votes v WHERE v.post_id=p.id AND v.user_id=?) voted FROM posts p LEFT JOIN users u ON u.id=p.created_by ORDER BY p.id DESC`, me.id));
    if (m === 'POST' && id && sub === 'vote') { if (!run('DELETE FROM votes WHERE post_id=? AND user_id=?', +id, me.id).changes) run('INSERT INTO votes VALUES(?,?)', +id, me.id); return json(res, 200, { ok: true }); }
    if (m === 'POST') { const b = await body(req); const t = str(b.title, 150);
      if (!t || !['news', 'idee'].includes(b.type)) return err(res, 400, 'Titel und Typ nötig');
      run('INSERT INTO posts(type,title,text,created_by) VALUES(?,?,?,?)', b.type, t, str(b.text, 3000), me.id); return json(res, 201, { ok: true }); }
    if (m === 'DELETE' && id) { run('DELETE FROM posts WHERE id=?', +id); return json(res, 204); }
  }
  return err(res, 404, 'Unbekannte Anfrage');
}

function sendMedia(req, res, id, open = false) {
  if (!open && !userOf(req)) return err(res, 401, 'Bitte anmelden');
  const x = one('SELECT * FROM media WHERE id=?', +id); if (!x) return err(res, 404, 'Nicht gefunden');
  const f = path.join(MEDIA, x.file); let st; try { st = fs.statSync(f); } catch { return err(res, 404, 'Datei fehlt'); }
  const h = { 'Content-Type': x.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', ...HDR,
    'Content-Disposition': `${req.url.includes('download=1') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(x.name)}` };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range) { const s = range[1] ? +range[1] : st.size - +range[2], e = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
    if (s > e || s < 0) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...h, 'Content-Range': `bytes ${s}-${e}/${st.size}`, 'Content-Length': e - s + 1 }); return fs.createReadStream(f, { start: s, end: e }).pipe(res); }
  res.writeHead(200, { ...h, 'Content-Length': st.size }); fs.createReadStream(f).pipe(res);
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), parts = url.pathname.split('/');
    if (url.pathname === '/health') { one('SELECT 1 x'); return json(res, 200, { status: 'ok' }); }
    // Seitenpasswort: schützt die ganze Seite
    const PUBLIC = ['/gate', '/style.css', '/theme.js', '/icon.svg', '/manifest.webmanifest'];
    if (url.pathname === '/api/gate' && req.method === 'POST') {
      const ip = req.socket.remoteAddress, f = login_fail.get('g' + ip) || { n: 0, t: 0 };
      if (f.n >= 10 && Date.now() - f.t < 15 * 60e3) return err(res, 429, 'Zu viele Versuche, bitte später erneut');
      const b = await body(req);
      if (!safeEq(String(b.password || ''), SITE_PASSWORD)) { login_fail.set('g' + ip, { n: f.n + 1, t: Date.now() }); return err(res, 401, 'Seitenpasswort falsch'); }
      login_fail.delete('g' + ip);
      return json(res, 200, { ok: true }, { 'Set-Cookie': `gate=${GATE}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${90 * 86400}${secure(req)}` });
    }
    const isInvite = parts[1] === 'e' || (parts[1] === 'api' && parts[2] === 'invite') || url.pathname === '/invite.js';
    if (!PUBLIC.includes(url.pathname) && !(INVITE_OPEN && isInvite) && !safeEq(cookies(req).gate || '', GATE)) {
      if (parts[1] === 'api' || parts[1] === 'file') return err(res, 403, 'Seitenpasswort nötig');
      res.writeHead(302, { Location: '/gate?next=' + encodeURIComponent(url.pathname + url.search), ...HDR }); return res.end();
    }
    if (url.pathname === '/gate') { fs.readFile(path.join(__dirname, 'public', 'gate.html'), (e, d) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...HDR }); res.end(d); }); return; }
    if (parts[1] === 'api') return await api(req, res, parts, url);
    if (parts[1] === 'file' && parts[2]) return sendMedia(req, res, parts[2]);
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    if (p.startsWith('/e/')) p = '/invite.html'; if (p === '/setup') p = '/setup.html';
    const f = path.join(__dirname, 'public', path.normalize(p).replace(/^(\.\.(\/|\\|$))+/, ''));
    if (!f.startsWith(path.join(__dirname, 'public'))) return err(res, 403, 'Verboten');
    fs.readFile(f, (e, d) => { if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
      res.writeHead(200, { 'Content-Type': STATIC[path.extname(f)] || 'application/octet-stream', ...HDR }); res.end(d); });
  } catch (e) { console.error(e); if (!res.headersSent) err(res, e.message === 'JSON ungültig' || e.message === 'zu groß' ? 400 : 500, e.message); }
}).listen(PORT, () => console.log(`hAI.Männerabend läuft auf Port ${PORT}, Mitglieder: ${MEMBERS.join(', ')}`));
setInterval(() => run('DELETE FROM sessions WHERE expires<?', Date.now()), 36e5).unref();
