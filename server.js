// Servidor do RPG Maker MV Online - v1.1 (publicação online + versão do jogo para pacotes de celular)
const http = require('http');
const { Server } = require('socket.io');
const { DatabaseSync } = require('node:sqlite'); // banco embutido no Node 22+
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const PORT = Number(process.env.PORT) || 3000;

//---------------------------------------------------------------------------
// Entrega do jogo para o navegador (opcional): defina GAME_DIR (o painel faz isso)
//---------------------------------------------------------------------------
let GAME_DIR = process.env.GAME_DIR ? path.resolve(process.env.GAME_DIR) : '';
if (GAME_DIR && (__dirname + path.sep).startsWith(GAME_DIR + path.sep)) {
  // segurança: nunca servir uma pasta que contém o servidor (expõe o banco de dados)
  console.error('ERRO: a pasta do jogo contém a pasta do servidor. Jogo no navegador DESATIVADO.');
  GAME_DIR = '';
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.webm': 'video/webm', '.mp4': 'video/mp4',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2'
};
const BLOCKED_EXT = new Set(['.db', '.log', '.rpgproject']);
const COMPRESSIBLE = new Set(['.html', '.js', '.json', '.css', '.svg', '.txt']);
const gzCache = new Map();          // arquivo+versão -> conteúdo já comprimido (poupa processador)
let gzCacheBytes = 0;
const GZ_CACHE_MAX = 60 * 1024 * 1024;
const GZ_FILE_MAX = 3 * 1024 * 1024;

// ----- versão do jogo: identifica o conteúdo do projeto (dados e scripts) -----
// Os pacotes de celular guardam a versão de quando foram criados; se o servidor tiver uma versão
// mais nova, o jogo avisa o jogador que está desatualizado.
const PROTOCOL = 1;      // versão da "conversa" entre jogo e servidor
const MIN_PROTOCOL = Number(process.env.MIN_PROTOCOL) || 0;  // jogos com protocolo menor que isto são recusados (subir quando houver mudança incompatível)
let buildCache = { at: 0, value: '' };

// Estes arquivos/pastas NÃO entram nos pacotes de celular (o painel os ignora), então também não contam na versão
const BUILD_SKIP_DIRS = new Set(['.git', 'node_modules', 'save', '__MACOSX', '.vscode', '.idea']);
const BUILD_SKIP_FILES = new Set(['Game.rpgproject', 'package.json', 'Thumbs.db', '.DS_Store', 'desktop.ini']);
const BUILD_SKIP_EXT = new Set(['.rpgproject', '.bak', '.tmp', '.log']);

function computeBuild() {
  if (!GAME_DIR) return '';
  const h = crypto.createHash('sha1');
  const walk = (dir, rel) => {
    let names;
    try { names = fs.readdirSync(dir).sort(); } catch (e) { return; }
    for (const n of names) {
      const full = path.join(dir, n);
      const r = rel + '/' + n;
      let st;
      try { st = fs.statSync(full); } catch (e) { continue; }
      if (st.isDirectory()) { if (!BUILD_SKIP_DIRS.has(n)) walk(full, r); }
      else if (BUILD_SKIP_FILES.has(n) || BUILD_SKIP_EXT.has(path.extname(n).toLowerCase())) { /* fora do pacote */ }
      else if (r !== '/js/plugins.js') {   // plugins.js muda de um pacote para outro (endereço): fica de fora
        h.update(r);
        try { h.update(fs.readFileSync(full)); } catch (e) { /* ignora */ }
      }
    }
  };
  walk(path.join(GAME_DIR, 'data'), '/data');
  walk(path.join(GAME_DIR, 'js'), '/js');
  return h.digest('hex').slice(0, 10);
}

function getBuild() {
  const now = Date.now();
  if (now - buildCache.at > (Number(process.env.BUILD_CACHE_MS) || 20000)) buildCache = { at: now, value: computeBuild() };
  return buildCache.value;
}

