/**
 * LabFlow Server — Node.js 내장 모듈만 사용 (npm install 불필요)
 * 실행: node server.js
 */
const http = require('http');
const fs   = require('fs');
const path = require('path');
const os   = require('os');

const PORT       = 80;
const DB_FILE    = path.join(__dirname, 'labflow-data.json');
const HTML       = path.join(__dirname, '..', 'lab-handover.html');
const BACKUP_DIR = path.join(__dirname, 'backups');
const UPLOAD_DIR = path.join(__dirname, 'uploads');

// ==================== 백업 ====================
function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
}
function doBackup() {
  try {
    if (!fs.existsSync(DB_FILE)) return;
    ensureBackupDir();
    const stamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const dest  = path.join(BACKUP_DIR, `labflow-data-${stamp}.json`);
    fs.copyFileSync(DB_FILE, dest);
    console.log(`[Backup] saved → ${dest}`);
  } catch(e) { console.error('[Backup] error:', e.message); }
}
let backupTimer = null;
function scheduleBackupSoon() {
  // 데이터 변경 후 30초 디바운스 백업 — 당일 백업 파일을 최신 상태로 유지
  if (backupTimer) clearTimeout(backupTimer);
  backupTimer = setTimeout(() => { backupTimer = null; doBackup(); }, 30 * 1000);
}
function startBackupLoop() {
  // 시작 시 1회 + 30분 주기. setInterval은 절전에서 깨어나면 다음 틱에 실행되므로,
  // 자정 setTimeout과 달리 PC 절전으로 인한 누락이 없고 날짜가 바뀌면 새 날짜 파일이 생성됨.
  doBackup();
  setInterval(doBackup, 30 * 60 * 1000);
}

// ==================== 데이터 저장소 (JSON 파일) ====================
function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const d = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (!d.files)    d.files    = [];
      if (!d.posts)    d.posts    = [];
      if (!d.cvrs)     d.cvrs     = [];
      if (!d.holds)    d.holds    = [];
      if (!d.worklogs) d.worklogs = [];
      return d;
    }
  } catch(e) {}
  return { handovers:[], specimens:[], calls:[], posts:[], cvrs:[], holds:[], worklogs:[], settings:{}, files:[] };
}
function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
  scheduleBackupSoon(); // 저장할 때마다 당일 백업 갱신(디바운스)
}
let db = loadDB();

// ==================== SSE 클라이언트 (sid → res 맵핑) ====================
const clients = new Map();
function broadcast(event, data, skipSid = null) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  clients.forEach((res, sid) => {
    if (skipSid && sid === skipSid) return;
    try { res.write(msg); } catch(e) {}
  });
}

// ==================== 유틸 ====================
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch(e) { resolve({}); } });
    req.on('error', reject);
  });
}
function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}
function parseURL(req) {
  return new URL(req.url, `http://localhost:${PORT}`);
}

