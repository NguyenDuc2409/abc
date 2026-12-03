'use strict';
// Máy chủ relay cho Salem 1692: phục vụ index.html và chuyển tin nhắn giữa người chơi
// theo từng phòng (SSE + POST). Không cần thư viện ngoài. Toàn bộ trạng thái nằm trong bộ nhớ,
// nên chỉ chạy MỘT tiến trình (một instance).
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 3000, HOST = '0.0.0.0';
const INDEX_PATH = path.join(__dirname, 'index.html');
const NAME_RE = /^[a-z0-9][a-z0-9_.-]{0,47}$/, PID_RE = /^[a-z0-9]{6,24}$/, TOPIC_RE = /^[a-z][a-z0-9_.-]{0,31}$/, KEY_RE = /^[a-zA-Z0-9_]{1,24}$/;
const MAX_ROOMS = 300, MAX_PEERS = 40, MAX_BODY = 8192, MAX_PRES = 2048, GRACE = 30000;
const rooms = new Map(); // tên phòng -> { peers: Map(pid -> peer), t }

function getRoom(name) {
  let r = rooms.get(name);
  if (!r) { if (rooms.size >= MAX_ROOMS) return null; r = { peers: new Map(), t: null }; rooms.set(name, r); }
  return r;
}
function send(peer, ev, obj) { if (!peer.res) return; try { peer.res.write('event: ' + ev + '\ndata: ' + JSON.stringify(obj) + '\n\n'); } catch (e) {} }
function bcPeers(r) {
  if (r.t) return;
  r.t = setTimeout(() => {
    r.t = null;
    const list = [...r.peers.values()].map(p => ({ peer: p.pid, presence: p.presence }));
    for (const p of r.peers.values()) send(p, 'peers', list);
  }, 40);
}
function dropPeer(name, r, pid) {
  r.peers.delete(pid); bcPeers(r);
  if (!r.peers.size && rooms.get(name) === r) rooms.delete(name);
}
const buckets = new Map();
function allow(pid) {
  const t = Math.floor(Date.now() / 1000), b = buckets.get(pid);
  if (!b || b.t !== t) { buckets.set(pid, { t, n: 1 }); return true; }
  return ++b.n <= 400;
}
setInterval(() => { const t = Math.floor(Date.now() / 1000) - 5; for (const [k, b] of buckets) if (b.t < t) buckets.delete(k); }, 10000);

function readBody(req, cb) {
  let n = 0; const chunks = []; let dead = false;
  req.on('data', c => { n += c.length; if (n > MAX_BODY) { dead = true; req.destroy(); return; } chunks.push(c); });
  req.on('end', () => { if (dead) return; try { cb(null, JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { cb(e); } });
}
function reply(res, code, body) { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(body || ''); }

function stream(req, res, u) {
  const name = u.searchParams.get('room') || '', pid = u.searchParams.get('pid') || '';
  if (!NAME_RE.test(name) || !PID_RE.test(pid)) { res.writeHead(400); return res.end(); }
  const r = getRoom(name);
  if (!r || (r.peers.size >= MAX_PEERS && !r.peers.has(pid))) { res.writeHead(503); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 1500\n\n');
  let p = r.peers.get(pid);
  if (p) { clearTimeout(p.leaveT); const old = p.res; p.res = res; if (old && old !== res) { try { old.end(); } catch (e) {} } }
  else { p = { pid, res, presence: {}, leaveT: null }; r.peers.set(pid, p); }
  send(p, 'hello', { peer: pid });
  bcPeers(r);
  const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (e) {} }, 15000);
  req.on('close', () => {
    clearInterval(hb);
    if (p.res === res) { p.res = null; p.leaveT = setTimeout(() => dropPeer(name, r, pid), GRACE); }
  });
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
    return fs.readFile(INDEX_PATH, (e, b) => {
      if (e) { res.writeHead(500); return res.end('Thiếu file index.html'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(b);
    });
  }
  if (req.method === 'GET' && u.pathname === '/healthz') { res.writeHead(200); return res.end('ok'); }
  if (req.method === 'GET' && u.pathname === '/api/stream') return stream(req, res, u);
  if (req.method === 'POST' && /^\/api\/(emit|presence|leave)$/.test(u.pathname)) {
    return readBody(req, (err, b) => {
      if (err || !b || typeof b !== 'object') return reply(res, 400, '{"error":"invalid_argument"}');
      const name = String(b.room || ''), pid = String(b.pid || '');
      if (!NAME_RE.test(name) || !PID_RE.test(pid)) return reply(res, 400, '{"error":"invalid_argument"}');
      const r = rooms.get(name), p = r && r.peers.get(pid);
      if (!p) return reply(res, 404, '{"error":"not_joined"}');
      if (!allow(pid)) return reply(res, 429, '{"error":"rate_limited"}');
      if (u.pathname === '/api/leave') { clearTimeout(p.leaveT); if (p.res) { try { p.res.end(); } catch (e) {} p.res = null; } dropPeer(name, r, pid); return reply(res, 204); }
      if (u.pathname === '/api/emit') {
        if (!TOPIC_RE.test(String(b.topic || ''))) return reply(res, 400, '{"error":"invalid_argument"}');
        for (const q of r.peers.values()) send(q, 'msg', { topic: b.topic, data: b.data === undefined ? null : b.data, peer: pid });
        return reply(res, 204);
      }
      const patch = b.patch;
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return reply(res, 400, '{"error":"invalid_argument"}');
      const np = Object.assign({}, p.presence);
      for (const k of Object.keys(patch)) { if (!KEY_RE.test(k)) continue; if (patch[k] === null) delete np[k]; else np[k] = patch[k]; }
      if (JSON.stringify(np).length > MAX_PRES) return reply(res, 400, '{"error":"invalid_argument"}');
      p.presence = np; bcPeers(r);
      return reply(res, 204);
    });
  }
  res.writeHead(404); res.end('Not found');
}).listen(PORT, HOST, () => console.log('Salem 1692 đang chạy tại cổng ' + PORT));
process.on('uncaughtException', e => console.error('Lỗi:', e));