function serveGame(req, res) {
  if (!GAME_DIR) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Servidor do jogo online. (Pasta do jogo para navegador nao configurada.)');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); return res.end();
  }
  let urlPath;
  try { urlPath = decodeURIComponent(String(req.url).split('?')[0]); }
  catch (e) { res.writeHead(400); return res.end(); }
  if (urlPath.includes('\0')) { res.writeHead(400); return res.end(); }

  if (urlPath === '/__mp/build') {   // usado pelo painel ao gerar o pacote do celular
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ build: getBuild(), protocol: PROTOCOL }));
  }
  const rel = urlPath === '/' ? '/index.html' : urlPath;
  const file = path.normalize(path.join(GAME_DIR, rel));
  const ext = path.extname(file).toLowerCase();
  const hidden = urlPath.split('/').some((seg) => seg.startsWith('.'));   // .git, .env, ...
  if ((file !== GAME_DIR && !file.startsWith(GAME_DIR + path.sep)) || BLOCKED_EXT.has(ext) || hidden) {
    res.writeHead(403); return res.end('Acesso negado');
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Nao encontrado'); }
    const etag = 'W/"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      // "no-cache" = o navegador guarda o arquivo mas sempre pergunta se mudou; se não mudou,
      // o servidor responde 304 (poucos bytes) em vez de mandar tudo de novo pela internet
      'Cache-Control': 'no-cache',
      'ETag': etag,
      'Last-Modified': st.mtime.toUTCString(),
      'Accept-Ranges': 'bytes'
    };
    const compressible = COMPRESSIBLE.has(ext);
    if (compressible) headers['Vary'] = 'Accept-Encoding';
    const hasRange = !!req.headers.range;

    if (!hasRange) {   // o navegador já tem a versão atual?
      const inm = req.headers['if-none-match'];
      const ims = req.headers['if-modified-since'];
      let same = false;
      if (inm) same = inm.split(',').some((t) => t.trim() === etag || t.trim() === '*');
      else if (ims) same = Math.floor(st.mtimeMs / 1000) <= Math.floor(Date.parse(ims) / 1000);
      if (same) {
        res.writeHead(304, { 'ETag': etag, 'Last-Modified': headers['Last-Modified'],
                             'Cache-Control': headers['Cache-Control'], 'Vary': headers['Vary'] || 'Accept-Encoding' });
        return res.end();
      }
    }

    // texto (html, js, json...) vai comprimido: bem menor para baixar
    if (!hasRange && compressible && st.size > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      headers['Content-Encoding'] = 'gzip';
      const send = (buf) => {
        headers['Content-Length'] = buf.length;
        res.writeHead(200, headers);
        if (req.method === 'HEAD') return res.end();
        res.end(buf);
      };
      const key = file + '|' + etag;
      if (gzCache.has(key)) return send(gzCache.get(key));
      if (st.size > GZ_FILE_MAX) {   // arquivo grande: comprime na hora, sem guardar
        res.writeHead(200, headers);
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(file).on('error', () => res.destroy())
          .pipe(zlib.createGzip({ level: 6 })).pipe(res);
      }
      return fs.readFile(file, (e, data) => {
        if (e) { res.writeHead(500); return res.end(); }
        zlib.gzip(data, { level: 6 }, (e2, gz) => {
          if (e2) { res.writeHead(500); return res.end(); }
          if (gzCacheBytes + gz.length <= GZ_CACHE_MAX) { gzCache.set(key, gz); gzCacheBytes += gz.length; }
          send(gz);
        });
      });
    }

    let start = 0, end = st.size - 1, status = 200;
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      if (m[1] === '') { start = Math.max(0, st.size - Number(m[2])); }
      else { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
      if (start > end || start >= st.size) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end();
      }
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(status, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
  });
}

const httpServer = http.createServer(serveGame);
const io = new Server(httpServer, { cors: { origin: '*' }, maxHttpBufferSize: 5e6 });

// Linhas "@@EVT {json}" são lidas pelo Painel do Servidor (não são para humanos)
function evt(type, data) {
  console.log('@@EVT ' + JSON.stringify(Object.assign({ type }, data || {})));
}