// ==================== HTTP 서버 ====================
const server = http.createServer(async (req, res) => {
  const u = parseURL(req);
  const method = req.method;

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  // ── 헬스체크
  if (u.pathname === '/api/health' && method === 'GET') {
    return send(res, 200, { ok:true, clients:clients.size,
      handovers:db.handovers.length, specimens:db.specimens.length, calls:db.calls.length });
  }

  // ── SSE
  if (u.pathname === '/api/events' && method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(': ping\n\n');
    const sid = u.searchParams.get('sid') || `anon_${Date.now()}_${Math.random()}`;
    clients.set(sid, res);
    console.log(`[SSE] connected sid=${sid} (${clients.size} clients)`);
    req.on('close', () => { clients.delete(sid); console.log(`[SSE] disconnected sid=${sid} (${clients.size} clients)`); });
    return;
  }

  // ── 로컬 라이브러리 (오프라인용)
  if (u.pathname.startsWith('/libs/')) {
    const filename = path.basename(u.pathname);
    const libPath = path.join(__dirname, '..', 'libs', filename);
    try {
      const data = fs.readFileSync(libPath);
      res.writeHead(200, { 'Content-Type': 'application/javascript' });
      return res.end(data);
    } catch(e) {
      res.writeHead(404); return res.end('lib not found: ' + filename);
    }
  }

  // ── 프론트엔드 HTML
  if (u.pathname === '/' || u.pathname === '/index.html') {
    try {
      const html = fs.readFileSync(HTML, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    } catch(e) {
      res.writeHead(404); return res.end('lab-handover.html not found');
    }
  }

  // ── 레코드 CRUD  /api/records/:type  /api/records/:type/:id
  // id 세그먼트는 [^/]+ 로 매칭 (한글 파트명이 든 worklog id가 퍼센트 인코딩되어 들어오므로 \w로는 매칭 안 됨)
  const m = u.pathname.match(/^\/api\/records\/(handovers?|specimens?|calls?|posts?|cvrs?|holds?|worklogs?)(\/([^/]+))?$/);
  if (m) {
    // 타입 정규화
    const typeRaw = m[1];
    const type = typeRaw.endsWith('s') ? typeRaw : typeRaw + 's'; // handover→handovers 등
    const id = m[3] ? decodeURIComponent(m[3]) : m[3]; // %ED%98%88... → 혈액

    if (!db[type]) return send(res, 400, { error: 'unknown type' });

    // GET 목록
    if (method === 'GET' && !id) {
      return send(res, 200, db[type]);
    }
    // POST 추가
    if (method === 'POST') {
      const record = await readBody(req);
      if (!record.id) return send(res, 400, { error: 'id required' });
      if (db[type].find(r => r.id === record.id)) return send(res, 409, { error: 'duplicate id' });
      db[type].unshift(record);
      saveDB(db);
      broadcast('record:add', { type, record });
      return send(res, 201, record);
    }
    // PUT 수정
    if (method === 'PUT' && id) {
      const body = await readBody(req);
      const { _version, ...record } = body;
      const idx = db[type].findIndex(r => r.id === id);
      if (idx === -1) return send(res, 404, { error: 'not found' });
      const existing = db[type][idx];
      // 버전 충돌 체크
      if (_version !== undefined && existing._version !== undefined && existing._version !== _version) {
        return send(res, 409, { error: 'conflict', latest: existing });
      }
      const updated = { ...existing, ...record, _version: (existing._version||1) + 1 };
      db[type][idx] = updated;
      saveDB(db);
      broadcast('record:update', { type, record: updated });
      return send(res, 200, updated);
    }
    // DELETE (handovers는 공지만, worklogs는 불가, posts는 제약 없음)
    if (method === 'DELETE' && id) {
      const idx = db[type].findIndex(r => r.id === id);
      if (idx === -1) return send(res, 404, { error: 'not found' });
      if (type === 'handovers' && db[type][idx].type !== 'notice')
        return send(res, 403, { error: 'cannot delete handover records' });
      if (type === 'worklogs')
        return send(res, 403, { error: 'cannot delete worklogs' });
      db[type].splice(idx, 1);
      saveDB(db);
      broadcast('record:delete', { type, id });
      return send(res, 200, { ok: true });
    }
  }

  // ── 설정  /api/settings/:key
  const sm = u.pathname.match(/^\/api\/settings\/(.+)$/);
  if (sm) {
    const key = sm[1];
    if (method === 'GET') return send(res, 200, db.settings[key] ?? null);
    if (method === 'PUT') {
      const val = await readBody(req);
      db.settings[key] = val;
      saveDB(db);
      const senderSid = req.headers['x-session-id'] || '';
      broadcast('settings:update', { key, value: val }, senderSid);
      return send(res, 200, { ok: true });
    }
  }

  // ── 파일 목록  GET /api/files  (hidden: 인계 첨부 이미지 등 숨김)
  if (u.pathname === '/api/files' && method === 'GET') {
    return send(res, 200, (db.files || []).filter(f => !f.hidden));
  }

  // ── 파일 업로드  POST /api/files/upload
  if (u.pathname === '/api/files/upload' && method === 'POST') {
    const { name, type, description, author, data, hidden } = await readBody(req);
    if (!name || !data) return send(res, 400, { error: 'name and data required' });
    if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const id = String(Date.now()) + Math.floor(Math.random()*1000);
    const ext = path.extname(name) || '';
    const storedName = `${id}${ext}`;
    const base64 = data.includes(',') ? data.split(',')[1] : data;
    try {
      fs.writeFileSync(path.join(UPLOAD_DIR, storedName), Buffer.from(base64, 'base64'));
    } catch(e) { return send(res, 500, { error: 'file save failed: ' + e.message }); }
    const meta = {
      id, originalName: name, storedName,
      type: type || 'application/octet-stream',
      size: Buffer.byteLength(base64, 'base64'),
      description: description || '', author: author || '',
      createdAt: new Date().toISOString()
    };
    if (hidden) meta.hidden = true;
    if (!db.files) db.files = [];
    db.files.unshift(meta);
    saveDB(db);
    if (!hidden) broadcast('file:add', meta);  // 숨김 파일은 문서함 실시간 목록에 반영 안함
    return send(res, 201, meta);
  }

  // ── 파일 다운로드/삭제  /api/files/:id
  const fmatch = u.pathname.match(/^\/api\/files\/([^/]+)$/);
  if (fmatch) {
    const fid = fmatch[1];
    const meta = (db.files||[]).find(f => f.id === fid);
    if (method === 'GET') {
      if (!meta) { res.writeHead(404); return res.end('Not found'); }
      const fp = path.join(UPLOAD_DIR, meta.storedName);
      if (!fs.existsSync(fp)) { res.writeHead(404); return res.end('File missing'); }
      const fileData = fs.readFileSync(fp);
      const enc = encodeURIComponent(meta.originalName);
      res.writeHead(200, {
        'Content-Type': meta.type || 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${enc}`,
        'Content-Length': fileData.length,
        'Access-Control-Allow-Origin': '*',
      });
      return res.end(fileData);
    }
    if (method === 'DELETE') {
      const idx = (db.files||[]).findIndex(f => f.id === fid);
      if (idx === -1) return send(res, 404, { error: 'not found' });
      const wasHidden = !!db.files[idx].hidden;
      const fp = path.join(UPLOAD_DIR, db.files[idx].storedName);
      if (fs.existsSync(fp)) { try { fs.unlinkSync(fp); } catch(e) {} }
      db.files.splice(idx, 1);
      saveDB(db);
      if (!wasHidden) broadcast('file:delete', { id: fid });
      return send(res, 200, { ok: true });
    }
  }

  // ── 백업 다운로드  GET /api/backup
  if (u.pathname === '/api/backup' && method === 'GET') {
    try {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="labflow-backup-${stamp}.json"`,
        'Access-Control-Allow-Origin': '*',
      });
      return res.end(data);
    } catch(e) { res.writeHead(500); return res.end('backup read error'); }
  }

  // ── 백업 목록  GET /api/backup/list
  if (u.pathname === '/api/backup/list' && method === 'GET') {
    ensureBackupDir();
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => f.startsWith('labflow-data-') && f.endsWith('.json'))
      .sort().reverse()
      .map(f => ({ name: f, size: fs.statSync(path.join(BACKUP_DIR, f)).size, mtime: fs.statSync(path.join(BACKUP_DIR, f)).mtime }));
    return send(res, 200, files);
  }

  res.writeHead(404); res.end('Not found');
});

// ==================== 시작 ====================
server.listen(PORT, '0.0.0.0', () => {
  startBackupLoop();    // 시작 시 1회 + 30분 주기 + 저장 후 디바운스 백업
  const ips = [];
  Object.values(os.networkInterfaces()).forEach(list =>
    list.forEach(i => { if (i.family === 'IPv4' && !i.internal) ips.push(i.address); })
  );
  console.log('\n========================================');
  console.log('  LabFlow Server (no dependencies)');
  console.log('========================================');
  console.log(`  Local:   http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  Network: http://${ip}:${PORT}`));
  console.log('\n  Open the Network address on other PCs.');
  console.log('  Ctrl+C to stop.\n');
});
