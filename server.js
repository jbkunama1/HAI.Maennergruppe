// hAI.Männerabend – mandantenfähiger Server ohne externe Abhängigkeiten (Node 22, node:sqlite)
// Jede Gruppe läuft unter /<pfad>/, der Admin-Bereich unter /admin/.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = +process.env.PORT || 8080;
const DATA = process.env.DATA_DIR || '/data';
const MEDIA = path.join(DATA, 'media');
const IMPORT = path.join(DATA, 'import');
const PUB = path.join(__dirname, 'public');
const SETUP_TOKEN = process.env.SETUP_TOKEN || '';
const MEMBERS = (process.env.MEMBERS || 'Line,Timo,Willi').split(',').map(s => s.trim()).filter(Boolean);
const MAX_UPLOAD = (+process.env.MAX_UPLOAD_MB || 200) * 1024 * 1024;
const SEED = process.env.SEED_DEMO === 'true';
const SESSION_DAYS = 30;
const SITE_PASSWORD = process.env.SITE_PASSWORD || '';
const INVITE_OPEN_ENV = process.env.INVITE_WITHOUT_SITE_PASSWORD !== 'false';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
if (!SITE_PASSWORD) { console.error('SITE_PASSWORD fehlt – ohne Seitenpasswort startet hAI.Männerabend nicht.'); process.exit(1); }

const DEF_CATS = ['Konzert', 'Sport', 'Dart', 'Kneipe', 'Kegeln', 'Radfahren', 'Billard', 'Sonstiges'];
const DEF_GAMES = ['Dart', 'Billard', 'Kegeln', 'Kicker'];
const RESERVED = ['admin', 'api', 'health', 'e', 'file', 'static'];

fs.mkdirSync(MEDIA, { recursive: true });
const db = new DatabaseSync(path.join(DATA, 'maennerabend.db'));
const q = (sql, ...a) => db.prepare(sql).all(...a);
const one = (sql, ...a) => db.prepare(sql).get(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const tok = () => crypto.randomBytes(24).toString('base64url');
const cols = t => q(`PRAGMA table_info(${t})`).map(c => c.name);

db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS groups(id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, name TEXT NOT NULL, emoji TEXT DEFAULT '🍻', theme TEXT DEFAULT 'gold',
  site_pass TEXT, invite_open INTEGER DEFAULT 1, categories TEXT, games TEXT, ranking_game TEXT DEFAULT 'Dart', created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL DEFAULT 1 REFERENCES groups(id) ON DELETE CASCADE, name TEXT NOT NULL, pass TEXT, setup TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(group_id,name));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, date TEXT NOT NULL, place TEXT, description TEXT, invite TEXT UNIQUE, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS rsvps(id INTEGER PRIMARY KEY, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, name TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('ja','nein')), comment TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(event_id,name));
