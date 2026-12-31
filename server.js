// hAI.Maennergruppe – minimaler Server ohne Abhängigkeiten
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = process.env.PORT || 8080;
const DATA = process.env.DATA_DIR || '/data';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const FILE = path.join(DATA, 'db.json');
const empty = { members: [], scores: [], news: [], events: [] };
const SEED = process.env.SEED_DEMO === 'true';
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { if (SEED) { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'seed.json'), 'utf8')); } catch {} } return structuredClone(empty); } };
const save = d => { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(d, null, 2)); fs.renameSync(FILE + '.tmp', FILE); };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(type === 'application/json' ? JSON.stringify(body) : body); };
const authed = req => ADMIN_TOKEN && crypto.timingSafeEqual(Buffer.from(String(req.headers['authorization'] || '').padEnd(200)), Buffer.from(('Bearer ' + ADMIN_TOKEN).padEnd(200)));
const COLL = ['members', 'scores', 'news', 'events'];
const GAMES = ['Dart', 'Billard', 'Kicker'];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const [, api, coll, id] = url.pathname.split('/');
  if (url.pathname === '/health') return send(res, 200, { status: 'ok' });
  if (api === 'api') {
    if (!COLL.includes(coll)) return send(res, 404, { error: 'unbekannt' });
    const db = load();
    if (req.method === 'GET') return send(res, 200, db[coll]);
    if (!authed(req)) return send(res, 401, { error: 'Admin-Token fehlt oder falsch' });
    if (req.method === 'DELETE' && id) { db[coll] = db[coll].filter(x => x.id !== id); save(db); return send(res, 204, ''); }
    if (req.method === 'POST') {
      let b = ''; req.on('data', c => { b += c; if (b.length > 1e5) req.destroy(); });
      return req.on('end', () => {
        let o; try { o = JSON.parse(b); } catch { return send(res, 400, { error: 'JSON ungültig' }); }
        if (coll === 'scores' && !GAMES.includes(o.game)) return send(res, 400, { error: 'Spiel muss Dart, Billard oder Kicker sein' });
        o.id = crypto.randomUUID(); o.created = new Date().toISOString();
        db[coll].unshift(o); save(db); send(res, 201, o);
      });
    }
    return send(res, 405, { error: 'Methode nicht erlaubt' });
  }
  const f = path.join(__dirname, 'public', path.normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[\/\\])+/, ''));
  fs.readFile(f, (e, d) => e ? send(res, 404, 'Nicht gefunden', 'text/plain') : send(res, 200, d, mime[path.extname(f)] || 'application/octet-stream'));
}).listen(PORT, () => console.log(`hAI.Maennergruppe läuft auf Port ${PORT}`));