//---------------------------------------------------------------------------
// Banco de dados (arquivo data.db criado ao lado do server.js)
//---------------------------------------------------------------------------
const db = new DatabaseSync(path.join(__dirname, 'data.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id INTEGER NOT NULL,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    actor_id INTEGER NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    map_id INTEGER NOT NULL DEFAULT 0,
    map_name TEXT NOT NULL DEFAULT '',
    x INTEGER NOT NULL DEFAULT 0,
    y INTEGER NOT NULL DEFAULT 0,
    dir INTEGER NOT NULL DEFAULT 2,
    save TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS idx_char_account ON characters(account_id);
`);
const q = {
  find: db.prepare('SELECT * FROM accounts WHERE username = ?'),
  insert: db.prepare('INSERT INTO accounts (username, salt, hash) VALUES (?, ?, ?)')
};
const qc = {
  list: db.prepare('SELECT id, name, actor_id, level, map_name FROM characters WHERE account_id = ? ORDER BY id'),
  count: db.prepare('SELECT COUNT(*) AS n FROM characters WHERE account_id = ?'),
  byName: db.prepare('SELECT id FROM characters WHERE name = ?'),
  insert: db.prepare('INSERT INTO characters (account_id, name, actor_id) VALUES (?, ?, ?)'),
  get: db.prepare('SELECT * FROM characters WHERE id = ? AND account_id = ?'),
  del: db.prepare('DELETE FROM characters WHERE id = ? AND account_id = ?'),
  savePos: db.prepare(`UPDATE characters SET map_id = ?, x = ?, y = ?, dir = ?, map_name = ?,
                       updated_at = CURRENT_TIMESTAMP WHERE id = ?`),
  saveState: db.prepare(`UPDATE characters SET save = ?, level = ?, map_name = ?,
                         updated_at = CURRENT_TIMESTAMP WHERE id = ?`)
};

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64);
}

//---------------------------------------------------------------------------
// Jogadores online
//---------------------------------------------------------------------------
const players = new Map();        // socket.id -> personagem dentro do mundo
const onlineAccounts = new Map(); // account.id -> { sid, name }
const room = (mapId) => 'map' + mapId;
const mapAuth = new Map();        // mapId -> socket.id do "regente" (quem move os NPCs)
const mapNpcs = new Map();        // mapId -> Map(eventId -> última posição do NPC)
const monsters = new Map();       // mapId -> Map(eventId -> { st:'fight'|'dead', sid, who, until })
const chatHistory = [];           // últimas mensagens do chat global
const FIGHT_TIMEOUT_MS = 10 * 60 * 1000;   // luta travada por mais que isso é liberada
// batalha em grupo: o anfitrião (quem luta com o monstro) aceita ajudantes
const coop = new Map();           // hostSid -> { mapId, eventId, guests: Map(guestSid -> nome) }
const coopAsks = new Map();       // reqId -> pedido de ajuda aguardando resposta
let coopReqId = 1;
const MAX_GUESTS = 3;
const ASK_TIMEOUT_MS = Number(process.env.COOP_ASK_MS) || 20000;
const COOP_MAX_PAYLOAD = 60000;   // tamanho máximo de cada mensagem repassada (caracteres)
const COOP_MAX_FRAME = 300000;    // tamanho máximo de cada quadro de vídeo da batalha (bytes)
const COOP_MIN_FRAME_GAP_MS = 45; // no máximo ~22 quadros por segundo por anfitrião
const MAX_ATTEMPTS = 8;
const MAX_CHARS = 3;              // personagens por conta
const MAX_SAVE_SIZE = 3000000;    // limite do "retrato" do personagem (caracteres)
const RESERVED = /^(admin|administrador|gm|system|sistema|servidor|server|moderador)$/i;

function pub(p) {
  return { id: p.id, name: p.name, mapId: p.mapId, x: p.x, y: p.y, d: p.d, cn: p.cn, ci: p.ci, ms: p.ms, b: !!p.battle };
}

// Envia ao painel a lista atual de contas logadas
function snapshot() {
  const list = [];
  for (const acc of onlineAccounts.values()) {
    const p = players.get(acc.sid);
    list.push({
      account: acc.name,
      name: p ? p.name : '',            // nome do PERSONAGEM (vazio = ainda escolhendo)
      mapId: p ? p.mapId : 0,
      mapName: p ? p.mapName : '',
      inWorld: !!p,
      battle: !!(p && p.battle)
    });
  }
  evt('online', { players: list });
}

// Grava no banco a última posição conhecida do personagem
function persistPos(p) {
  if (!p || !p.charId || !p.mapId) return;
  try {
    qc.savePos.run(p.mapId | 0, p.x | 0, p.y | 0, p.d | 0, String(p.mapName || ''), p.charId);
  } catch (e) {
    console.error('ERRO ao gravar posição de ' + p.name + ': ' + e.message);
  }
  p.dirty = false;
}

// Passa o comando dos NPCs do mapa para outro jogador que esteja nele.
// Retorna false se não há ninguém para assumir.
function handOverAuthority(mapId, fromSid) {
  let next = null;
  for (const o of players.values()) {
    if (o.mapId === mapId && o.id !== fromSid) { next = o; break; }
  }
  if (!next) return false;
  mapAuth.set(mapId, next.id);
  io.to(next.id).emit('authority', { mapId, auth: true });
  if (players.has(fromSid)) io.to(fromSid).emit('authority', { mapId, auth: false });
  return true;
}

// ----- monstros (estado único para todos: livre, lutando ou derrotado) -----
function monsterList(mapId) {
  const m = monsters.get(mapId);
  if (!m) return [];
  const now = Date.now();
  const out = [];
  for (const [i, st] of m) out.push({ i, st: st.st, who: st.who || '', ms: Math.max(0, (st.until || 0) - now) });
  return out;
}

function setMonster(mapId, i, st) {
  let m = monsters.get(mapId);
  if (!m) { m = new Map(); monsters.set(mapId, m); }
  if (st) m.set(i, st);
  else { m.delete(i); if (!m.size) monsters.delete(mapId); }
}

function broadcastMonsters(mapId, list) {
  io.to(room(mapId)).emit('monsterState', { mapId, list });
}

// jogador saiu/desconectou no meio de uma luta: o monstro fica livre de novo
function freeMonstersOf(sid) {
  for (const [mapId, m] of [...monsters]) {
    for (const [i, st] of [...m]) {
      if (st.st === 'fight' && st.sid === sid) {
        setMonster(mapId, i, null);
        broadcastMonsters(mapId, [{ i, st: 'idle' }]);
      }
    }
  }
}

// a cada segundo: monstros que renascem e lutas travadas
setInterval(() => {
  const now = Date.now();
  for (const [mapId, m] of [...monsters]) {
    for (const [i, st] of [...m]) {
      if (st.until && st.until <= now) {
        setMonster(mapId, i, null);
        broadcastMonsters(mapId, [{ i, st: 'idle' }]);
        if (st.st === 'dead') console.log('[MONSTRO] Renasceu: evento ' + i + ' (mapa ' + mapId + ')');
      }
    }
  }
}, 1000);

// Mapa vazio: esquece o regente e as posições (os NPCs recomeçam do zero)
function clearMapIfEmpty(mapId) {
  for (const o of players.values()) if (o.mapId === mapId) return;
  mapAuth.delete(mapId);
  mapNpcs.delete(mapId);
}

// ----- batalha em grupo -----
function setBattle(p, on) {
  if (!p || p.battle === on) return;
  p.battle = on;
  if (p.mapId) io.to(room(p.mapId)).emit('playerBattle', { id: p.id, on });
}

function coopOf(guestSid) {
  for (const [hostSid, c] of coop) if (c.guests.has(guestSid)) return [hostSid, c];
  return null;
}

// o convidado saiu (ou foi removido): avisa o anfitrião
function coopGuestLeft(guestSid) {
  const f = coopOf(guestSid);
  if (!f) return;
  const [hostSid, c] = f;
  c.guests.delete(guestSid);
  io.to(hostSid).emit('coop:msg', { kind: 'left', from: guestSid, data: {} });
  setBattle(players.get(guestSid), false);
}

// o anfitrião acabou/saiu: libera todos os convidados e cancela pedidos pendentes
function coopHostGone(hostSid, reason) {
  const c = coop.get(hostSid);
  if (c) {
    for (const g of c.guests.keys()) {
      io.to(g).emit('coop:msg', { kind: 'end', data: { result: 1, aborted: true, reason } });
      setBattle(players.get(g), false);
    }
    coop.delete(hostSid);
  }
  for (const [id, a] of [...coopAsks]) {
    if (a.hostSid === hostSid || a.guestSid === hostSid) {
      clearTimeout(a.timer);
      coopAsks.delete(id);
      if (a.hostSid === hostSid) io.to(a.guestSid).emit('coop:denied', { error: 'A batalha terminou.' });
      io.to(a.hostSid).emit('coop:askClosed', { reqId: id });   // fecha o aviso na tela do anfitrião
    }
  }
}

function leaveWorld(socket) {
  const p = players.get(socket.id);
  coopGuestLeft(socket.id);
  coopHostGone(socket.id, 'O anfitrião saiu do jogo.');
  freeMonstersOf(socket.id);
  socket.leave('world');
  if (p) {
    persistPos(p);
    if (p.mapId) {
      socket.to(room(p.mapId)).emit('playerLeft', p.id);
      socket.leave(room(p.mapId));
    }
  }
  players.delete(socket.id);
  socket.data.char = null;
  if (p && p.mapId) {
    if (mapAuth.get(p.mapId) === socket.id) handOverAuthority(p.mapId, socket.id);
    clearMapIfEmpty(p.mapId);
  }
}

// grava a posição de quem está andando (a cada 15 segundos)
setInterval(() => {
  for (const p of players.values()) if (p.dirty) persistPos(p);
}, 15000);

io.on('connection', (socket) => {
  console.log('[+] Conectou:', socket.id);
  socket.data.account = null;
  socket.data.char = null;
  socket.data.attempts = 0;
  socket.data.lastSaveAt = 0;

  // Atalho para eventos com resposta (ack): trata erros e valida o login
  function onAck(event, needLogin, handler) {
    socket.on(event, (d, cb) => {
      if (typeof d === 'function') { cb = d; d = {}; }
      if (typeof cb !== 'function') return;
      if (needLogin && !socket.data.account) return cb({ ok: false, error: 'Faça login primeiro.' });
      try { handler(d || {}, cb); }
      catch (e) { console.error('ERRO em ' + event + ':', e); cb({ ok: false, error: 'Erro interno do servidor.' }); }
    });
  }

  // ---------- REGISTRO ----------
  socket.on('register', (d, cb) => {
    if (typeof cb !== 'function') return;
    if (++socket.data.attempts > MAX_ATTEMPTS) {
      return cb({ ok: false, error: 'Muitas tentativas. Reinicie o jogo.' });
    }
    const username = String((d && d.username) || '').trim();
    const password = String((d && d.password) || '');

    if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
      return cb({ ok: false, error: 'Usuário: 3 a 16 letras, números ou _ (sem espaços).' });
    }
    if (password.length < 6 || password.length > 64) {
      return cb({ ok: false, error: 'A senha precisa ter de 6 a 64 caracteres.' });
    }
    if (q.find.get(username)) {
      return cb({ ok: false, error: 'Esse usuário já existe.' });
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt).toString('hex');
    try {
      q.insert.run(username, salt, hash);
    } catch (e) {
      console.error(e);
      return cb({ ok: false, error: 'Erro ao criar a conta.' });
    }
    console.log('[REGISTRO] Nova conta:', username);
    evt('register', { username });
    cb({ ok: true });
  });

  // ---------- LOGIN ----------
  socket.on('login', (d, cb) => {
    if (typeof cb !== 'function') return;
    if (++socket.data.attempts > MAX_ATTEMPTS) {
      return cb({ ok: false, error: 'Muitas tentativas. Reinicie o jogo.' });
    }
    if (socket.data.account) return cb({ ok: false, error: 'Você já está logado.' });

    if ((Number(d && d.proto) || 0) < MIN_PROTOCOL) {
      return cb({ ok: false, error: 'Seu jogo está muito desatualizado. Peça o pacote novo ao administrador.' });
    }
    const username = String((d && d.username) || '').trim();
    const password = String((d && d.password) || '');
    const bad = { ok: false, error: 'Usuário ou senha incorretos.' };

    const row = q.find.get(username);
    if (!row) return cb(bad);
    const given = hashPassword(password, row.salt);
    const stored = Buffer.from(row.hash, 'hex');
    if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) return cb(bad);

    if (onlineAccounts.has(row.id)) {
      return cb({ ok: false, error: 'Esta conta já está online.' });
    }
    socket.data.account = { id: row.id, username: row.username };
    onlineAccounts.set(row.id, { sid: socket.id, name: row.username });
    socket.data.attempts = 0;
    console.log('[LOGIN]', row.username);
    snapshot();
    cb({ ok: true, username: row.username, build: getBuild(), protocol: PROTOCOL });
  });

  socket.on('logout', () => {
    leaveWorld(socket);
    const acc = socket.data.account;
    if (acc) {
      onlineAccounts.delete(acc.id);
      socket.data.account = null;
      console.log('[LOGOUT]', acc.username);
    }
    snapshot();
  });

  // ---------- PERSONAGENS ----------
  onAck('chars:list', true, (d, cb) => {
    const rows = qc.list.all(socket.data.account.id);
    cb({
      ok: true,
      max: MAX_CHARS,
      chars: rows.map((r) => ({
        id: r.id, name: r.name, actorId: r.actor_id, level: r.level, mapName: r.map_name
      }))
    });
  });

  onAck('chars:create', true, (d, cb) => {
    if (socket.data.char) return cb({ ok: false, error: 'Volte à seleção de personagem primeiro.' });
    const acc = socket.data.account;
    const name = String(d.name || '').replace(/\s+/g, ' ').trim();
    const actorId = Number(d.actorId) | 0;

    if (!/^[\p{L}\p{N}_ -]{3,16}$/u.test(name)) {
      return cb({ ok: false, error: 'Nome: 3 a 16 letras, números, espaço, _ ou -.' });
    }
    if (RESERVED.test(name)) return cb({ ok: false, error: 'Esse nome é reservado.' });
    if (actorId < 1 || actorId > 999) return cb({ ok: false, error: 'Classe inválida.' });
    if (qc.count.get(acc.id).n >= MAX_CHARS) {
      return cb({ ok: false, error: 'Você já tem ' + MAX_CHARS + ' personagens (limite da conta).' });
    }
    if (qc.byName.get(name)) return cb({ ok: false, error: 'Esse nome de personagem já existe.' });

    qc.insert.run(acc.id, name, actorId);
    console.log('[PERSONAGEM] Criado:', name, '(conta ' + acc.username + ')');
    evt('character', { name, account: acc.username });
    cb({ ok: true });
  });

  onAck('chars:delete', true, (d, cb) => {
    if (socket.data.char) return cb({ ok: false, error: 'Volte à seleção de personagem primeiro.' });
    const acc = socket.data.account;
    const ch = qc.get.get(Number(d.id) | 0, acc.id);
    if (!ch) return cb({ ok: false, error: 'Personagem não encontrado.' });
    qc.del.run(ch.id, acc.id);
    console.log('[PERSONAGEM] Excluído:', ch.name, '(conta ' + acc.username + ')');
    evt('character', { name: ch.name, account: acc.username });
    cb({ ok: true });
  });

  // ---------- ENTRAR NO MUNDO com um personagem ----------
  onAck('enter', true, (d, cb) => {
    const acc = socket.data.account;
    if (socket.data.char) return cb({ ok: false, error: 'Você já está dentro do jogo.' });
    const ch = qc.get.get(Number(d.charId) | 0, acc.id);
    if (!ch) return cb({ ok: false, error: 'Personagem não encontrado.' });

    players.set(socket.id, {
      id: socket.id, charId: ch.id, name: ch.name, account: acc.username,
      mapId: 0, mapName: '', x: 0, y: 0, d: 2, cn: '', ci: 0, ms: 4, dirty: false
    });
    socket.data.char = { id: ch.id, name: ch.name };
    socket.join('world');
    console.log('[JOIN]', ch.name, '(conta ' + acc.username + ') | online:', players.size);
    snapshot();
    cb({
      ok: true,
      history: chatHistory.slice(-20),
      char: {
        id: ch.id, name: ch.name, actorId: ch.actor_id, level: ch.level,
        mapId: ch.map_id, x: ch.x, y: ch.y, dir: ch.dir, save: ch.save || ''
      }
    });
  });

  // volta para a tela de seleção (grava a posição)
  socket.on('chars:leave', () => {
    if (!socket.data.char) return;
    const name = socket.data.char.name;
    leaveWorld(socket);
    console.log('[-] Saiu do jogo (trocar personagem):', name, '| online:', players.size);
    snapshot();
  });

  // salvamento automático do "retrato" do personagem (nível, itens, switches...)
  socket.on('char:save', (d) => {
    const p = players.get(socket.id);
    if (!p || !d || typeof d.save !== 'string') return;
    const now = Date.now();
    if (now - socket.data.lastSaveAt < 1500) return; // evita enxurrada
    if (d.save.length > MAX_SAVE_SIZE) {
      console.error('ERRO: salvamento de ' + p.name + ' grande demais (' + d.save.length + ').');
      return;
    }
    socket.data.lastSaveAt = now;
    const level = Math.min(Math.max(Number(d.level) | 0, 1), 9999);
    const mapName = String(d.mapName || p.mapName || '').slice(0, 60);
    try {
      qc.saveState.run(d.save, level, mapName, p.charId);
    } catch (e) {
      console.error('ERRO ao salvar ' + p.name + ': ' + e.message);
    }
  });

  // ---------- CHAT GLOBAL ----------
  socket.on('chat', (d) => {
    const p = players.get(socket.id);
    if (!p) return;
    const text = String((d && d.text) || '')
      .replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!text) return;
    const now = Date.now();
    const times = (socket.data.chatTimes || []).filter((t) => now - t < 10000);
    const last = times.length ? times[times.length - 1] : 0;
    if (times.length >= 5 || now - last < 700) {
      socket.data.chatTimes = times;
      socket.emit('chatSys', { text: 'Calma! Você está mandando mensagens rápido demais.' });
      return;
    }
    times.push(now);
    socket.data.chatTimes = times;
    const msg = { from: p.name, text, t: now };
    chatHistory.push(msg);
    if (chatHistory.length > 50) chatHistory.shift();
    io.to('world').emit('chat', msg);
    console.log('[CHAT] ' + p.name + ': ' + text);
  });

  // ---------- ESTADO DE BATALHA (ícone de espadas) ----------
  socket.on('battle', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.mapId) return;
    p.battle = !!(d && d.on);
    socket.to(room(p.mapId)).emit('playerBattle', { id: p.id, on: p.battle });
    if (!p.battle) coopHostGone(socket.id, 'A batalha terminou.');
    snapshot();
  });

  // ---------- BATALHA EM GRUPO ----------
  // 1) o ajudante pede para entrar na batalha de quem está lutando com o monstro
  onAck('coop:request', true, (d, cb) => {
    const p = players.get(socket.id);
    if (!p || !p.mapId) return cb({ ok: false, error: 'Entre no jogo primeiro.' });
    if (p.battle || coopOf(socket.id)) return cb({ ok: false, error: 'Você já está em batalha.' });
    const i = Number(d.eventId) | 0;
    const cur = monsters.has(p.mapId) ? monsters.get(p.mapId).get(i) : null;
    if (!cur || cur.st !== 'fight') return cb({ ok: false, error: 'Este monstro não está em batalha.' });
    const host = players.get(cur.sid);
    if (!host || !host.battle) {
      return cb({ ok: false, error: 'A batalha ainda não começou. Tente de novo em instantes.' });
    }
    const c = coop.get(cur.sid);
    if (c && c.guests.size >= MAX_GUESTS) return cb({ ok: false, error: 'A batalha está cheia.' });
    for (const a of coopAsks.values()) {
      if (a.guestSid === socket.id) return cb({ ok: false, error: 'Você já pediu para ajudar. Aguarde a resposta.' });
      if (a.hostSid === cur.sid) {
        return cb({ ok: false, error: 'Outro jogador já está pedindo para ajudar. Tente de novo em instantes.' });
      }
    }
    const snapshot = typeof d.snapshot === 'string' && d.snapshot.length <= COOP_MAX_PAYLOAD ? d.snapshot : '';
    if (!snapshot) return cb({ ok: false, error: 'Dados do personagem inválidos.' });

    const reqId = coopReqId++;
    const timer = setTimeout(() => {
      const a = coopAsks.get(reqId);
      if (!a) return;
      coopAsks.delete(reqId);
      io.to(a.guestSid).emit('coop:denied', { error: 'Sem resposta de ' + host.name + '.' });
      io.to(a.hostSid).emit('coop:askClosed', { reqId });
    }, ASK_TIMEOUT_MS);
    coopAsks.set(reqId, {
      reqId, hostSid: cur.sid, guestSid: socket.id, name: p.name,
      snapshot, mapId: p.mapId, eventId: i, timer
    });
    io.to(cur.sid).emit('coop:ask', { reqId, from: p.name });
    console.log('[BATALHA] ' + p.name + ' pediu para ajudar ' + host.name);
    cb({ ok: true });
  });

  // 2) o anfitrião aceita ou recusa
  socket.on('coop:answer', (d) => {
    const a = coopAsks.get(Number(d && d.reqId));
    if (!a || a.hostSid !== socket.id) return;
    clearTimeout(a.timer);
    coopAsks.delete(a.reqId);
    const host = players.get(socket.id);
    const guest = players.get(a.guestSid);
    if (!guest || !host || guest.mapId !== a.mapId) return;
    if (!d.accept) {
      io.to(a.guestSid).emit('coop:denied', { error: host.name + ' recusou a ajuda.' });
      return;
    }
    if (!host.battle) {
      io.to(a.guestSid).emit('coop:denied', { error: 'A batalha já terminou.' });
      return;
    }
    let c = coop.get(socket.id);
    if (!c) { c = { mapId: a.mapId, eventId: a.eventId, guests: new Map() }; coop.set(socket.id, c); }
    if (c.guests.size >= MAX_GUESTS) {
      io.to(a.guestSid).emit('coop:denied', { error: 'A batalha está cheia.' });
      return;
    }
    c.guests.set(a.guestSid, guest.name);
    setBattle(guest, true);
    io.to(a.guestSid).emit('coop:accepted', { host: host.name });
    io.to(socket.id).emit('coop:msg', {
      kind: 'join', from: a.guestSid, data: { name: guest.name, snapshot: a.snapshot }
    });
    console.log('[BATALHA] ' + guest.name + ' entrou na batalha de ' + host.name);
  });

  // 3) anfitrião -> convidados (estado, relato, comandos, fim)
  socket.on('coop:host', (d) => {
    const c = coop.get(socket.id);
    if (!c || !d) return;
    const kind = String(d.kind || '').slice(0, 20);
    if (!kind || JSON.stringify(d.data || {}).length > COOP_MAX_PAYLOAD) return;
    const targets = d.to ? (c.guests.has(d.to) ? [d.to] : []) : [...c.guests.keys()];
    for (const g of targets) io.to(g).emit('coop:msg', { kind, data: d.data || {} });
    if (kind === 'end') {
      for (const g of c.guests.keys()) setBattle(players.get(g), false);
      coop.delete(socket.id);
      console.log('[BATALHA] Batalha em grupo encerrada.');
    }
  });

  // 3b) vídeo da batalha: o anfitrião manda quadros (JPEG) e o servidor repassa aos ajudantes.
  //     "volatile" = se a conexão de alguém estiver lenta, descarta o quadro em vez de acumular atraso
  socket.on('coop:frame', (buf) => {
    const c = coop.get(socket.id);
    if (!c || !c.guests.size) return;
    const len = buf && (buf.byteLength !== undefined ? buf.byteLength : buf.length);
    if (!len || len > COOP_MAX_FRAME) return;
    if (!Buffer.isBuffer(buf) && !(buf instanceof ArrayBuffer)) return;
    const now = Date.now();
    if (c.lastFrame && now - c.lastFrame < COOP_MIN_FRAME_GAP_MS) return;
    c.lastFrame = now;
    for (const g of c.guests.keys()) io.to(g).volatile.emit('coop:frame', buf);
  });

  // 4) convidado -> anfitrião (comandos)
  socket.on('coop:guest', (d) => {
    const f = coopOf(socket.id);
    if (!f || !d) return;
    const kind = String(d.kind || '').slice(0, 20);
    if (!kind || JSON.stringify(d.data || {}).length > 2000) return;
    io.to(f[0]).emit('coop:msg', { kind, from: socket.id, data: d.data || {} });
  });

  // o convidado desistiu de ajudar
  socket.on('coop:leave', () => coopGuestLeft(socket.id));

  // ---------- MONSTROS ----------
  // pedir para lutar com um monstro: só um jogador por vez
  onAck('monster:claim', true, (d, cb) => {
    const p = players.get(socket.id);
    if (!p || !p.mapId) return cb({ ok: false, error: 'Entre no jogo primeiro.' });
    const i = Number(d.eventId) | 0;
    if (i < 1) return cb({ ok: false, error: 'Monstro inválido.' });
    const cur = monsters.has(p.mapId) ? monsters.get(p.mapId).get(i) : null;
    if (cur) {
      if (cur.st === 'fight' && cur.sid === socket.id) return cb({ ok: true });
      const hostP = players.get(cur.sid);
      const hc = coop.get(cur.sid);
      const help = cur.st === 'fight' && !!hostP && !!hostP.battle && (!hc || hc.guests.size < MAX_GUESTS);
      return cb({
        ok: false,
        error: cur.st === 'fight' ? cur.who + ' já está lutando com este monstro.'
                                  : 'Este monstro já foi derrotado. Ele vai renascer em breve.',
        help,                 // true = dá para pedir para ajudar na batalha
        host: cur.who
      });
    }
    setMonster(p.mapId, i, { st: 'fight', sid: socket.id, who: p.name, until: Date.now() + FIGHT_TIMEOUT_MS });
    broadcastMonsters(p.mapId, [{ i, st: 'fight', who: p.name, ms: 0 }]);
    console.log('[MONSTRO] ' + p.name + ' começou a lutar (evento ' + i + ', ' + (p.mapName || 'mapa ' + p.mapId) + ')');
    cb({ ok: true });
  });

  // fim da luta: 0 = venceu, 1 = fugiu, 2 = perdeu
  socket.on('monster:end', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.mapId || !d) return;
    const i = Number(d.eventId) | 0;
    const cur = monsters.has(p.mapId) ? monsters.get(p.mapId).get(i) : null;
    if (!cur || cur.st !== 'fight' || cur.sid !== socket.id) return;
    coopHostGone(socket.id, 'A batalha terminou.');
    if ((Number(d.result) | 0) === 0) {
      const secs = Math.min(Math.max(Number(d.respawn) || 30, 5), 3600);
      setMonster(p.mapId, i, { st: 'dead', sid: null, who: p.name, until: Date.now() + secs * 1000 });
      broadcastMonsters(p.mapId, [{ i, st: 'dead', who: p.name, ms: secs * 1000 }]);
      console.log('[MONSTRO] ' + p.name + ' derrotou o evento ' + i + ' (renasce em ' + secs + 's)');
    } else {
      setMonster(p.mapId, i, null);
      broadcastMonsters(p.mapId, [{ i, st: 'idle' }]);
      console.log('[MONSTRO] ' + p.name + ' deixou a luta (evento ' + i + ')');
    }
  });

  // O regente do mapa manda a posição dos NPCs; o servidor repassa aos demais
  socket.on('npc:state', (d) => {
    const p = players.get(socket.id);
    if (!p || !p.mapId || mapAuth.get(p.mapId) !== socket.id) return;
    if (!d || !Array.isArray(d.list)) return;
    const list = [];
    for (const n of d.list.slice(0, 300)) {
      if (!n) continue;
      const i = Number(n.i) | 0;
      if (i < 1) continue;
      list.push({ i, x: Number(n.x) | 0, y: Number(n.y) | 0, d: Number(n.d) | 0, s: Number(n.s) || 4 });
    }
    if (!list.length) return;
    let m = mapNpcs.get(p.mapId);
    if (!m) { m = new Map(); mapNpcs.set(p.mapId, m); }
    for (const n of list) m.set(n.i, n);
    socket.to(room(p.mapId)).emit('npcState', { mapId: p.mapId, list });
  });

  // o regente vai entrar em batalha / minimizou a janela: outro assume
  socket.on('npc:yield', () => {
    const p = players.get(socket.id);
    if (p && p.mapId && mapAuth.get(p.mapId) === socket.id) handOverAuthority(p.mapId, socket.id);
  });

  // quem deixou de ser regente pede a posição atual dos NPCs
  socket.on('npc:need', () => {
    const p = players.get(socket.id);
    if (!p || !p.mapId) return;
    const m = mapNpcs.get(p.mapId);
    if (m && m.size) socket.emit('npcState', { mapId: p.mapId, list: [...m.values()], teleport: true });
  });

  socket.on('state', (d) => {
    const p = players.get(socket.id);
    if (!p || !d) return;
    const mapId = Number(d.mapId) | 0;
    const changed = mapId !== p.mapId;
    const nx = Number(d.x) | 0, ny = Number(d.y) | 0, nd = Number(d.d) | 0;
    if (changed || nx !== p.x || ny !== p.y || nd !== p.d) p.dirty = true;

    p.x = nx;
    p.y = ny;
    p.d = nd;
    p.cn = String(d.cn || '').slice(0, 64);
    p.ci = Number(d.ci) | 0;
    p.ms = Number(d.ms) || 4;
    p.mapName = String(d.mapName || '').replace(/[\r\n]/g, ' ').slice(0, 60);

    if (changed) {
      const oldMap = p.mapId;
      if (oldMap) {
        socket.to(room(oldMap)).emit('playerLeft', p.id);
        socket.leave(room(oldMap));
      }
      p.mapId = mapId;
      persistPos(p); // trocou de mapa: grava na hora
      socket.join(room(mapId));

      // mapa antigo: passa o comando dos NPCs adiante, se era o regente
      if (oldMap) {
        if (mapAuth.get(oldMap) === socket.id) handOverAuthority(oldMap, socket.id);
        clearMapIfEmpty(oldMap);
      }
      // mapa novo: quem chega num mapa vazio vira o regente
      const cur = mapAuth.get(mapId);
      const curP = cur ? players.get(cur) : null;
      const isAuth = !curP || curP.mapId !== mapId || cur === socket.id;
      if (isAuth) mapAuth.set(mapId, socket.id);
      const npcs = isAuth ? [] : [...(mapNpcs.get(mapId) || new Map()).values()];

      const others = [...players.values()]
        .filter((o) => o.id !== p.id && o.mapId === mapId)
        .map(pub);
      socket.emit('players', { mapId, list: others, auth: isAuth, npcs, monsters: monsterList(mapId) });
      snapshot();
    }
    socket.to(room(mapId)).emit('playerState', pub(p));
  });

  socket.on('disconnect', () => {
    const char = socket.data.char;
    leaveWorld(socket); // grava a última posição
    const acc = socket.data.account;
    if (acc) onlineAccounts.delete(acc.id);
    console.log('[-] Saiu:', char ? char.name : (acc ? acc.username : socket.id), '| online:', players.size);
    snapshot();
  });
});

//---------------------------------------------------------------------------
// Inicialização e desligamento
//---------------------------------------------------------------------------
httpServer.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error('ERRO: a porta ' + PORT + ' já está em uso (talvez outro servidor aberto?).');
  } else {
    console.error('ERRO: não foi possível iniciar o servidor: ' + e.message);
  }
  process.exit(1);
});

httpServer.listen(PORT, () => {
  console.log('Servidor rodando na porta ' + PORT);
  if (GAME_DIR) console.log('Jogo no navegador: http://localhost:' + PORT + '/  (pasta: ' + GAME_DIR + ')');
  evt('ready', { port: PORT, web: !!GAME_DIR });
  if (GAME_DIR) console.log('Versão do jogo: ' + getBuild());
  snapshot();
});

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;   // evita rodar duas vezes (stop + sinal)
  shuttingDown = true;
  console.log('Servidor desligando...');
  for (const p of players.values()) persistPos(p); // não perde a posição de ninguém
  const finish = () => {
    try { db.close(); } catch (e) { /* ignora */ }
    process.exit(0);
  };
  const t = setTimeout(finish, 1500);
  // fecha as conexões primeiro; o banco só fecha depois que todos saíram
  io.close(() => { clearTimeout(t); finish(); });
}

// O painel manda "stop" pela entrada padrão para desligar com segurança
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  if (String(chunk).trim().toLowerCase() === 'stop') shutdown();
});
// Se o painel for fechado de forma brusca, o servidor desliga junto
if (process.env.PAINEL === '1') {
  process.stdin.on('end', shutdown);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