CREATE TABLE IF NOT EXISTS games(id INTEGER PRIMARY KEY, game TEXT NOT NULL, player1 TEXT NOT NULL, player2 TEXT NOT NULL, winner TEXT NOT NULL, result TEXT, played TEXT NOT NULL, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY, file TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER, event_id INTEGER REFERENCES events(id) ON DELETE SET NULL, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK(type IN ('news','idee')), title TEXT NOT NULL, text TEXT, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS votes(post_id INTEGER REFERENCES posts(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(post_id,user_id));
CREATE TABLE IF NOT EXISTS quotes(id INTEGER PRIMARY KEY, text TEXT NOT NULL UNIQUE, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL);`);

// ---- Migrationen ----
const setting = (k, v) => v === undefined ? one('SELECT value FROM settings WHERE key=?', k)?.value : run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
if (!setting('secret')) setting('secret', crypto.randomBytes(32).toString('hex'));
const SECRET = setting('secret');
if (!one('SELECT 1 x FROM groups WHERE id=1'))
  run('INSERT INTO groups(id,slug,name,emoji,categories,games,invite_open) VALUES(1,?,?,?,?,?,NULL)', 'maennerabend', 'Männerabend', '🍻', JSON.stringify(DEF_CATS), JSON.stringify(DEF_GAMES));
{ const e = cols('events'); if (!e.includes('links')) db.exec('ALTER TABLE events ADD COLUMN links TEXT');
  if (!e.includes('image_id')) db.exec('ALTER TABLE events ADD COLUMN image_id INTEGER REFERENCES media(id) ON DELETE SET NULL'); }
// v0.5.0: Nutzer bekommen eine Gruppe (Tabelle neu aufbauen, weil name vorher global eindeutig war)
if (!cols('users').includes('group_id')) {
  db.exec(`PRAGMA foreign_keys=OFF; BEGIN;
    CREATE TABLE users_neu(id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL DEFAULT 1 REFERENCES groups(id) ON DELETE CASCADE, name TEXT NOT NULL, pass TEXT, setup TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(group_id,name));
    INSERT INTO users_neu(id,group_id,name,pass,created) SELECT id,1,name,pass,created FROM users;
    DROP TABLE users; ALTER TABLE users_neu RENAME TO users; COMMIT; PRAGMA foreign_keys=ON;`);
  console.log('Migration: Mitglieder der Gruppe „Männerabend“ zugeordnet');
}
for (const t of ['events', 'games', 'media', 'posts', 'quotes'])
  if (!cols(t).includes('group_id')) db.exec(`ALTER TABLE ${t} ADD COLUMN group_id INTEGER ${t === 'quotes' ? '' : 'NOT NULL DEFAULT 1'}`);

for (const n of MEMBERS) run('INSERT OR IGNORE INTO users(group_id,name) VALUES(1,?)', n);
if (!one('SELECT 1 x FROM quotes WHERE group_id IS NULL LIMIT 1'))
  for (const t of JSON.parse(fs.readFileSync(path.join(__dirname, 'quotes.json'), 'utf8'))) run('INSERT OR IGNORE INTO quotes(text) VALUES(?)', t);
if (SEED && !one('SELECT 1 x FROM events WHERE group_id=1 LIMIT 1')) {
  const s = JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8'));
  for (const e of s.events) run('INSERT INTO events(group_id,title,category,date,place,description,invite) VALUES(1,?,?,?,?,?,?)', e.title, e.category, e.date, e.place, e.description, tok());
  for (const g of s.games) run('INSERT INTO games(group_id,game,player1,player2,winner,result,played) VALUES(1,?,?,?,?,?,?)', g.game, g.player1, g.player2, g.winner, g.result || '', g.played);
  for (const p of s.posts) run('INSERT INTO posts(group_id,type,title,text) VALUES(1,?,?,?)', p.type, p.title, p.text);
}

// ---- Hilfen ----
const hash = pw => { const salt = crypto.randomBytes(16); return salt.toString('hex') + ':' + crypto.scryptSync(pw, salt, 64).toString('hex'); };
const verify = (pw, h) => { if (!h) return false; const [s, k] = h.split(':'); const d = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64); return crypto.timingSafeEqual(d, Buffer.from(k, 'hex')); };
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.pdf': 'application/pdf' };
const STATIC = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const HDR = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };
const json = (res, code, b, extra = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...HDR, ...extra }); res.end(b === undefined ? '' : JSON.stringify(b)); };
const err = (res, code, msg) => json(res, code, { error: msg });
const redirect = (res, to) => { res.writeHead(302, { Location: to, ...HDR }); res.end(); };
const body = req => new Promise((ok, no) => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e6) { no(new Error('zu groß')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { no(new Error('JSON ungültig')); } }); });
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(c => c[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const secure = req => req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
const cookie = (req, name, val, p, age) => `${name}=${val}; HttpOnly; SameSite=Lax; Path=${p}; Max-Age=${age}${secure(req)}`;
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const list = (v, max = 20) => (Array.isArray(v) ? v : String(v || '').split(/[,\n]/)).map(s => str(s, 30)).filter(Boolean).filter((s, i, a) => a.indexOf(s) === i).slice(0, max);
const links = v => String(v || '').split(/[\s,]+/).map(s => s.trim()).filter(s => /^https?:\/\/[^\s<>"]+$/i.test(s) && s.length <= 300).slice(0, 5).join('\n');
const dayIndex = n => { const d = new Date().toISOString().slice(0, 10); return n ? parseInt(crypto.createHash('sha256').update(d).digest('hex').slice(0, 8), 16) % n : 0; };
const fails = new Map();
const limited = k => { const f = fails.get(k); return f && f.n >= 10 && Date.now() - f.t < 15 * 60e3; };
const fail = k => { const f = fails.get(k) || { n: 0 }; fails.set(k, { n: f.n + 1, t: Date.now() }); };
const THEMES = ['gold', 'ksc', 'kneipe', 'stadion', 'hell'];

// Gruppen
const groupBySlug = s => one('SELECT * FROM groups WHERE slug=?', s);
const gcfg = g => ({ ...g, categories: JSON.parse(g.categories || 'null') || DEF_CATS, games: JSON.parse(g.games || 'null') || DEF_GAMES, invite_open: g.id === 1 && g.invite_open === null ? INVITE_OPEN_ENV : !!g.invite_open });
const sitePassOk = (g, pw) => g.site_pass ? verify(pw, g.site_pass) : (g.id === 1 && safeEq(pw, SITE_PASSWORD));
const gateVal = g => hmac(`gate:${g.id}:${g.site_pass || (g.id === 1 ? SITE_PASSWORD : 'x')}`);
const userOf = (req, g) => { const t = cookies(req).sid; if (!t) return null;
  return one('SELECT u.id,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.group_id=?', t, Date.now(), g.id) || null; };

// Import: data/import/<pfad>/ → Gruppe, Dateien direkt in data/import/ → Gruppe 1
function importDir() {
  if (!fs.existsSync(IMPORT)) return;
  const take = (dir, gid) => { for (const f of fs.readdirSync(dir)) { const src = path.join(dir, f), ext = path.extname(f).toLowerCase();
    if (!fs.statSync(src).isFile() || !TYPES[ext]) continue;
    const file = tok() + ext; fs.renameSync(src, path.join(MEDIA, file));
    run('INSERT INTO media(group_id,file,name,mime,size) VALUES(?,?,?,?,?)', gid, file, f, TYPES[ext], fs.statSync(path.join(MEDIA, file)).size);
    console.log('Importiert:', f); } };
  take(IMPORT, 1);
  for (const d of fs.readdirSync(IMPORT)) { const g = groupBySlug(d); if (g && fs.statSync(path.join(IMPORT, d)).isDirectory()) take(path.join(IMPORT, d), g.id); }
}
try { importDir(); } catch (e) { console.error('Import fehlgeschlagen:', e.message); }

// Kalender
const icsEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
function ics(res, e) {
  const pad = n => String(n).padStart(2, '0'), f = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const s = new Date(e.date), end = new Date(s.getTime() + 3 * 36e5);
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hAI//Maennerabend//DE', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:event-${e.id}@hai-maennerabend`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;TZID=Europe/Berlin:${f(s)}`, `DTEND;TZID=Europe/Berlin:${f(end)}`, `SUMMARY:${icsEsc(e.title)}`,
    e.place ? `LOCATION:${icsEsc(e.place)}` : '', e.description ? `DESCRIPTION:${icsEsc(e.description)}` : '',
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n') + '\r\n';
  res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `attachment; filename="event-${e.id}.ics"`, ...HDR }); res.end(out);
}
// Tägliche DB-Sicherung
const BACKUP_DIR = path.join(DATA, 'backup'), BACKUP_KEEP = +process.env.DB_BACKUP_KEEP || 7;
function dbBackup() {
  try { fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const f = path.join(BACKUP_DIR, `maennerabend-${new Date().toISOString().slice(0, 10)}.db`);
    if (!fs.existsSync(f)) { db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); console.log('DB-Sicherung:', path.basename(f)); }
    fs.readdirSync(BACKUP_DIR).filter(x => /^maennerabend-\d{4}-\d{2}-\d{2}\.db$/.test(x)).sort().reverse().slice(BACKUP_KEEP).forEach(x => fs.rmSync(path.join(BACKUP_DIR, x)));
  } catch (e) { console.error('DB-Sicherung fehlgeschlagen:', e.message); }
}
dbBackup(); setInterval(dbBackup, 36e5).unref();

function ranking(g) {
  const members = new Set(q('SELECT name FROM users WHERE group_id=?', g.id).map(u => u.name)), st = {};
  for (const x of q('SELECT * FROM games WHERE group_id=? AND game=? ORDER BY played, id', g.id, g.ranking_game)) for (const p of [x.player1, x.player2]) {
    const s = st[p] ??= { name: p, member: members.has(p), games: 0, wins: 0, streak: 0, form: [] };
    const w = x.winner === p; s.games++; if (w) s.wins++;
    s.streak = w ? (s.streak > 0 ? s.streak + 1 : 1) : (s.streak < 0 ? s.streak - 1 : -1);
    s.form.push(w ? 'S' : 'N'); if (s.form.length > 5) s.form.shift();
  }
  return Object.values(st).map(s => ({ ...s, quote: s.games ? Math.round(100 * s.wins / s.games) : 0 })).sort((a, b) => b.member - a.member || b.wins - a.wins || b.quote - a.quote);
}

function sendMedia(req, res, g, id, open = false) {
  if (!open && !userOf(req, g)) return err(res, 401, 'Bitte anmelden');
  const x = one('SELECT * FROM media WHERE id=? AND group_id=?', +id, g.id); if (!x) return err(res, 404, 'Nicht gefunden');
  const f = path.join(MEDIA, x.file); let st; try { st = fs.statSync(f); } catch { return err(res, 404, 'Datei fehlt'); }
  const h = { 'Content-Type': x.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', ...HDR,
    'Content-Disposition': `${req.url.includes('download=1') ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(x.name)}` };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (range) { const s = range[1] ? +range[1] : st.size - +range[2], e = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
    if (s > e || s < 0) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...h, 'Content-Range': `bytes ${s}-${e}/${st.size}`, 'Content-Length': e - s + 1 }); return fs.createReadStream(f, { start: s, end: e }).pipe(res); }
  res.writeHead(200, { ...h, 'Content-Length': st.size }); fs.createReadStream(f).pipe(res);
}

// Statische Dateien; HTML bekommt <base> und Gruppendaten
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(res, file, base, g) {
  fs.readFile(path.join(PUB, file), 'utf8', (e, d) => {
    if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
    const info = g ? { slug: g.slug, name: g.name, emoji: g.emoji, theme: g.theme } : null;
    const title = g ? `${g.emoji} ${g.name}` : '🛠️ hAI.Männerabend Admin';
    d = d.replace('<head>', `<head><base href="${base}"><script>window.GROUP=${JSON.stringify(info).replace(/</g, '\\u003c')}</script>`)
      .replaceAll('🍻 hAI.Männerabend', esc(title)).replaceAll('<title>hAI.Männerabend', `<title>${esc(g ? g.name : 'Admin')}`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...HDR }); res.end(d);
  });
}
function asset(res, rel) {
  const f = path.join(PUB, path.normalize('/' + rel).replace(/^(\.\.(\/|\\|$))+/, ''));
  if (!f.startsWith(PUB + path.sep) || f.endsWith('.html')) return err(res, 404, 'Nicht gefunden');
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': STATIC[path.extname(f)] || 'application/octet-stream', ...HDR }); res.end(d); });
}

// ---- Gruppen-API ----
async function groupApi(req, res, g, parts, url) {
  const [r, id, sub] = parts; const m = req.method;
  const sidPath = `/${g.slug}/`;
  if (r === 'login' && m === 'POST') {
    const k = `l${g.id}:${req.socket.remoteAddress}`; if (limited(k)) return err(res, 429, 'Zu viele Versuche, bitte später erneut');
    const b = await body(req); const u = one('SELECT * FROM users WHERE group_id=? AND name=?', g.id, str(b.name));
    if (!u || !verify(String(b.password || ''), u.pass)) { fail(k); return err(res, 401, 'Name oder Passwort falsch'); }
    fails.delete(k); const t = tok(); run('INSERT INTO sessions VALUES(?,?,?)', t, u.id, Date.now() + SESSION_DAYS * 864e5);
    return json(res, 200, { name: u.name }, { 'Set-Cookie': cookie(req, 'sid', t, sidPath, SESSION_DAYS * 86400) });
  }
  if (r === 'setup') {
    if (m === 'GET') return json(res, 200, q('SELECT name, pass IS NOT NULL AS done FROM users WHERE group_id=? ORDER BY id', g.id));
    if (m === 'POST') {
      const b = await body(req);
      if (String(b.password || '').length < 8) return err(res, 400, 'Passwort braucht mindestens 8 Zeichen');
      if (b.t) { // persönlicher Einrichtungslink vom Admin
        const u = one('SELECT * FROM users WHERE group_id=? AND setup=?', g.id, str(b.t, 100)); if (!u) return err(res, 403, 'Einrichtungslink ungültig oder schon benutzt');
        run('UPDATE users SET pass=?, setup=NULL WHERE id=?', hash(b.password), u.id); run('DELETE FROM sessions WHERE user_id=?', u.id); return json(res, 200, { ok: true, name: u.name });
      }
      if (g.id !== 1 || !SETUP_TOKEN || !safeEq(b.token || '', SETUP_TOKEN)) return err(res, 403, 'Setup-Token falsch');
      const u = one('SELECT * FROM users WHERE group_id=1 AND name=?', str(b.name));
      if (!u) return err(res, 404, 'Mitglied unbekannt'); if (u.pass) return err(res, 409, 'Passwort ist schon gesetzt');
      run('UPDATE users SET pass=? WHERE id=?', hash(b.password), u.id); return json(res, 200, { ok: true });
    }
  }
  if (r === 'invite' && id) {
    const e = one('SELECT id,title,category,date,place,description,links,image_id FROM events WHERE invite=? AND group_id=?', id, g.id);
    if (!e) return err(res, 404, 'Einladung ungültig oder abgelaufen');
    if (m === 'GET' && sub === 'ics') return ics(res, e);
    if (m === 'GET' && sub === 'image') return e.image_id ? sendMedia(req, res, g, e.image_id, true) : err(res, 404, 'Kein Bild');
    if (m === 'GET') return json(res, 200, { ...e, image: !!e.image_id, image_id: undefined, rsvps: q('SELECT name,status FROM rsvps WHERE event_id=? ORDER BY created', e.id) });
    if (m === 'POST') {
      const b = await body(req); const name = str(b.name, 60);
      if (!name || !['ja', 'nein'].includes(b.status)) return err(res, 400, 'Name und Zu- oder Absage nötig');
      run('INSERT INTO rsvps(event_id,name,status,comment) VALUES(?,?,?,?) ON CONFLICT(event_id,name) DO UPDATE SET status=excluded.status, comment=excluded.comment, created=CURRENT_TIMESTAMP', e.id, name, b.status, str(b.comment, 300));
      return json(res, 200, { ok: true });
    }
  }
  // Ab hier nur Mitglieder dieser Gruppe
  const me = userOf(req, g); if (!me) return err(res, 401, 'Bitte anmelden');
  const ev = i => one('SELECT * FROM events WHERE id=? AND group_id=?', +i, g.id);
  if (r === 'logout' && m === 'POST') { run('DELETE FROM sessions WHERE token=?', cookies(req).sid); return json(res, 200, { ok: true }, { 'Set-Cookie': `sid=; Path=${sidPath}; Max-Age=0` }); }
  if (r === 'me') {
    if (m === 'GET') return json(res, 200, { name: me.name, group: g.name, members: q('SELECT name FROM users WHERE group_id=? ORDER BY id', g.id).map(u => u.name), categories: g.categories, games: g.games, ranking_game: g.ranking_game });
    if (m === 'POST') { const b = await body(req); const u = one('SELECT pass FROM users WHERE id=?', me.id);
      if (!verify(String(b.old || ''), u.pass)) return err(res, 403, 'Altes Passwort falsch');
      if (String(b.password || '').length < 8) return err(res, 400, 'Passwort braucht mindestens 8 Zeichen');
      run('UPDATE users SET pass=? WHERE id=?', hash(b.password), me.id); return json(res, 200, { ok: true }); }
  }
  if (r === 'today' && m === 'GET') {
    const quotes = q('SELECT text FROM quotes WHERE group_id IS NULL OR group_id=? ORDER BY id', g.id), imgs = q("SELECT id,name FROM media WHERE group_id=? AND mime LIKE 'image/%' ORDER BY id", g.id);
    return json(res, 200, { quote: quotes[dayIndex(quotes.length)]?.text || '', image: imgs.length ? imgs[dayIndex(imgs.length)] : null });
  }
  if (r === 'quotes' && m === 'POST') { const b = await body(req); const t = str(b.text, 300); if (!t) return err(res, 400, 'Text fehlt');
    run('INSERT OR IGNORE INTO quotes(text,created_by,group_id) VALUES(?,?,?)', t, me.id, g.id); return json(res, 201, { ok: true }); }
  if (r === 'events') {
    if (m === 'GET' && !id) return json(res, 200, q(`SELECT e.*, u.name author, (SELECT count(*) FROM rsvps r WHERE r.event_id=e.id AND r.status='ja') yes,
      (SELECT group_concat(name, ', ') FROM rsvps r WHERE r.event_id=e.id AND r.status='ja') going,
      (SELECT status FROM rsvps r WHERE r.event_id=e.id AND r.name=?) mine,
      (SELECT count(*) FROM media x WHERE x.event_id=e.id) media FROM events e LEFT JOIN users u ON u.id=e.created_by WHERE e.group_id=? ORDER BY e.date DESC`, me.name, g.id));
    if (id && !ev(id)) return err(res, 404, 'Nicht gefunden');
    if (m === 'GET' && sub === 'ics') return ics(res, ev(id));
    if (m === 'GET' && sub === 'rsvps') return json(res, 200, q('SELECT name,status,comment,created FROM rsvps WHERE event_id=? ORDER BY created', +id));
    if (id && sub === 'rsvp') {
      if (m === 'DELETE') { run('DELETE FROM rsvps WHERE event_id=? AND name=?', +id, me.name); return json(res, 200, { ok: true }); }
      const b = await body(req); if (!['ja', 'nein'].includes(b.status)) return err(res, 400, 'Zu- oder Absage nötig');
      run('INSERT INTO rsvps(event_id,name,status,comment) VALUES(?,?,?,?) ON CONFLICT(event_id,name) DO UPDATE SET status=excluded.status, comment=excluded.comment, created=CURRENT_TIMESTAMP', +id, me.name, b.status, str(b.comment, 300));
      return json(res, 200, { ok: true });
    }
    if (m === 'POST' && id && sub === 'invite') { run('UPDATE events SET invite=? WHERE id=?', tok(), +id); return json(res, 200, one('SELECT invite FROM events WHERE id=?', +id)); }
    if (m === 'POST' || m === 'PUT') {
      const b = await body(req);
      const v = [str(b.title, 120), g.categories.includes(b.category) ? b.category : (g.categories.at(-1) || 'Sonstiges'), str(b.date, 20), str(b.place, 120), str(b.description, 2000), links(b.links),
        one("SELECT id FROM media WHERE id=? AND group_id=? AND mime LIKE 'image/%'", +b.image_id || 0, g.id)?.id ?? null];
      if (!v[0] || !v[2]) return err(res, 400, 'Titel und Datum nötig');
      if (m === 'PUT' && id) { run('UPDATE events SET title=?,category=?,date=?,place=?,description=?,links=?,image_id=? WHERE id=?', ...v, +id); return json(res, 200, { ok: true }); }
      const x = run('INSERT INTO events(title,category,date,place,description,links,image_id,invite,created_by,group_id) VALUES(?,?,?,?,?,?,?,?,?,?)', ...v, tok(), me.id, g.id);
      return json(res, 201, { id: Number(x.lastInsertRowid) });
    }
    if (m === 'DELETE' && id) { run('DELETE FROM events WHERE id=?', +id); return json(res, 204); }
  }
  if (r === 'games') {
    if (m === 'GET') return json(res, 200, q('SELECT x.*, u.name author FROM games x LEFT JOIN users u ON u.id=x.created_by WHERE x.group_id=? ORDER BY played DESC, x.id DESC LIMIT 300', g.id));
    if (m === 'POST') { const b = await body(req); const p1 = str(b.player1, 60), p2 = str(b.player2, 60), w = str(b.winner, 60);
      if (!g.games.includes(b.game) || !p1 || !p2 || p1 === p2 || ![p1, p2].includes(w)) return err(res, 400, 'Spiel, zwei verschiedene Spieler und Sieger nötig');
      run('INSERT INTO games(game,player1,player2,winner,result,played,created_by,group_id) VALUES(?,?,?,?,?,?,?,?)', b.game, p1, p2, w, str(b.result, 30), str(b.played, 10) || new Date().toISOString().slice(0, 10), me.id, g.id);
      return json(res, 201, { ok: true }); }
    if (m === 'DELETE' && id) { run('DELETE FROM games WHERE id=? AND group_id=?', +id, g.id); return json(res, 204); }
  }
  if (r === 'ranking' && m === 'GET') return json(res, 200, ranking(g));
  if (r === 'media') {
    if (m === 'GET') return json(res, 200, q('SELECT x.id,x.name,x.mime,x.size,x.event_id,x.created,u.name author FROM media x LEFT JOIN users u ON u.id=x.created_by WHERE x.group_id=? ORDER BY x.id DESC', g.id));
    if (m === 'PUT') {
      const name = str(url.searchParams.get('name'), 200), ext = path.extname(name).toLowerCase();
      if (!TYPES[ext]) return err(res, 415, 'Erlaubt: Bilder, Videos (mp4, mov, webm) und PDFs');
      if (+req.headers['content-length'] > MAX_UPLOAD) return err(res, 413, 'Datei zu groß');
      const evid = ev(url.searchParams.get('event') || 0)?.id ?? null;
      const file = tok() + ext, dest = path.join(MEDIA, file), out = fs.createWriteStream(dest); let size = 0, bad = false;
      req.on('data', c => { size += c.length; if (size > MAX_UPLOAD && !bad) { bad = true; req.unpipe(out); out.destroy(); fs.rm(dest, () => {}); err(res, 413, 'Datei zu groß'); } });
      req.pipe(out); out.on('finish', () => { if (bad) return;
        const x = run('INSERT INTO media(file,name,mime,size,event_id,created_by,group_id) VALUES(?,?,?,?,?,?,?)', file, name, TYPES[ext], size, evid, me.id, g.id);
        json(res, 201, { id: Number(x.lastInsertRowid) }); });
      return;
    }
    if (m === 'POST' && id) { const b = await body(req); run('UPDATE media SET event_id=? WHERE id=? AND group_id=?', ev(b.event_id || 0)?.id ?? null, +id, g.id); return json(res, 200, { ok: true }); }
    if (m === 'DELETE' && id) { const x = one('SELECT file FROM media WHERE id=? AND group_id=?', +id, g.id); if (x) { fs.rm(path.join(MEDIA, x.file), () => {}); run('DELETE FROM media WHERE id=?', +id); } return json(res, 204); }
  }
  if (r === 'posts') {
    const post = i => one('SELECT id FROM posts WHERE id=? AND group_id=?', +i, g.id);
    if (m === 'GET') return json(res, 200, q(`SELECT p.*, u.name author, (SELECT count(*) FROM votes v WHERE v.post_id=p.id) votes,
      EXISTS(SELECT 1 FROM votes v WHERE v.post_id=p.id AND v.user_id=?) voted FROM posts p LEFT JOIN users u ON u.id=p.created_by WHERE p.group_id=? ORDER BY p.id DESC`, me.id, g.id));
    if (id && !post(id)) return err(res, 404, 'Nicht gefunden');
    if (m === 'POST' && id && sub === 'vote') { if (!run('DELETE FROM votes WHERE post_id=? AND user_id=?', +id, me.id).changes) run('INSERT INTO votes VALUES(?,?)', +id, me.id); return json(res, 200, { ok: true }); }
    if (m === 'POST') { const b = await body(req); const t = str(b.title, 150);
      if (!t || !['news', 'idee'].includes(b.type)) return err(res, 400, 'Titel und Typ nötig');
      run('INSERT INTO posts(type,title,text,created_by,group_id) VALUES(?,?,?,?,?)', b.type, t, str(b.text, 3000), me.id, g.id); return json(res, 201, { ok: true }); }
    if (m === 'DELETE' && id) { run('DELETE FROM posts WHERE id=?', +id); return json(res, 204); }
  }
  return err(res, 404, 'Unbekannte Anfrage');
}

async function groupRoute(req, res, g, rest, url) {
  const base = `/${g.slug}/`, p = rest.split('/').filter(Boolean);
  if (rest === 'api/gate' && req.method === 'POST') {
    const k = `g${g.id}:${req.socket.remoteAddress}`; if (limited(k)) return err(res, 429, 'Zu viele Versuche, bitte später erneut');
    const b = await body(req); if (!sitePassOk(g, String(b.password || ''))) { fail(k); return err(res, 401, 'Seitenpasswort falsch'); }
    fails.delete(k); return json(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, 'gate', gateVal(g), base, 90 * 86400) });
  }
  if (rest === 'manifest.webmanifest') return json(res, 200, { name: g.name, short_name: g.name, start_url: base, scope: base, display: 'standalone', background_color: '#14181f', theme_color: '#14181f', lang: 'de', icons: [{ src: base + 'icon.svg', sizes: 'any', type: 'image/svg+xml' }] }, { 'Content-Type': 'application/manifest+json' });
  const OPEN = ['gate', 'style.css', 'theme.js', 'icon.svg'];
  const isInvite = p[0] === 'e' || (p[0] === 'api' && p[1] === 'invite') || rest === 'invite.js';
  if (!OPEN.includes(rest) && !(g.invite_open && isInvite) && !safeEq(cookies(req).gate || '', gateVal(g))) {
    if (p[0] === 'api' || p[0] === 'file') return err(res, 403, 'Seitenpasswort nötig');
    return redirect(res, base + 'gate?next=' + encodeURIComponent(url.pathname + url.search));
  }
  if (rest === 'gate') return page(res, 'gate.html', base, g);
  if (p[0] === 'api') return groupApi(req, res, g, p.slice(1), url);
  if (p[0] === 'file' && p[1]) return sendMedia(req, res, g, p[1]);
  if (rest === '' || rest === 'index.html') return page(res, 'index.html', base, g);
  if (p[0] === 'e') return page(res, 'invite.html', base, g);
  if (rest === 'setup') return page(res, 'setup.html', base, g);
  return asset(res, rest);
}

// Löschen: erst Inhalte, dann Nutzer (ältere Tabellen haben created_by ohne ON DELETE)
function detachUser(uid) { for (const t of ['events', 'games', 'media', 'posts', 'quotes']) run(`UPDATE ${t} SET created_by=NULL WHERE created_by=?`, uid); }
function deleteGroup(gid) {
  for (const x of q('SELECT file FROM media WHERE group_id=?', gid)) fs.rm(path.join(MEDIA, x.file), () => {});
  db.exec('BEGIN');
  try { run('UPDATE events SET image_id=NULL WHERE group_id=?', gid);
    for (const t of ['media', 'events', 'games', 'posts', 'quotes']) run(`DELETE FROM ${t} WHERE group_id=?`, gid);
    for (const u of q('SELECT id FROM users WHERE group_id=?', gid)) { detachUser(u.id); run('DELETE FROM users WHERE id=?', u.id); }
    run('DELETE FROM groups WHERE id=?', gid); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}
// ---- Admin ----
const adminVal = () => hmac('admin:' + ADMIN_PASSWORD);
const isAdmin = req => ADMIN_PASSWORD && safeEq(cookies(req).adm || '', adminVal());
const slugOk = s => /^[a-z0-9][a-z0-9-]{1,30}$/.test(s) && !RESERVED.includes(s);
function groupOut(g) {
  const c = gcfg(g);
  return { id: g.id, slug: g.slug, name: g.name, emoji: g.emoji, theme: g.theme, invite_open: c.invite_open, categories: c.categories, games: c.games, ranking_game: g.ranking_game,
    site_pass_set: !!g.site_pass || g.id === 1, site_pass_env: !g.site_pass && g.id === 1,
    counts: { members: one('SELECT count(*) n FROM users WHERE group_id=?', g.id).n, events: one('SELECT count(*) n FROM events WHERE group_id=?', g.id).n,
      games: one('SELECT count(*) n FROM games WHERE group_id=?', g.id).n, media: one('SELECT count(*) n FROM media WHERE group_id=?', g.id).n } };
}
async function adminRoute(req, res, rest) {
  if (!ADMIN_PASSWORD) return err(res, 404, 'Admin-Bereich ist aus (ADMIN_PASSWORD fehlt)');
  const p = rest.split('/').filter(Boolean), m = req.method;
  if (p[0] !== 'api') return rest === '' ? page(res, 'admin.html', '/admin/', null) : asset(res, rest);
  const [, r, id, sub] = p;
  if (r === 'login' && m === 'POST') {
    const k = 'a:' + req.socket.remoteAddress; if (limited(k)) return err(res, 429, 'Zu viele Versuche, bitte später erneut');
    const b = await body(req); if (!safeEq(String(b.password || ''), ADMIN_PASSWORD)) { fail(k); return err(res, 401, 'Admin-Passwort falsch'); }
    fails.delete(k); return json(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, 'adm', adminVal(), '/admin/', 12 * 3600) });
  }
  if (!isAdmin(req)) return err(res, 401, 'Bitte als Admin anmelden');
  if (r === 'logout') return json(res, 200, { ok: true }, { 'Set-Cookie': 'adm=; Path=/admin/; Max-Age=0' });
  if (r === 'settings') {
    if (m === 'GET') return json(res, 200, { default_group: setting('default_group') || '', themes: THEMES });
    if (m === 'PUT') { const b = await body(req); const s = str(b.default_group, 40); if (s && !groupBySlug(s)) return err(res, 400, 'Gruppe unbekannt'); setting('default_group', s); return json(res, 200, { ok: true }); }
  }
  if (r === 'groups') {
    if (m === 'GET' && !id) return json(res, 200, q('SELECT * FROM groups ORDER BY id').map(groupOut));
    const g = id ? one('SELECT * FROM groups WHERE id=?', +id) : null; if (id && !g) return err(res, 404, 'Gruppe unbekannt');
    if (sub === 'members') {
      if (m === 'GET') return json(res, 200, q('SELECT id,name, pass IS NOT NULL AS active, setup IS NOT NULL AS pending FROM users WHERE group_id=? ORDER BY id', g.id));
      if (m === 'POST') { const b = await body(req); const n = str(b.name, 40); if (!n) return err(res, 400, 'Name fehlt');
        if (one('SELECT 1 x FROM users WHERE group_id=? AND name=?', g.id, n)) return err(res, 409, 'Name gibt es in dieser Gruppe schon');
        const t = tok(); run('INSERT INTO users(group_id,name,setup) VALUES(?,?,?)', g.id, n, t); return json(res, 201, { setup: `/${g.slug}/setup?t=${t}` }); }
    }
    if (m === 'POST' || m === 'PUT') {
      const b = await body(req), slug = str(b.slug, 31).toLowerCase();
      if (!slugOk(slug)) return err(res, 400, 'Pfad: 2–31 Zeichen, nur a–z, 0–9 und -, nicht admin/api/health');
      const other = groupBySlug(slug); if (other && other.id !== g?.id) return err(res, 409, 'Pfad ist schon vergeben');
      const name = str(b.name, 60); if (!name) return err(res, 400, 'Name fehlt');
      const cats = list(b.categories), games = list(b.games), rg = str(b.ranking_game, 30) || games[0] || 'Dart';
      if (!cats.length) return err(res, 400, 'Mindestens eine Kategorie');
      const pw = String(b.site_password || ''); if (pw && pw.length < 8) return err(res, 400, 'Seitenpasswort braucht mindestens 8 Zeichen');
      const v = [slug, name, str(b.emoji, 8) || '🍻', THEMES.includes(b.theme) ? b.theme : 'gold', b.invite_open === false ? 0 : 1, JSON.stringify(cats), JSON.stringify(games.length ? games : [rg]), rg];
      if (m === 'POST') { if (!pw) return err(res, 400, 'Seitenpasswort nötig');
        const x = run('INSERT INTO groups(slug,name,emoji,theme,invite_open,categories,games,ranking_game,site_pass) VALUES(?,?,?,?,?,?,?,?,?)', ...v, hash(pw));
        return json(res, 201, groupOut(one('SELECT * FROM groups WHERE id=?', Number(x.lastInsertRowid)))); }
      run('UPDATE groups SET slug=?,name=?,emoji=?,theme=?,invite_open=?,categories=?,games=?,ranking_game=? WHERE id=?', ...v, g.id);
      if (pw) run('UPDATE groups SET site_pass=? WHERE id=?', hash(pw), g.id);
      return json(res, 200, groupOut(one('SELECT * FROM groups WHERE id=?', g.id)));
    }
    if (m === 'DELETE' && g) { const b = await body(req);
      if (g.id === 1) return err(res, 400, 'Die erste Gruppe kann nicht gelöscht werden');
      if (b.confirm !== g.slug) return err(res, 400, 'Zum Löschen den Pfad der Gruppe eintippen');
      deleteGroup(g.id); if (setting('default_group') === g.slug) setting('default_group', ''); return json(res, 204); }
  }
  if (r === 'members' && id) {
    const u = one('SELECT u.*, g.slug FROM users u JOIN groups g ON g.id=u.group_id WHERE u.id=?', +id); if (!u) return err(res, 404, 'Mitglied unbekannt');
    if (m === 'POST' && sub === 'setup') { const t = tok(); run('UPDATE users SET setup=? WHERE id=?', t, u.id); return json(res, 200, { setup: `/${u.slug}/setup?t=${t}` }); }
    if (m === 'DELETE') { detachUser(u.id); run('DELETE FROM users WHERE id=?', u.id); return json(res, 204); }
  }
  return err(res, 404, 'Unbekannte Anfrage');
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), parts = url.pathname.split('/'), first = parts[1] || '';
    if (url.pathname === '/health') { one('SELECT 1 x'); return json(res, 200, { status: 'ok' }); }
    if (first === 'admin') return parts.length === 2 ? redirect(res, '/admin/') : await adminRoute(req, res, parts.slice(2).join('/'));
    if (first === '') { const d = setting('default_group'); if (d && groupBySlug(d)) return redirect(res, `/${d}/`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...HDR }); return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>hAI</title><body style="font-family:system-ui;background:#14181f;color:#e8ecf2;display:grid;place-items:center;height:100vh;margin:0"><p>🍻 Bitte den Link deiner Gruppe verwenden.</p>'); }
    const row = groupBySlug(first);
    if (!row) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...HDR }); return res.end('Nicht gefunden'); }
    if (parts.length === 2) return redirect(res, `/${first}/${url.search}`);
    return await groupRoute(req, res, gcfg(row), parts.slice(2).join('/'), url);
  } catch (e) { console.error(e); if (!res.headersSent) err(res, e.message === 'JSON ungültig' || e.message === 'zu groß' ? 400 : 500, e.message); }
}).listen(PORT, () => console.log(`hAI.Männerabend läuft auf Port ${PORT}. Gruppen: ${q('SELECT slug FROM groups ORDER BY id').map(g => '/' + g.slug).join(', ')}${ADMIN_PASSWORD ? ', Admin: /admin' : ''}`));
setInterval(() => run('DELETE FROM sessions WHERE expires<?', Date.now()), 36e5).unref();
