//=============================================================================
// MultiplayerBeta.js  (v1.3)
//=============================================================================
/*:
 * @plugindesc v1.3 Multiplayer online - Login, personagens, NPCs, chat, monstros, batalha em grupo, jogo pela internet e pelo celular (toque + controle na tela)
 * @author Matheus Henrique (Looming Light Games)
 *
 * @param ServerURL
 * @text URL do servidor
 * @desc "auto" = usa o endereço de onde o jogo foi aberto (navegador/link). No jogo do RPG Maker (Playtest), use http://localhost:3000 ou o link publicado.
 * @default auto
 *
 * @param BuildStamp
 * @text Versão do pacote (automático)
 * @desc Preenchido sozinho pelo painel ao gerar o pacote do celular. Não mexa.
 * @default
 *
 * @param Diagnostics
 * @text Modo diagnóstico (só para testes)
 * @type boolean
 * @desc Mostra no topo da tela contadores dos toques e teclas que o jogo recebe. Use só para investigar problemas no celular.
 * @default false
 *
 * @param OnScreenKeyboard
 * @text Teclado do jogo
 * @type select
 * @option Automático (botão ⌨ ou controle)
 * @value auto
 * @option Sempre (no lugar do teclado do aparelho)
 * @value always
 * @option Nunca
 * @value never
 * @desc Teclado desenhado pelo plugin, para aplicativos em que o teclado do aparelho não abre.
 * @default auto
 *
 * @param ShowOwnName
 * @text Mostrar meu próprio nome
 * @type boolean
 * @default true
 *
 * @param CoopBattle
 * @text Batalha em grupo
 * @desc Permite entrar na batalha de um amigo. Desligue se der algum problema.
 * @type boolean
 * @default true
 *
 * @param CoopFps
 * @text Quadros por segundo do vídeo
 * @desc Quantos quadros por segundo o anfitrião transmite (2 a 20). Mais = mais fluido e mais internet.
 * @type number
 * @min 2
 * @max 20
 * @default 10
 *
 * @param CoopScale
 * @text Tamanho do vídeo (%)
 * @desc Tamanho da imagem transmitida em relação à tela do jogo (25 a 100). Menos = mais leve.
 * @type number
 * @min 25
 * @max 100
 * @default 75
 *
 * @param CoopQuality
 * @text Qualidade do vídeo (%)
 * @desc Qualidade da compressão JPEG (20 a 95). Menos = mais leve.
 * @type number
 * @min 20
 * @max 95
 * @default 60
 *
 * @help Salve como MultiplayerBeta.js em js/plugins e ative no Gerenciador de Plugins.
 * Precisa do servidor (pasta "servidor") rodando.
 *
 * Fluxo: Login -> Seleção de personagem (3 slots) -> Jogo.
 * - A conta serve só para entrar. O nome mostrado no jogo é o do PERSONAGEM.
 * - Cada ator cadastrado no banco de dados do RPG Maker vira uma "classe" na criação.
 * - O progresso é salvo automaticamente NO SERVIDOR. O comando "Salvar" do menu
 *   é substituído por "Trocar personagem".
 *
 * NPCs / monstros sincronizados:
 * - Escreva  <sync>  na NOTA do evento (campo "Nota" na janela do evento).
 * - Em cada mapa, um jogador (o "regente") move esses eventos normalmente e o
 *   servidor repassa as posições; os outros jogadores apenas copiam os passos.
 *
 * Monstros (eventos que iniciam uma batalha com "Processamento de Batalha"):
 * - Escreva  <monster>  na NOTA do evento (já sincroniza o movimento).
 * - Opcional:  <respawn:60>  = segundos para renascer depois de derrotado (padrão 30).
 * - Só um jogador luta com o monstro por vez; os outros veem o ícone de espadas.
 * - Ao vencer, o monstro some para todos e renasce no tempo definido.
 *   Dica: ponha o "Apagar evento" DENTRO do ramo "Se vencer" da batalha.
 *   Os interruptores locais (A-D) de monstros são controlados pelo servidor.
 *
 * Chat: aperte T (ou clique na caixa) para conversar. Enter envia, Esc cancela.
 *
 * Batalha em grupo: encostando num monstro que um amigo já está enfrentando, o jogo
 * oferece "pedir para ajudar". Se o amigo aceitar, seu personagem entra no grupo dele.
 * Quem ajuda VÊ A BATALHA ANIMADA: o jogo do anfitrião transmite a imagem da batalha
 * (sem som dos efeitos; toca a música de batalha). Os botões de comando aparecem só na
 * vez do ajudante (Atacar, Habilidades, Defender). Recebe EXP no fim.
 * Ouro e itens ficam com quem iniciou a luta. Itens não podem ser usados por ajudantes.
 */

(function () {
  'use strict';

  var params = PluginManager.parameters('MultiplayerBeta');
  // Endereço do servidor:
  //  - jogo aberto no NAVEGADOR (http/https, inclusive pelo link publicado): usa o endereço de onde
  //    o jogo veio, a não ser que você tenha escrito um endereço de internet na opção "URL do servidor";
  //  - jogo do RPG Maker (Playtest/executável): usa a opção "URL do servidor" (padrão localhost:3000).
  function resolveServerUrl() {
    // endereço digitado pelo jogador na tela de login ("alterar"): vale mais que tudo
    try {
      var saved = String(window.localStorage.getItem('mp_server_url') || '').trim().replace(/\/$/, '');
      if (/^https?:\/\/\S+$/i.test(saved)) return saved;
    } catch (e) { /* aparelho sem armazenamento: segue o normal */ }
    var p = String(params['ServerURL'] || '').trim().replace(/\/$/, '');
    var loc = window.location;
    var isWeb = !!loc && /^https?:$/.test(loc.protocol);
    var isAuto = !p || p.toLowerCase() === 'auto' || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(p);
    if (isWeb && isAuto) return loc.origin;
    if (!p || p.toLowerCase() === 'auto') return 'http://localhost:3000';
    return p;
  }
  var SERVER_URL = resolveServerUrl();
  var SHOW_OWN = String(params['ShowOwnName']) !== 'false';
  var PROTOCOL = 1;                                   // "idioma" entre o jogo e o servidor
  var DIAG = String(params['Diagnostics']) === 'true';
  var BUILD = String(params['BuildStamp'] || '').trim();   // versão do jogo quando o pacote foi criado
  var COOP = String(params['CoopBattle']) !== 'false';
  var COOP_FPS = Math.max(2, Math.min(20, Number(params['CoopFps']) || 10));
  var COOP_SCALE = Math.max(25, Math.min(100, Number(params['CoopScale']) || 75)) / 100;
  var COOP_QUALITY = Math.max(20, Math.min(95, Number(params['CoopQuality']) || 60)) / 100;
  var OSK = String(params['OnScreenKeyboard'] || 'auto');   // teclado do jogo: auto | always | never
  var MAX_SLOTS = 3;
  var AUTOSAVE_MS = 30000;

  var MP = window.MP = {
    socket: null,
    started: false,
    connected: false,   // true quando está DENTRO do mundo (com um personagem)
    loggedIn: false,    // true após login com sucesso
    account: '',
    charId: 0,
    name: '',           // nome do personagem
    remotes: {},
    lastKey: '',
    nextSaveAt: 0,
    isAuth: false,      // este jogo é o "regente" dos NPCs do mapa atual?
    lastNpcSend: 0,
    fightMonster: null, // monstro que este jogador está enfrentando agora
    notice: '',         // aviso mostrado na tela de login
    outdated: false     // este pacote é mais antigo que o jogo do servidor?
  };

  //---------------------------------------------------------------------------
  // Conexão
  //---------------------------------------------------------------------------
  MP.connect = function () {
    if (MP.started) return;
    MP.started = true;
    if (window.io) { MP.init(); return; }
    var s = document.createElement('script');
    s.src = SERVER_URL + '/socket.io/socket.io.js';
    s.onload = function () { MP.init(); };
    s.onerror = function () {
      console.error('[MP] Não consegui carregar o cliente do servidor em ' + SERVER_URL +
                    '. O servidor está rodando? (Se for o jogo do RPG Maker, confira a opção "URL do servidor".)');
      if (s.parentNode) s.parentNode.removeChild(s);
      MP.started = false; // permite tentar de novo
    };
    document.head.appendChild(s);
  };

  MP.init = function () {
    var socket = MP.socket = io(SERVER_URL, { transports: ['websocket', 'polling'] });

    socket.on('connect', function () {
      console.log('[MP] Conectado ao servidor: ' + SERVER_URL);
    });

    socket.on('disconnect', function () {
      console.log('[MP] Desconectado.');
      var wasLogged = MP.loggedIn;
      MP.connected = false;
      MP.loggedIn = false;
      MP.charId = 0;
      MP.remotes = {};
      MP.coopCleanup();
      MP.chatDestroy();
      if (wasLogged && !(SceneManager._scene instanceof Scene_Login)) {
        MP.notice = 'Conexão com o servidor perdida.';
        SceneManager.goto(Scene_Login);
      }
    });

    // resposta do servidor ao entrar num mapa: quem está lá, se sou o regente, onde estão os NPCs
    socket.on('players', function (d) {
      if (!$gameMap || d.mapId !== $gameMap.mapId()) return;
      MP.remotes = {};
      d.list.forEach(function (s) { MP.applyState(s); });
      if (d.auth) MP.becomeAuth(); else { MP.isAuth = false; MP.applyNpcs(d.mapId, d.npcs, true); }
      MP.applyMonsters(d.mapId, d.monsters, true);
    });

    socket.on('monsterState', function (d) { MP.applyMonsters(d.mapId, d.list, false); });

    socket.on('playerBattle', function (d) {
      var r = MP.remotes[d.id];
      if (r) r._mpBattle = !!d.on;
    });

    // batalha em grupo
    socket.on('coop:ask', function (d) { MP.coopHostPrompt(d.reqId, d.from); });
    socket.on('coop:askClosed', function (d) {
      if (MP.coopHostPromptReq === d.reqId) MP.coopHostPromptClose();
    });
    socket.on('coop:accepted', function (d) {
      var cb = MP.coopPending;
      MP.coopPending = null;
      MP.coopStart(d.host);
      if (cb) cb(true);
    });
    socket.on('coop:denied', function (d) {
      var cb = MP.coopPending;
      MP.coopPending = null;
      if (cb) cb(false, d.error);
    });
    socket.on('coop:frame', function (buf) { coopTry('quadro', function () { MP.coopFrame(buf); }); });
    socket.on('coop:msg', function (m) {
      coopTry('mensagem', function () {
        if (MP.coopGuest) MP.coopGuestMsg(m); else MP.coopHostMsg(m);
      });
    });
    setInterval(function () { coopTry('layout', MP.coopTick); }, 300);

    socket.on('chat', function (m) { MP.chatAdd(m.from, m.text, m.from === MP.name ? 'me' : 'other'); });
    socket.on('chatSys', function (m) { MP.chatAdd('', m.text, 'sys'); });

    // tecla T abre o chat
    document.addEventListener('keydown', function (e) {
      if (e.keyCode !== 84 || !MP.connected || MP.chatOpen) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      var t = e.target && e.target.tagName;
      if (t === 'INPUT' || t === 'TEXTAREA') return;
      e.preventDefault();
      MP.chatOpenInput();
    });

    socket.on('npcState', function (d) { MP.applyNpcs(d.mapId, d.list, !!d.teleport); });

    socket.on('authority', function (d) {
      if (!$gameMap || d.mapId !== $gameMap.mapId()) return;
      if (d.auth) MP.becomeAuth();
      else { MP.isAuth = false; socket.emit('npc:need'); }   // pede onde os NPCs estão agora
    });

    // janela escondida/minimizada não roda o jogo: passa o comando dos NPCs adiante
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && MP.connected && MP.isAuth) MP.socket.emit('npc:yield');
    });

    socket.on('playerState', function (s) { MP.applyState(s); });

    socket.on('playerLeft', function (id) { delete MP.remotes[id]; });
  };

  // Sai da conta (volta para o login)
  MP.logout = function () {
    if (MP.socket) MP.socket.emit('logout');
    MP.loggedIn = false;
    MP.account = '';
  };

  // Sai do mundo e volta para a seleção de personagem (salva antes)
  MP.leaveWorld = function () {
    if (!MP.connected) return;
    MP.saveNow(true);
    MP.socket.emit('chars:leave');
    MP.connected = false;
    MP.charId = 0;
    MP.remotes = {};
    MP.lastKey = '';
    MP.fightMonster = null;
    MP.coopCleanup();
    MP.chatDestroy();
  };

  //---------------------------------------------------------------------------
  // Salvamento no servidor (substitui o "Salvar" do RPG Maker)
  //---------------------------------------------------------------------------
  MP.canSave = function () {
    return !$gameParty.inBattle() && !$gameMap.isEventRunning() && !$gameMessage.isBusy() && !MP.coopGuest;
  };

  MP.saveNow = function (force) {
    if (!MP.connected || !MP.charId || !$gameParty || !$gamePlayer || !$gameMap) return;
    if ($gameParty.isAllDead()) return;           // nunca grava um personagem morto
    if (!force && !MP.canSave()) return;          // espera um momento calmo
    try {
      $gameSystem.onBeforeSave();
      var json = JsonEx.stringify(DataManager.makeSaveContents());
      var data = (window.LZString && LZString.compressToBase64)
        ? 'Z:' + LZString.compressToBase64(json) : json;
      var leader = $gameParty.leader();
      var info = window.$dataMapInfos && $dataMapInfos[$gameMap.mapId()];
      MP.socket.emit('char:save', {
        save: data,
        level: leader ? leader.level : 1,
        mapName: info ? String(info.name || '') : ''
      });
    } catch (e) {
      console.error('[MP] Falha ao salvar o personagem:', e);
    }
  };

  // Monta o jogo com os dados do personagem escolhido
  MP.enterWorld = function (ch) {
    DataManager.setupNewGame();
    var restored = false;
    if (ch.save) {
      try {
        var json = ch.save.indexOf('Z:') === 0
          ? LZString.decompressFromBase64(ch.save.slice(2)) : ch.save;
        DataManager.createGameObjects();
        DataManager.extractSaveContents(JsonEx.parse(json));
        $gameSystem.onAfterLoad();
        if (ch.mapId > 0) {  // posição mais recente conhecida pelo servidor
          $gamePlayer.reserveTransfer(ch.mapId, ch.x, ch.y, ch.dir, 0);
        }
        $gamePlayer.requestMapReload();
        restored = true;
      } catch (e) {
        console.error('[MP] Falha ao restaurar o personagem, começando do zero:', e);
        DataManager.setupNewGame();
      }
    }
    if (!restored) {     // personagem novo: só a classe escolhida no grupo
      $gameParty._actors = [ch.actorId];
      var actor = $gameActors.actor(ch.actorId);
      if (actor) actor.setName(ch.name);
      $gamePlayer.refresh();
    }
    MP.name = ch.name;
    MP.charId = ch.id;
    MP.connected = true;
    MP.lastKey = '';
    MP.remotes = {};
    MP.nextSaveAt = Date.now() + 3000;
    MP.fightMonster = null;
    MP.chatCreate();
  };

  //---------------------------------------------------------------------------
  // Chat global (caixa HTML no canto superior esquerdo do jogo)
  //---------------------------------------------------------------------------
  MP.chatOpen = false;
  MP.chatLines = [];
  MP.chatBox = null;

  MP.chatCreate = function () {
    if (MP.chatBox) return;
    var box = el('div',
      'position:fixed;z-index:90;font-family:GameFont,sans-serif;font-size:14px;color:#fff;' +
      'pointer-events:none;text-shadow:1px 1px 2px #000,-1px -1px 2px #000,1px -1px 2px #000,-1px 1px 2px #000;');
    var log = el('div', 'padding:4px 6px;border-radius:4px;max-height:170px;overflow:hidden;');
    var input = el('input',
      'display:none;flex:1;min-width:0;box-sizing:border-box;padding:6px;font-size:14px;' +
      'border-radius:4px;border:1px solid #c9a24b;background:rgba(0,0,0,0.78);color:#fff;');
    input.type = 'text';
    input.maxLength = 120;
    input.autocomplete = 'off';
    input.placeholder = 'Digite sua mensagem';
    protectKeys(input);
    input.addEventListener('keydown', function (e) {
      if (e.keyCode === 13 || e.key === 'Enter') MP.chatClose(true);
      else if (e.keyCode === 27 || e.key === 'Escape') MP.chatClose(false);
    });
    // tocar fora fecha; o atraso deixa o toque no botão "Enviar" chegar antes
    input.addEventListener('blur', function () {
      setTimeout(function () {
        if (MP.chatOpen && MP.chatInput && !MP.kb && document.activeElement !== MP.chatInput) MP.chatClose(false);
      }, 250);
    });
    var send = el('button',
      'display:none;margin-left:4px;padding:6px 10px;font-size:14px;border-radius:4px;cursor:pointer;' +
      'border:1px solid #c9a24b;background:#2d6a3a;color:#fff;', 'Enviar');
    // não deixa o teclado fechar antes do toque em "Enviar"
    send.addEventListener('mousedown', function (e) { e.preventDefault(); });
    send.addEventListener('click', function () { MP.chatClose(true); });
    // botão fixo na tela: abre/fecha o chat (no celular não há tecla T)
    var toggle = el('button',
      'pointer-events:auto;margin:0 0 4px 0;padding:2px 10px;font-size:16px;border-radius:14px;cursor:pointer;' +
      'border:1px solid rgba(201,162,75,0.8);background:rgba(10,20,40,0.65);color:#fff;', '💬');
    toggle.title = 'Chat (T)';
    toggle.addEventListener('click', function () {
      if (MP.chatOpen) MP.chatClose(false); else MP.chatOpenInput();
    });
    var row = el('div', 'display:flex;margin-top:4px;');
    row.appendChild(input);
    row.appendChild(send);
    var kbChat = kbButton(input);
    kbChat.style.display = 'none';
    row.appendChild(kbChat);
    MP.chatKb = kbChat;
    box.appendChild(toggle);
    box.appendChild(log);
    box.appendChild(row);
    document.body.appendChild(box);
    MP.chatBox = box;
    MP.chatLog = log;
    MP.chatInput = input;
    MP.chatSend = send;
    MP.chatLines = [];
    MP.chatLayout();
    MP._chatTimer = setInterval(function () { MP.chatLayout(); MP.chatRefresh(); }, 400);
    MP.dpadCreate();
  };

  MP.chatDestroy = function () {
    MP.kbClose();
    MP.dpadDestroy();
    if (MP._chatTimer) { clearInterval(MP._chatTimer); MP._chatTimer = null; }
    if (MP.chatBox && MP.chatBox.parentNode) MP.chatBox.parentNode.removeChild(MP.chatBox);
    MP.chatBox = MP.chatLog = MP.chatInput = MP.chatSend = null;
    MP.chatLines = [];
    MP.chatOpen = false;
  };

  // acompanha a posição da tela do jogo (canto superior esquerdo)
  MP.chatLayout = function () {
    var c = window.Graphics && Graphics._canvas;
    if (!c || !MP.chatBox) return;
    var r = c.getBoundingClientRect();
    MP.chatBox.style.left = Math.round(r.left + 8) + 'px';
    MP.chatBox.style.top = Math.round(r.top + 8) + 'px';
    MP.chatBox.style.width = Math.max(200, Math.min(380, Math.round(r.width * 0.55))) + 'px';
  };

  MP.chatRefresh = function () {
    if (!MP.chatBox) return;
    var now = Date.now();
    MP.chatLines.forEach(function (l) {
      // fechado: só as mensagens dos últimos 12 segundos; aberto: todas
      l.div.style.display = (MP.chatOpen || now - l.t < 12000) ? '' : 'none';
    });
    MP.chatLog.scrollTop = MP.chatLog.scrollHeight;
  };

  // kind: 'me' | 'other' | 'sys'  -  old = mensagem antiga (só aparece com o chat aberto)
  MP.chatAdd = function (from, text, kind, old) {
    if (!MP.chatBox) return;
    var line = el('div', 'padding:1px 0;word-break:break-word;');
    if (from) {
      line.appendChild(el('span', 'font-weight:bold;color:' + (kind === 'me' ? '#ffd86b' : '#7fd4ff') + ';',
        from + ': '));
    }
    line.appendChild(el('span', kind === 'sys' ? 'color:#c8c8c8;font-style:italic;' : 'color:#fff;', text));
    MP.chatLog.appendChild(line);
    MP.chatLines.push({ div: line, t: old ? 0 : Date.now() });
    while (MP.chatLines.length > 50) {
      var gone = MP.chatLines.shift();
      if (gone.div.parentNode) gone.div.parentNode.removeChild(gone.div);
    }
    MP.chatRefresh();
  };

  MP.chatOpenInput = function () {
    if (!MP.chatBox || MP.chatOpen) return;
    MP.chatOpen = true;
    Input.clear();                       // solta as setas, para o personagem não ficar andando
    MP.chatInput.style.display = 'block';
    if (MP.chatSend) MP.chatSend.style.display = 'block';
    if (MP.chatKb && OSK !== 'never') MP.chatKb.style.display = 'block';
    MP.chatBox.style.pointerEvents = 'auto';
    MP.chatLog.style.background = 'rgba(0,0,0,0.5)';
    MP.chatInput.value = '';
    MP.chatRefresh();
    MP.chatInput.focus();
  };

  MP.chatClose = function (send) {
    if (!MP.chatBox || !MP.chatOpen) return;
    MP.chatOpen = false;
    var text = MP.chatInput.value;
    MP.chatInput.style.display = 'none';
    if (MP.chatSend) MP.chatSend.style.display = 'none';
    if (MP.chatKb) MP.chatKb.style.display = 'none';
    if (MP.kb && MP.kb.input === MP.chatInput) MP.kbClose();
    MP.chatInput.blur();
    MP.chatBox.style.pointerEvents = 'none';
    MP.chatLog.style.background = '';
    Input.clear();
    if (send && text.trim() && MP.socket) MP.socket.emit('chat', { text: text });
    MP.chatRefresh();
  };

  //---------------------------------------------------------------------------
  // Toque próprio do plugin (v1.3)
  // Não depende do "click" do navegador: aplicativos como o MaldiVes podem cancelá-lo ou entregar o
  // toque só ao RPG Maker. O toque é ouvido por todos os caminhos (touch, pointer, mouse e TouchInput)
  // e o primeiro que chegar aciona o elemento que está embaixo do dedo.
  //---------------------------------------------------------------------------
  var presses = {};         // toques em andamento
  var lastEnd = null;       // último toque terminado (para não repetir o mesmo toque vindo de outro caminho)
  var activated = null;     // último elemento acionado (para engolir o "click" nativo repetido)
  MP._diag = { touch: 0, pointer: 0, mouse: 0, game: 0, key: 0, hits: 0, last: '' };

  function uiAt(x, y) {
    var list = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      while (t && !t._mpUi) t = t.parentElement;
      if (!t) continue;
      // só o elemento de cima vale: sobe nele até achar algo acionável
      while (t && t._mpUi && !(t._mpHold || t._mpTap || t.tagName === 'BUTTON' || t.tagName === 'INPUT')) t = t.parentElement;
      return (t && t._mpUi) ? t : null;
    }
    return null;
  }

  function near(a, x, y) { return Math.abs(a.x - x) < 30 && Math.abs(a.y - y) < 30; }

  function pressStart(src, id, x, y) {
    var t = uiAt(x, y);
    if (!t) return null;
    var now = Date.now(), k;
    for (k in presses) if (presses[k].src !== src && near(presses[k], x, y)) return t;
    if (lastEnd && lastEnd.src !== src && now - lastEnd.at < 600 && near(lastEnd, x, y)) return t;
    presses[src + id] = { src: src, el: t, x: x, y: y, at: now };
    MP._diag.hits++;
    MP._diag.last = src + '>' + t.tagName;
    if (t._mpHold) t._mpHold(true);
    return t;
  }

  function pressEnd(src, id, x, y, cancelled) {
    var p = presses[src + id];
    if (!p) return null;
    delete presses[src + id];
    lastEnd = { src: src, x: p.x, y: p.y, at: Date.now() };
    if (p.el._mpHold) { p.el._mpHold(false); return p.el; }
    if (!cancelled && near(p, x, y)) activate(p.el);
    return p.el;
  }

  function activate(t) {
    if (!document.body.contains(t)) return;
    activated = { el: t, at: Date.now() };
    if (t.tagName === 'INPUT') {
      if (OSK === 'always') { MP.kbOpen(t); return; }
      if (document.activeElement === t) t.blur();   // força o teclado do aparelho a subir de novo
      try { t.focus(); } catch (e) { /* ignora */ }
    } else {
      t.click();
    }
  }

  function canvasToClient(x, y) {
    var r = Graphics._canvas.getBoundingClientRect();
    return { x: r.left + x * r.width / Graphics.width, y: r.top + y * r.height / Graphics.height };
  }

  function listen(type, fn) {
    try { window.addEventListener(type, fn, { capture: true, passive: false }); }
    catch (e) { window.addEventListener(type, fn, true); }
  }

  function eachTouch(e, fn) {
    for (var i = 0; i < e.changedTouches.length; i++) fn(e.changedTouches[i]);
  }

  listen('touchstart', function (e) {
    MP._diag.touch++;
    eachTouch(e, function (c) { pressStart('touch', c.identifier, c.clientX, c.clientY); });
  });
  function touchStop(cancelled) {
    return function (e) {
      eachTouch(e, function (c) {
        var t = pressEnd('touch', c.identifier, c.clientX, c.clientY, cancelled);
        if (t && t.tagName !== 'INPUT' && e.cancelable) e.preventDefault();
      });
    };
  }
  listen('touchend', touchStop(false));
  listen('touchcancel', touchStop(true));
  listen('pointerdown', function (e) { MP._diag.pointer++; pressStart('pointer', e.pointerId, e.clientX, e.clientY); });
  listen('pointerup', function (e) { pressEnd('pointer', e.pointerId, e.clientX, e.clientY); });
  listen('pointercancel', function (e) { pressEnd('pointer', e.pointerId, e.clientX, e.clientY, true); });
  listen('mousedown', function (e) { MP._diag.mouse++; if (!e.button) pressStart('mouse', 0, e.clientX, e.clientY); });
  listen('mouseup', function (e) { pressEnd('mouse', 0, e.clientX, e.clientY); });
  listen('click', function (e) {
    // o navegador também gerou o clique do toque que já tratamos: ignora o repetido
    if (e.isTrusted && activated && Date.now() - activated.at < 700 && e.target && e.target._mpUi) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  });
  listen('keydown', function () { MP._diag.key++; });

  // caminho do RPG Maker: se o toque caiu num elemento do plugin, o jogo não reage a ele
  var _TouchInput_onTrigger = TouchInput._onTrigger;
  TouchInput._onTrigger = function (x, y) {
    MP._diag.game++;
    if (Graphics._canvas) {
      var p = canvasToClient(x, y);
      if (pressStart('game', 0, p.x, p.y)) return;
    }
    _TouchInput_onTrigger.call(this, x, y);
  };
  var _TouchInput_onRelease = TouchInput._onRelease;
  TouchInput._onRelease = function (x, y) {
    if (presses.game0) { var p = canvasToClient(x, y); pressEnd('game', 0, p.x, p.y); }
    _TouchInput_onRelease.call(this, x, y);
  };
  var _TouchInput_onCancel = TouchInput._onCancel;
  TouchInput._onCancel = function (x, y) {
    if (presses.game0) pressEnd('game', 0, 0, 0, true);
    _TouchInput_onCancel.call(this, x, y);
  };

  //---------------------------------------------------------------------------
  // Teclado do jogo: funciona por toque e pelo controle (setas, OK, cancelar = apagar)
  //---------------------------------------------------------------------------
  var KB_PAGES = [
    ['1234567890', 'qwertyuiop', 'asdfghjklç', 'zxcvbnm_-.'],
    ['!@#$%&*()?', '+=/\\:;,\'"<', 'áàâãéêíóôõ', 'úü[]{}>|~^']
  ];
  MP.kb = null;

  MP.kbOpen = function (input) {
    if (OSK === 'never') { input.focus(); return; }
    MP.kbClose();
    input.blur();
    var box = el('div', 'position:fixed;left:50%;bottom:2px;transform:translateX(-50%);z-index:200;width:96vw;' +
      'max-width:520px;box-sizing:border-box;padding:4px;background:rgba(10,20,40,0.96);border:2px solid #c9a24b;' +
      'border-radius:8px;color:#fff;font-family:GameFont,sans-serif;');
    MP.kb = { box: box, input: input, page: 0, shift: false, row: 1, col: 0 };
    document.body.appendChild(box);
    MP.kbRender();
    Input.clear();
  };

  MP.kbClose = function () {
    if (!MP.kb) return;
    var box = MP.kb.box;
    MP.kb = null;
    if (box.parentNode) box.parentNode.removeChild(box);
    Input.clear();
  };

  MP.kbType = function (ch) {
    var i = MP.kb.input;
    if (ch === null) i.value = i.value.slice(0, -1);
    else if (i.value.length < (i.maxLength > 0 ? i.maxLength : 200)) i.value += ch;
    MP.kbRender();
  };

  MP.kbDone = function () {
    var input = MP.kb.input;
    MP.kbClose();
    if (input === MP.chatInput) MP.chatClose(true);
  };

  MP.kbRender = function () {
    var k = MP.kb;
    k.box.innerHTML = '';
    var shown = k.input.type === 'password' ? k.input.value.replace(/./g, '•') : k.input.value;
    k.box.appendChild(el('div', 'padding:3px 8px;margin-bottom:3px;background:#fff;color:#000;border-radius:4px;' +
      'font-size:15px;white-space:pre;overflow:hidden;', shown + '|'));
    k.rows = [];
    function addRow(defs) {
      var row = el('div', 'display:flex;gap:3px;margin-top:3px;'), keys = [];
      defs.forEach(function (d) {
        var b = el('button', 'flex:' + (d[2] || 1) + ';min-width:0;height:8vh;max-height:40px;min-height:26px;padding:0;' +
          'font-size:16px;color:#fff;border:1px solid #47608f;border-radius:4px;background:#2a3f6a;', d[0]);
        b.addEventListener('click', d[1]);
        row.appendChild(b);
        keys.push(b);
      });
      k.box.appendChild(row);
      k.rows.push(keys);
    }
    KB_PAGES[k.page].forEach(function (line) {
      addRow(line.split('').map(function (c) {
        var ch = k.shift ? c.toUpperCase() : c;
        return [ch, function () { MP.kbType(ch); }];
      }));
    });
    addRow([
      ['⇧', function () { k.shift = !k.shift; MP.kbRender(); }, 1.5],
      [k.page ? 'ABC' : '!?á', function () { k.page = 1 - k.page; MP.kbRender(); }, 1.5],
      ['espaço', function () { MP.kbType(' '); }, 3],
      ['⌫', function () { MP.kbType(null); }, 1.5],
      [k.input === MP.chatInput ? 'Enviar' : 'Pronto', function () { MP.kbDone(); }, 2]
    ]);
    MP.kbMark();
  };

  MP.kbMark = function () {
    var k = MP.kb;
    k.col = Math.min(k.col, k.rows[k.row].length - 1);
    k.rows.forEach(function (r, y) {
      r.forEach(function (b, x) { b.style.outline = (y === k.row && x === k.col) ? '3px solid #ffd86b' : ''; });
    });
  };

  MP.kbKeys = function () {
    var k = MP.kb;
    if (!document.body.contains(k.input)) { MP.kbClose(); return; }
    var n = k.rows.length;
    if (Input.isRepeated('up')) k.row = (k.row + n - 1) % n;
    else if (Input.isRepeated('down')) k.row = (k.row + 1) % n;
    else if (Input.isRepeated('left')) k.col = (k.col + k.rows[k.row].length - 1) % k.rows[k.row].length;
    else if (Input.isRepeated('right')) k.col = (k.col + 1) % k.rows[k.row].length;
    else if (Input.isTriggered('ok')) { k.rows[k.row][k.col].click(); return; }
    else if (Input.isRepeated('escape')) {           // cancelar apaga; com o campo vazio, fecha
      if (k.input.value) MP.kbType(null);
      else { var chat = k.input === MP.chatInput; MP.kbClose(); if (chat) MP.chatClose(false); }
      return;
    } else return;
    MP.kbMark();
  };

  // botão ⌨ ao lado de um campo
  function kbButton(input) {
    var b = el('button', 'padding:4px 9px;margin-left:4px;font-size:18px;border-radius:4px;cursor:pointer;' +
      'border:1px solid #c9a24b;background:#2a3f6a;color:#fff;', '⌨');
    b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    b.addEventListener('click', function () { MP.kbOpen(input); });
    if (OSK === 'never') b.style.display = 'none';
    return b;
  }

  //---------------------------------------------------------------------------
  // Navegação nas caixas pelo controle (setas escolhem, OK aciona)
  //---------------------------------------------------------------------------
  MP.navBox = function (box, back) {
    var items = Array.prototype.filter.call(box.querySelectorAll('input,button,[data-mpnav]'), function (e) {
      return !e.disabled && e.offsetParent !== null && e.textContent !== '⌨';
    });
    if (!items.length) return;
    var i = items.indexOf(box._mpCur);
    var d = (Input.isRepeated('up') || Input.isRepeated('left')) ? -1 :
            (Input.isRepeated('down') || Input.isRepeated('right')) ? 1 : 0;
    if (d) {
      i = i < 0 ? 0 : (i + d + items.length) % items.length;
      if (box._mpCur) box._mpCur.style.outline = '';
      box._mpCur = items[i];
      box._mpCur.style.outline = '3px solid #ffd86b';
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      Input.clear();
    } else if (Input.isTriggered('ok') && i >= 0) {
      Input.clear();
      if (items[i].tagName === 'INPUT') MP.kbOpen(items[i]); else items[i].click();
    } else if (back && Input.isTriggered('escape')) {
      Input.clear();
      back();
    }
  };

  var _SceneManager_updateScene = SceneManager.updateScene;
  SceneManager.updateScene = function () {
    try {
      if (DIAG) MP.diagUpdate();
      // rede de segurança: toque vindo do RPG Maker sem aviso de "soltou"
      if (presses.game0 && Date.now() - presses.game0.at > 100 && !TouchInput.isPressed()) {
        var g = presses.game0;
        pressEnd('game', 0, g.x, g.y);
      }
      if (MP.kb) { MP.kbKeys(); Input.clear(); }
    } catch (e) { console.error('[MP] teclado/toque:', e); }
    _SceneManager_updateScene.call(this);
  };

  MP.diagUpdate = function () {
    if (!MP._diagBox) {
      MP._diagBox = document.createElement('div');
      MP._diagBox.style.cssText = 'position:fixed;left:50%;top:2px;transform:translateX(-50%);z-index:300;' +
        'pointer-events:none;background:rgba(0,0,0,0.75);color:#7CFC00;font:11px monospace;padding:2px 6px;border-radius:4px;';
      document.body.appendChild(MP._diagBox);
    }
    var d = MP._diag;
    MP._diagBox.textContent = 'touch:' + d.touch + ' pointer:' + d.pointer + ' mouse:' + d.mouse +
      ' jogo:' + d.game + ' teclas:' + d.key + ' acertos:' + d.hits + (d.last ? ' [' + d.last + ']' : '');
  };

  //---------------------------------------------------------------------------
  // Controle na tela (D-pad) para celular
  //  - botão 🎮 no canto superior direito liga/desliga (a escolha fica guardada no aparelho)
  //  - ligado: aparecem setas + OK + MENU, e tocar no mapa NÃO move o personagem
  //  - desligado: volta ao toque normal do RPG Maker
  //---------------------------------------------------------------------------
  MP.dpadOn = false;
  MP.dpadHeld = {};
  var DPAD_KEY = 'mp_dpad';

  MP.dpadPress = function (key, down) {
    if (down) {
      if (MP.chatOpen) return;
      MP.dpadHeld[key] = true;
      Input._currentState[key] = true;
    } else if (MP.dpadHeld[key]) {
      delete MP.dpadHeld[key];
      Input._currentState[key] = false;
    }
  };

  MP.dpadReleaseAll = function () {
    for (var k in MP.dpadHeld) Input._currentState[k] = false;
    MP.dpadHeld = {};
  };

  MP.dpadSet = function (on, save) {
    MP.dpadOn = !!on;
    if (save !== false) { try { window.localStorage.setItem(DPAD_KEY, MP.dpadOn ? '1' : '0'); } catch (e) { /* ignora */ } }
    if (MP.dpadPad) MP.dpadPad.style.display = MP.dpadOn ? 'block' : 'none';
    if (MP.dpadToggle) {
      MP.dpadToggle.style.background = MP.dpadOn ? 'rgba(45,106,58,0.9)' : 'rgba(10,20,40,0.65)';
      MP.dpadToggle.title = MP.dpadOn ? 'Controle na tela: ligado' : 'Controle na tela: desligado';
    }
    if (!MP.dpadOn) MP.dpadReleaseAll();
    if (window.$gameTemp && $gameTemp.clearDestination) $gameTemp.clearDestination();   // cancela caminhada por toque
    MP.dpadLayout();
  };

  // liga um botão a uma tecla do RPG Maker: o toque próprio do plugin avisa quando aperta e solta
  function dpadBind(b, key) {
    b._mpHold = function (down) { MP.dpadPress(key, down); };
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  var DPAD_BTN_CSS =
    'position:absolute;display:flex;align-items:center;justify-content:center;box-sizing:border-box;' +
    'color:#fff;font-family:GameFont,sans-serif;background:rgba(10,20,40,0.55);' +
    'border:2px solid rgba(201,162,75,0.85);user-select:none;-webkit-user-select:none;' +
    '-webkit-touch-callout:none;touch-action:none;-webkit-tap-highlight-color:transparent;cursor:pointer;';

  MP.dpadCreate = function () {
    if (MP.dpadBox) return;
    var box = el('div', 'position:fixed;left:0;top:0;width:0;height:0;z-index:95;');
    var toggle = el('div', DPAD_BTN_CSS.replace('position:absolute', 'position:fixed') +
      'width:40px;height:32px;border-radius:16px;font-size:18px;', '🎮');
    toggle._mpTap = true;
    toggle.addEventListener('click', function () { MP.dpadSet(!MP.dpadOn); });
    var pad = el('div', 'display:none;');
    var parts = {};
    [['up', '▲'], ['left', '◀'], ['right', '▶'], ['down', '▼']].forEach(function (a) {
      var b = el('div', DPAD_BTN_CSS + 'border-radius:10px;font-size:22px;', a[1]);
      dpadBind(b, a[0]);
      pad.appendChild(b);
      parts[a[0]] = b;
    });
    var ok = el('div', DPAD_BTN_CSS + 'border-radius:50%;font-size:16px;font-weight:bold;background:rgba(45,106,58,0.65);', 'OK');
    var menu = el('div', DPAD_BTN_CSS + 'border-radius:50%;font-size:12px;font-weight:bold;background:rgba(42,63,106,0.7);', 'MENU');
    dpadBind(ok, 'ok');
    dpadBind(menu, 'escape');
    pad.appendChild(ok);
    pad.appendChild(menu);
    parts.ok = ok;
    parts.menu = menu;
    box.appendChild(toggle);
    box.appendChild(pad);
    document.body.appendChild(box);
    MP.dpadBox = box;
    MP.dpadToggle = toggle;
    MP.dpadPad = pad;
    MP.dpadParts = parts;
    var saved = false;
    try { saved = window.localStorage.getItem(DPAD_KEY) === '1'; } catch (e) { /* ignora */ }
    MP.dpadSet(saved, false);
    MP._dpadTimer = setInterval(MP.dpadLayout, 400);
  };

  MP.dpadDestroy = function () {
    if (MP._dpadTimer) { clearInterval(MP._dpadTimer); MP._dpadTimer = null; }
    MP.dpadReleaseAll();
    if (MP.dpadBox && MP.dpadBox.parentNode) MP.dpadBox.parentNode.removeChild(MP.dpadBox);
    MP.dpadBox = MP.dpadToggle = MP.dpadPad = MP.dpadParts = null;
    MP.dpadOn = false;
  };

  // posiciona sobre a tela do jogo: setas embaixo à esquerda, OK/MENU embaixo à direita
  MP.dpadLayout = function () {
    var c = window.Graphics && Graphics._canvas;
    if (!c || !MP.dpadBox) return;
    var r = c.getBoundingClientRect();
    var right = Math.min(r.right, window.innerWidth);
    var bottom = Math.min(r.bottom, window.innerHeight);
    MP.dpadToggle.style.left = Math.round(right - 8 - 40) + 'px';
    MP.dpadToggle.style.top = Math.round(r.top + 8) + 'px';
    if (!MP.dpadOn) return;
    var s = Math.max(44, Math.min(64, Math.round((bottom - r.top) * 0.16)));
    var x0 = Math.round(r.left + 14), y0 = Math.round(bottom - 14 - 3 * s);
    var P = MP.dpadParts;
    function put(b, x, y, w, h) {
      b.style.left = Math.round(x) + 'px'; b.style.top = Math.round(y) + 'px';
      b.style.width = Math.round(w) + 'px'; b.style.height = Math.round(h) + 'px';
    }
    put(P.up, x0 + s, y0, s, s);
    put(P.left, x0, y0 + s, s, s);
    put(P.right, x0 + 2 * s, y0 + s, s, s);
    put(P.down, x0 + s, y0 + 2 * s, s, s);
    var b = Math.round(s * 1.15);
    put(P.ok, right - 14 - b, bottom - 14 - b - Math.round(b * 0.55), b, b);
    put(P.menu, right - 14 - 2 * b - 10, bottom - 14 - b, Math.round(b * 0.85), Math.round(b * 0.85));
  };

  //---------------------------------------------------------------------------
  // NPCs sincronizados (eventos com <sync> na nota)
  //---------------------------------------------------------------------------
  MP.becomeAuth = function () {
    MP.isAuth = true;
    if (!$gameMap) return;
    $gameMap.events().forEach(function (ev) {
      ev._mpTx = undefined;   // para de copiar: este jogo passa a mandar
      ev._mpKey = undefined;  // e reenvia o estado completo
    });
  };

  // guarda o destino de cada NPC; teleport = coloca direto (ao entrar no mapa)
  MP.applyNpcs = function (mapId, list, teleport) {
    if (!list || !$gameMap || mapId !== $gameMap.mapId()) return;
    list.forEach(function (n) {
      var ev = $gameMap.event(n.i);
      if (!ev || !ev.mpIsSync()) return;
      ev._mpTx = n.x;
      ev._mpTy = n.y;
      ev._mpTd = n.d;
      ev.setMoveSpeed(n.s);
      if (teleport) {
        ev.locate(n.x, n.y);
        ev.setDirection(n.d);
      }
    });
  };

  // o regente manda só o que mudou (no máximo ~11 vezes por segundo)
  MP.sendNpcs = function () {
    if (!MP.connected || !MP.isAuth || !$gameMap) return;
    var now = Date.now();
    if (now - MP.lastNpcSend < 90) return;
    var list = [];
    $gameMap.events().forEach(function (ev) {
      if (!ev.mpIsSync()) return;
      var key = ev.x + '|' + ev.y + '|' + ev.direction() + '|' + ev.realMoveSpeed();
      if (ev._mpKey === key) return;
      ev._mpKey = key;
      list.push({ i: ev.eventId(), x: ev.x, y: ev.y, d: ev.direction(), s: ev.realMoveSpeed() });
    });
    if (list.length) {
      MP.lastNpcSend = now;
      MP.socket.emit('npc:state', { list: list });
    }
  };

  Game_Event.prototype.mpIsSync = function () {
    if (this._mpSync === undefined) {
      var ev = this.event();
      this._mpSync = !!(ev && /<(sync|monster)>/i.test(ev.note || ''));  // monstro já sincroniza
    }
    return this._mpSync;
  };

  //---------------------------------------------------------------------------
  // Monstros (eventos com <monster> na nota)
  //---------------------------------------------------------------------------
  Game_Event.prototype.mpIsMonster = function () {
    if (this._mpMonster === undefined) {
      var ev = this.event();
      this._mpMonster = !!(ev && /<monster>/i.test(ev.note || ''));
    }
    return this._mpMonster;
  };

  Game_Event.prototype.mpRespawnSecs = function () {
    var ev = this.event();
    var m = /<respawn:\s*(\d+)\s*>/i.exec((ev && ev.note) || '');
    return m ? Number(m[1]) : 30;
  };

  // lutando ou derrotado: o monstro fica parado em todas as telas
  Game_Event.prototype.mpFrozen = function () {
    return this._mpMState === 'fight' || this._mpMState === 'dead';
  };

  Game_Event.prototype.mpHasSelfSwitch = function () {
    var self = this;
    return ['A', 'B', 'C', 'D'].some(function (k) {
      return $gameSelfSwitches.value([self._mapId, self._eventId, k]);
    });
  };

  // o servidor manda o monstro renascer: volta ao ponto inicial, "zerado"
  Game_Event.prototype.mpRevive = function () {
    var self = this;
    ['A', 'B', 'C', 'D'].forEach(function (k) {
      $gameSelfSwitches.setValue([self._mapId, self._eventId, k], false);
    });
    this._erased = false;
    var d = this.event();
    if (d) this.locate(d.x, d.y);
    this.refresh();
  };

  // st: 'idle' (livre) | 'fight' (alguém lutando) | 'dead' (derrotado, esperando renascer)
  Game_Event.prototype.mpSetMState = function (st) {
    var wasDead = this._mpMState === 'dead';
    if (st === 'idle') {
      this._mpMState = undefined;
      if (wasDead || this._erased || this.mpHasSelfSwitch()) this.mpRevive();
    } else {
      this._mpMState = st;
      if (st === 'dead') this.erase();
    }
  };

  // full = lista completa (ao entrar no mapa): monstros que não estão na lista estão livres
  MP.applyMonsters = function (mapId, list, full) {
    if (!$gameMap || mapId !== $gameMap.mapId()) return;
    var seen = {};
    (list || []).forEach(function (m) {
      seen[m.i] = true;
      var ev = $gameMap.event(m.i);
      if (ev && ev.mpIsMonster()) ev.mpSetMState(m.st);
    });
    if (full) {
      $gameMap.events().forEach(function (ev) {
        if (ev.mpIsMonster() && !seen[ev.eventId()]) ev.mpSetMState('idle');
      });
    }
  };

  // pede ao servidor para lutar com o monstro (só um jogador por vez)
  MP.claimMonster = function (eventId, done) {
    MP.socket.timeout(5000).emit('monster:claim', { eventId: eventId }, function (err, res) {
      if (err || !res) done(false, 'O servidor não respondeu.', null);
      else if (!res.ok) done(false, res.error, res);
      else done(true, '', res);
    });
  };

  // "Processamento de batalha" num evento <monster>: primeiro reserva o monstro no servidor
  var _command301 = Game_Interpreter.prototype.command301;
  Game_Interpreter.prototype.command301 = function () {
    var ev = null;
    if (MP.connected && !$gameParty.inBattle() && this._eventId > 0 && $gameMap) {
      var e = $gameMap.event(this._eventId);
      if (e && e.mpIsMonster()) ev = e;
    }
    if (ev) {
      var self = this;
      var st = this._mpClaim;
      if (st === undefined) {
        this._mpClaim = 'pending';
        MP.claimMonster(ev.eventId(), function (ok, msg, res) {
          self._mpClaim = ok ? 'ok' : 'denied';
          self._mpMsg = msg;
          self._mpRes = res;
        });
        return false;                 // repete este comando no próximo frame (espera a resposta)
      }
      if (st === 'pending' || st === 'asking' || st === 'waitingHost') return false;

      if (st === 'denied') {
        var res = this._mpRes || {};
        if (COOP && res.help && !MP.coopGuest) {      // ocupado, mas dá para pedir para ajudar
          this._mpClaim = 'asking';
          MP.coopAskDialog(res.host, function (yes) { self._mpClaim = yes ? 'requesting' : 'cancel'; });
          return false;
        }
        this._mpClaim = undefined;
        $gameMessage.add(this._mpMsg || 'Este monstro está ocupado.');
        this.setWaitMode('message');
        return true;
      }
      if (st === 'cancel') { this._mpClaim = undefined; return true; }
      if (st === 'requesting') {
        this._mpClaim = 'waitingHost';
        MP.coopRequest(ev.eventId(), function (ok, msg) {
          self._mpClaim = ok ? 'joined' : 'refused';
          self._mpMsg = msg;
        });
        return false;
      }
      if (st === 'joined') { this._mpClaim = undefined; return true; }   // entrou como ajudante
      if (st === 'refused') {
        this._mpClaim = undefined;
        $gameMessage.add(this._mpMsg || 'Não foi possível ajudar.');
        this.setWaitMode('message');
        return true;
      }
      this._mpClaim = undefined;      // 'ok': a luta é sua
      MP.fightMonster = { id: ev.eventId(), respawn: ev.mpRespawnSecs(), at: Date.now(), began: false };
    }
    return _command301.call(this);
  };

  // fim da batalha (0 = venceu, 1 = fugiu, 2 = perdeu): avisa o servidor
  var _BattleManager_endBattle = BattleManager.endBattle;
  BattleManager.endBattle = function (result) {
    coopTry('fim', function () { MP.coopHostEnd(result); });   // avisa os ajudantes primeiro
    _BattleManager_endBattle.call(this, result);
    var f = MP.fightMonster;
    MP.fightMonster = null;
    if (f && MP.connected) {
      MP.socket.emit('monster:end', { eventId: f.id, result: result, respawn: f.respawn });
    }
  };

  //---------------------------------------------------------------------------
  // Batalha em grupo: entrar na batalha de um amigo
  //   anfitrião = quem luta com o monstro (a batalha roda no jogo dele)
  //   ajudante  = quem entra depois (usa um painel com os comandos)
  //---------------------------------------------------------------------------
  MP.guests = [];            // (anfitrião) ajudantes que entraram na minha batalha
  MP.coopGuest = null;       // (ajudante) dados da batalha que estou ajudando
  MP.coopWait = null;        // (anfitrião) esperando o comando dos ajudantes
  MP.coopPending = null;     // (ajudante) pedido de ajuda aguardando resposta
  MP.coopEndedSent = false;
  MP.coopUi = null;
  MP.coopBannerEl = null;
  MP.coopHostPromptEl = null;
  MP.coopHostPromptReq = 0;

  // um erro neste recurso nunca pode derrubar uma batalha normal
  function coopTry(label, fn) {
    try { return fn(); } catch (e) { console.error('[MP] batalha em grupo (' + label + '):', e); }
  }

  function scopeKind(scope) {
    return { 0: 'none', 1: 'enemy', 2: 'allEnemies', 3: 'rand', 4: 'rand', 5: 'rand', 6: 'rand',
             7: 'ally', 8: 'allAllies', 11: 'self' }[scope];
  }

  var _BM_startTurn = BattleManager.startTurn;

  // ---------------- ANFITRIÃO ----------------
  MP.coopHostSend = function (kind, data, to) {
    if (MP.socket && MP.connected) MP.socket.emit('coop:host', { kind: kind, data: data || {}, to: to });
  };

  // escreve uma linha no relato da batalha (e os ajudantes recebem junto)
  MP.battleLog = function (text) {
    var w = BattleManager._logWindow;
    if (w && w.push) w.push('addText', text);
  };

  MP.coopSnapshot = function () {
    return {
      turn: $gameTroop.turnCount(),
      enemies: $gameTroop.members().map(function (e, i) {
        return { i: i, name: e.name(), hp: e.hp, mhp: e.mhp, alive: e.isAlive() };
      }),
      party: $gameParty.battleMembers().map(function (a, i) {
        return { i: i, name: a.name(), hp: a.hp, mhp: a.mhp, mp: a.mp, mmp: a.mmp,
                 alive: a.isAlive(), guest: !!a._mpGuest };
      })
    };
  };

  MP.coopSendState = function () {
    if (MP.guests.length) MP.coopHostSend('state', MP.coopSnapshot());
  };

  // tira uma "foto" da tela de batalha e manda aos ajudantes (chamado logo depois de cada desenho do jogo)
  MP.coopFrameAt = 0;
  MP.coopOff = null;
  MP.coopCaptureFrame = function () {
    var now = Date.now();
    if (now - MP.coopFrameAt < 1000 / COOP_FPS) return;
    var src = window.Graphics && Graphics._canvas;
    if (!src || !MP.socket || !MP.connected || !src.width) return;
    MP.coopFrameAt = now;
    var w = Math.max(16, Math.round(src.width * COOP_SCALE));
    var h = Math.max(16, Math.round(src.height * COOP_SCALE));
    var off = MP.coopOff || (MP.coopOff = document.createElement('canvas'));
    if (off.width !== w || off.height !== h) { off.width = w; off.height = h; }
    off.getContext('2d').drawImage(src, 0, 0, w, h);
    var url = off.toDataURL('image/jpeg', COOP_QUALITY);
    var bin = atob(url.slice(url.indexOf(',') + 1));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    MP.socket.volatile.emit('coop:frame', bytes.buffer);   // se a rede estiver lenta, pula o quadro
  };

  MP.coopAdd = function (gid, name, snapshot) {
    if (!$gameParty.inBattle()) return;
    var actor = JsonEx.parse(snapshot);
    if (!(actor instanceof Game_Actor) || !$dataActors[actor._actorId]) throw new Error('personagem inválido');
    if (MP.guests.length >= 3 || $gameParty.battleMembers().length >= $gameParty.maxBattleMembers()) {
      throw new Error('batalha cheia');
    }
    actor._mpGuest = true;
    actor._mpGid = gid;
    actor.setName(name);
    MP.guests.push(actor);
    actor.onBattleStart();
    var scene = SceneManager._scene;
    if (scene && scene._statusWindow) scene._statusWindow.refresh();
    MP.battleLog(name + ' entrou na batalha para ajudar!');
    MP.coopSendState();
  };

  MP.coopRemove = function (gid) {
    var g = MP.guests.filter(function (x) { return x._mpGid === gid; })[0];
    if (!g) return;
    MP.guests = MP.guests.filter(function (x) { return x !== g; });
    MP.battleLog(g.name() + ' saiu da batalha.');
    var scene = SceneManager._scene;
    if (scene && scene._statusWindow) scene._statusWindow.refresh();
    if (MP.coopWait) {
      delete MP.coopWait.pending[gid];
      if (!Object.keys(MP.coopWait.pending).length) MP.coopFinishWait();
    }
    MP.coopSendState();
  };

  MP.coopBuildCommands = function (g) {
    var list = [
      { t: 'attack', n: 'Atacar', k: 'enemy', ok: true },
      { t: 'guard', n: 'Defender', k: 'none', ok: true }
    ];
    var basic = {};            // "Atacar" e "Defender" já estão na lista
    basic[g.attackSkillId()] = true;
    if (g.guardSkillId) basic[g.guardSkillId()] = true;
    g.skills().forEach(function (sk) {
      if (!sk || basic[sk.id] || (sk.occasion !== 0 && sk.occasion !== 1)) return;
      var k = scopeKind(sk.scope);
      if (!k) return;
      list.push({ t: 'skill', id: sk.id, n: sk.name, k: k, mp: g.skillMpCost(sk), tp: g.skillTpCost(sk),
                  ok: g.canUse(sk) });
    });
    return list;
  };

  // depois que o anfitrião escolheu, pergunta aos ajudantes o que fazer neste turno
  MP.coopAskCommands = function () {
    var pending = {};
    var n = 0;
    var enemies = $gameTroop.members().map(function (e, i) {
      return { i: i, n: e.name(), hp: e.hp, mhp: e.mhp, alive: e.isAlive() };
    });
    var allies = $gameParty.members().map(function (a, i) {
      return { i: i, n: a.name(), hp: a.hp, mhp: a.mhp, alive: a.isAlive() };
    });
    MP.guests.forEach(function (g) {
      if (!g.isAlive() || g.numActions() === 0 || !g.canMove()) return;
      pending[g._mpGid] = true;
      n++;
      MP.coopHostSend('turn', { cmds: MP.coopBuildCommands(g), enemies: enemies, allies: allies, ms: 20000 }, g._mpGid);
    });
    if (!n) return 0;
    MP.coopWait = { pending: pending, timer: setTimeout(function () { coopTry('espera', MP.coopFinishWait); }, 20500) };
    MP.coopShowBanner('Aguardando o comando dos ajudantes...');
    return n;
  };

  MP.coopFinishWait = function () {
    var w = MP.coopWait;
    if (!w) return;
    clearTimeout(w.timer);
    MP.coopWait = null;
    MP.coopHideBanner();
    if (BattleManager._phase === 'mpwait') _BM_startTurn.call(BattleManager);   // segue o turno
  };

  // comando recebido de um ajudante
  MP.coopCommand = function (gid, d) {
    var g = MP.guests.filter(function (x) { return x._mpGid === gid; })[0];
    if (!g || !MP.coopWait || !MP.coopWait.pending[gid]) return;
    var a = new Game_Action(g);
    var ok = false;
    if (d.t === 'guard') {
      a.setGuard();
      ok = a.isValid();
    } else if (d.t === 'skill') {
      var id = d.id | 0;
      var offered = g.skills().some(function (sk) {
        return sk && sk.id === id && (sk.occasion === 0 || sk.occasion === 1) && !!scopeKind(sk.scope);
      });
      if (offered) { a.setSkill(id); ok = a.isValid(); }
    }
    if (!ok) { a = new Game_Action(g); a.setAttack(); }      // qualquer coisa estranha vira ataque
    var t = Number(d.target);
    if (isFinite(t) && t >= 0) {
      var count = a.isForFriend() ? $gameParty.members().length : $gameTroop.members().length;
      if (t < count) a.setTarget(t | 0);
    }
    g._actions = [a];
    delete MP.coopWait.pending[gid];
    if (!Object.keys(MP.coopWait.pending).length) MP.coopFinishWait();
  };

  // a batalha acabou: manda o resultado a todos os ajudantes
  MP.coopHostEnd = function (result) {
    if (!MP.guests.length || MP.coopEndedSent) return;
    MP.coopEndedSent = true;
    var per = {};
    MP.guests.forEach(function (g) { per[g._mpGid] = { hp: g.hp, mp: g.mp, tp: g.tp }; });
    var exp = (result === 0 && BattleManager._rewards) ? BattleManager._rewards.exp : 0;
    MP.coopHostSend('end', { result: result, exp: exp || 0, per: per });
    if (MP.coopWait) { clearTimeout(MP.coopWait.timer); MP.coopWait = null; }
    MP.coopHideBanner();
  };

  MP.coopHostMsg = function (m) {
    var d = m.data || {};
    if (m.kind === 'join') MP.coopAdd(m.from, String(d.name || 'Ajudante'), String(d.snapshot || ''));
    else if (m.kind === 'left') MP.coopRemove(m.from);
    else if (m.kind === 'cmd') MP.coopCommand(m.from, d);
  };

  // aviso "Fulano quer ajudar. Aceitar?" na tela do anfitrião
  MP.coopHostPromptClose = function () {
    if (MP.coopHostPromptTimer) { clearTimeout(MP.coopHostPromptTimer); MP.coopHostPromptTimer = null; }
    if (MP.coopHostPromptEl && MP.coopHostPromptEl.parentNode) {
      MP.coopHostPromptEl.parentNode.removeChild(MP.coopHostPromptEl);
    }
    MP.coopHostPromptEl = null;
    MP.coopHostPromptReq = 0;
  };

  MP.coopHostPrompt = function (reqId, from) {
    MP.coopHostPromptClose();
    var full = !$gameParty || !$gameParty.inBattle() || MP.guests.length >= 3 ||
      $gameParty.battleMembers().length >= $gameParty.maxBattleMembers();
    if (!COOP || full) {
      MP.socket.emit('coop:answer', { reqId: reqId, accept: false });
      return;
    }
    var box = el('div', BOX_CSS + 'width:300px;z-index:110;');
    box.appendChild(el('div', 'font-size:16px;margin-bottom:8px;', from + ' quer ajudar na batalha.'));
    box.appendChild(el('div', 'font-size:14px;color:#cfe;margin-bottom:8px;', 'Aceitar a ajuda?'));
    function answer(accept) {
      MP.coopHostPromptClose();
      MP.socket.emit('coop:answer', { reqId: reqId, accept: accept });
    }
    box.appendChild(btn('Aceitar', function () { answer(true); }, true));
    box.appendChild(btn('Recusar', function () { answer(false); }, false));
    document.body.appendChild(box);
    MP.coopHostPromptEl = box;
    MP.coopHostPromptReq = reqId;
    MP.coopHostPromptTimer = setTimeout(function () {
      if (MP.coopHostPromptEl === box) answer(false);
    }, 18000);
    MP.coopTick();
  };

  MP.coopShowBanner = function (text) {
    MP.coopHideBanner();
    var b = el('div',
      'position:fixed;z-index:96;transform:translateX(-50%);padding:5px 14px;border-radius:6px;' +
      'background:rgba(10,20,40,0.9);border:1px solid #c9a24b;color:#ffe9a0;font-size:14px;' +
      'font-family:GameFont,sans-serif;pointer-events:none;', text);
    document.body.appendChild(b);
    MP.coopBannerEl = b;
    MP.coopTick();
  };

  MP.coopHideBanner = function () {
    if (MP.coopBannerEl && MP.coopBannerEl.parentNode) MP.coopBannerEl.parentNode.removeChild(MP.coopBannerEl);
    MP.coopBannerEl = null;
  };

  // ---------------- AJUDANTE ----------------
  MP.coopAskDialog = function (hostName, cb) {
    var box = el('div', BOX_CSS + 'width:330px;z-index:110;');
    box.appendChild(el('div', 'font-size:16px;margin-bottom:8px;', hostName + ' está lutando com este monstro.'));
    box.appendChild(el('div', 'font-size:14px;color:#cfe;margin-bottom:8px;', 'Pedir para ajudar na batalha?'));
    function done(yes) {
      if (box.parentNode) box.parentNode.removeChild(box);
      MP.coopAskEl = null;
      cb(yes);
    }
    box.appendChild(btn('Pedir ajuda', function () { done(true); }, true));
    box.appendChild(btn('Cancelar', function () { done(false); }, false));
    document.body.appendChild(box);
    MP.coopAskEl = box;
    MP.coopTick();
  };

  MP.coopRequest = function (eventId, done) {
    var leader = $gameParty.leader();
    var snapshot = JsonEx.stringify(leader);
    MP.coopPending = done;
    MP.socket.timeout(8000).emit('coop:request', { eventId: eventId, snapshot: snapshot }, function (err, res) {
      if (err || !res || !res.ok) {
        if (MP.coopPending === done) { MP.coopPending = null; done(false, (res && res.error) || 'O servidor não respondeu.'); }
      }
    });
    setTimeout(function () {
      if (MP.coopPending === done) { MP.coopPending = null; done(false, 'Sem resposta do anfitrião.'); }
    }, 30000);
  };

  MP.coopStart = function (hostName) {
    MP.coopClose(true);
    MP.coopGuest = { host: hostName, state: null, turn: null, deadline: 0, over: false,
                     startedAt: Date.now(), gotFrame: false, textMode: false, decoding: false };
    MP.coopBuildOverlay();
    MP.coopLog('Você entrou na batalha de ' + hostName + '!');
    coopTry('música', function () {          // toca a música de batalha no jogo de quem ajuda
      if (window.AudioManager && $dataSystem && $dataSystem.battleBgm) {
        AudioManager.stopBgs();
        AudioManager.playBgm($dataSystem.battleBgm);
      }
    });
    if (MP.socket) MP.socket.emit('battle', { on: true });
  };

  MP.coopClose = function (silent) {
    var u = MP.coopUi;
    if (u) {
      [u.box, u.video, u.cmdBox, u.toast].forEach(function (n) {
        if (n && n.parentNode) n.parentNode.removeChild(n);
      });
    }
    MP.coopUi = null;
    if (MP.coopGuest) {
      MP.coopGuest = null;
      coopTry('música', function () { if ($gameMap && $gameMap.autoplay) $gameMap.autoplay(); });   // volta a música do mapa
      if (!silent && MP.socket && MP.connected) MP.socket.emit('battle', { on: false });
    }
  };

  // botão "Sair": desiste de ajudar (sem recompensa)
  MP.coopLeave = function () {
    if (MP.socket) MP.socket.emit('coop:leave');
    MP.coopClose(false);
  };

  // limpeza geral (desconexão, troca de personagem)
  MP.coopCleanup = function () {
    MP.guests = [];
    if (MP.coopWait) { clearTimeout(MP.coopWait.timer); MP.coopWait = null; }
    MP.coopHideBanner();
    MP.coopHostPromptClose();
    if (MP.coopAskEl && MP.coopAskEl.parentNode) MP.coopAskEl.parentNode.removeChild(MP.coopAskEl);
    MP.coopAskEl = null;
    MP.coopPending = null;
    MP.coopClose(true);
  };

  function hpRow(name, hp, mhp, dead, mp, mmp) {
    var pct = mhp > 0 ? Math.max(0, Math.min(100, Math.round(hp * 100 / mhp))) : 0;
    var row = el('div', 'margin:3px 0;' + (dead ? 'opacity:0.45;' : ''));
    var top = el('div', 'display:flex;justify-content:space-between;');
    top.appendChild(el('span', '', name));
    top.appendChild(el('span', 'color:#9fd0ff;', hp + '/' + mhp));
    var bar = el('div', 'height:5px;background:#333;border-radius:3px;overflow:hidden;');
    bar.appendChild(el('div', 'height:100%;width:' + pct + '%;background:' +
      (pct > 50 ? '#3ddc84' : pct > 20 ? '#ffb300' : '#ff5252') + ';'));
    row.appendChild(top);
    row.appendChild(bar);
    if (mmp) row.appendChild(el('div', 'font-size:11px;color:#8ab;', 'MP ' + mp + '/' + mmp));
    return row;
  }

  MP.coopBuildOverlay = function () {
    var uiCss = 'font-family:GameFont,sans-serif;font-size:13px;color:#fff;background:rgba(10,20,40,0.92);' +
                'border:2px solid #c9a24b;border-radius:8px;';
    // a batalha do anfitrião, transmitida em vídeo, cobre a tela do jogo
    var video = document.createElement('canvas');
    video.width = 16;
    video.height = 12;
    video.style.cssText = 'position:fixed;z-index:94;display:none;background:#000;pointer-events:none;';
    document.body.appendChild(video);

    // barra pequena no canto: quem estou ajudando + sair (e o modo texto, se o vídeo não chegar)
    var box = el('div', 'position:fixed;z-index:96;width:260px;padding:6px 10px;' + uiCss);
    var head = el('div', 'display:flex;justify-content:space-between;align-items:center;');
    head.appendChild(el('div', 'font-size:14px;color:#ffd86b;', 'Ajudando ' + MP.coopGuest.host));
    var leave = btn('Sair', function () { MP.coopLeave(); }, false);
    leave.style.margin = '0';
    leave.style.padding = '3px 10px';
    head.appendChild(leave);
    var text = el('div', 'display:none;margin-top:6px;');
    var ui = {
      box: box, video: video, text: text,
      turn: el('div', 'font-size:12px;color:#9aa;margin-bottom:4px;'),
      en: el('div', ''),
      pa: el('div', 'margin-top:2px;'),
      log: el('div', 'margin-top:8px;height:110px;overflow-y:auto;background:rgba(0,0,0,0.35);' +
                     'padding:4px;border-radius:4px;font-size:12px;'),
      cmdBox: el('div', 'position:fixed;z-index:97;display:none;width:300px;padding:8px 10px;' + uiCss),
      timer: el('div', 'font-size:12px;color:#ffe9a0;'),
      cmd: el('div', 'margin-top:2px;')
    };
    [ui.turn, el('div', 'color:#ff9d9d;font-size:12px;', 'Inimigos'), ui.en,
      el('div', 'color:#9be29b;font-size:12px;margin-top:6px;', 'Grupo'), ui.pa, ui.log
    ].forEach(function (n) { text.appendChild(n); });
    box.appendChild(head);
    box.appendChild(text);
    ui.cmdBox.appendChild(ui.timer);
    ui.cmdBox.appendChild(ui.cmd);
    document.body.appendChild(box);
    document.body.appendChild(ui.cmdBox);
    MP.coopUi = ui;
    MP.coopTick();
  };

  // quadro de vídeo recebido do anfitrião
  MP.coopFrame = function (buf) {
    var g = MP.coopGuest;
    var u = MP.coopUi;
    if (!g || !u || !u.video || g.decoding || g.over) return;
    g.decoding = true;
    function show(img, w, h) {
      if (MP.coopGuest !== g || !MP.coopUi || MP.coopUi.video !== u.video) return;
      var v = u.video;
      if (v.width !== w || v.height !== h) { v.width = w; v.height = h; }
      v.getContext('2d').drawImage(img, 0, 0);
      if (!g.gotFrame) {
        g.gotFrame = true;
        v.style.display = 'block';
        u.text.style.display = 'none';
      }
    }
    var blob = new Blob([buf], { type: 'image/jpeg' });
    if (window.createImageBitmap) {
      createImageBitmap(blob).then(function (bmp) {
        show(bmp, bmp.width, bmp.height);
        if (bmp.close) bmp.close();
        g.decoding = false;
      }, function () { g.decoding = false; });
    } else {
      var img = new Image();
      var url = URL.createObjectURL(blob);
      img.onload = function () { show(img, img.width, img.height); URL.revokeObjectURL(url); g.decoding = false; };
      img.onerror = function () { URL.revokeObjectURL(url); g.decoding = false; };
      img.src = url;
    }
  };

  // aviso rápido no alto da tela (ex.: resultado da batalha)
  MP.coopToast = function (text) {
    var u = MP.coopUi;
    if (!u) return;
    if (u.toast && u.toast.parentNode) u.toast.parentNode.removeChild(u.toast);
    var t = el('div',
      'position:fixed;z-index:98;transform:translateX(-50%);padding:8px 18px;border-radius:8px;' +
      'background:rgba(10,20,40,0.94);border:2px solid #ffd86b;color:#ffd86b;font-size:18px;' +
      'font-family:GameFont,sans-serif;pointer-events:none;', text);
    document.body.appendChild(t);
    u.toast = t;
    MP.coopTick();
  };

  MP.coopRender = function () {
    var u = MP.coopUi;
    var g = MP.coopGuest;
    if (!u || !g || !g.state) return;
    var st = g.state;
    u.turn.textContent = st.turn ? 'Turno ' + st.turn : '';
    u.en.innerHTML = '';
    (st.enemies || []).forEach(function (e) { u.en.appendChild(hpRow(e.name, e.hp, e.mhp, !e.alive)); });
    u.pa.innerHTML = '';
    (st.party || []).forEach(function (a) {
      var label = a.name + (a.guest ? (a.name === MP.name ? ' (você)' : '') : ' (anfitrião)');
      u.pa.appendChild(hpRow(label, a.hp, a.mhp, !a.alive, a.mp, a.mmp));
    });
  };

  MP.coopLog = function (text) {
    var u = MP.coopUi;
    if (!u) return;
    u.log.appendChild(el('div', 'padding:1px 0;word-break:break-word;', String(text)));
    while (u.log.childNodes.length > 60) u.log.removeChild(u.log.firstChild);
    u.log.scrollTop = u.log.scrollHeight;
  };

  MP.coopShowTurn = function (d) {
    var u = MP.coopUi;
    var g = MP.coopGuest;
    if (!u || !g || g.over) return;
    g.turn = d;
    g.deadline = Date.now() + (d.ms || 20000);
    u.cmdBox.style.display = 'block';
    u.cmd.innerHTML = '';
    u.cmd.appendChild(el('div', 'color:#ffd86b;margin:4px 0;', 'Sua vez! Escolha uma ação:'));
    d.cmds.forEach(function (c) {
      var label = c.n + (c.mp ? '  (MP ' + c.mp + ')' : '') + (c.tp ? '  (TP ' + c.tp + ')' : '');
      var b = btn(label, function () { MP.coopPick(c); }, false, c.ok === false);
      b.style.margin = '2px 4px 2px 0';
      b.style.padding = '4px 9px';
      b.style.fontSize = '13px';
      u.cmd.appendChild(b);
    });
  };

  MP.coopPick = function (c) {
    var g = MP.coopGuest;
    if (!g || !g.turn) return;
    if (c.k === 'enemy') MP.coopChooseTarget(c, g.turn.enemies, 'Escolha o inimigo:');
    else if (c.k === 'ally') MP.coopChooseTarget(c, g.turn.allies, 'Escolha o aliado:');
    else MP.coopSendCommand(c, -1);
  };

  MP.coopChooseTarget = function (c, list, title) {
    var u = MP.coopUi;
    var g = MP.coopGuest;
    if (!u || !g) return;
    u.cmd.innerHTML = '';
    u.cmd.appendChild(el('div', 'color:#ffd86b;margin:4px 0;', title));
    (list || []).forEach(function (t) {
      var b = btn(t.n + '  (' + t.hp + '/' + t.mhp + ')', function () { MP.coopSendCommand(c, t.i); }, false, !t.alive);
      b.style.margin = '2px 4px 2px 0';
      b.style.padding = '4px 9px';
      b.style.fontSize = '13px';
      u.cmd.appendChild(b);
    });
    var back = btn('Voltar', function () { MP.coopShowTurn(g.turn); }, false);
    back.style.margin = '2px 0';
    back.style.padding = '4px 9px';
    back.style.fontSize = '13px';
    u.cmd.appendChild(back);
  };

  MP.coopSendCommand = function (c, target) {
    var u = MP.coopUi;
    var g = MP.coopGuest;
    if (!g || !g.turn) return;
    MP.socket.emit('coop:guest', { kind: 'cmd', data: { t: c.t, id: c.id, target: target } });
    g.turn = null;
    if (u) {
      u.cmd.innerHTML = '';
      u.cmd.appendChild(el('div', 'color:#9be29b;margin:4px 0;', 'Ação enviada: ' + c.n + '. Aguardando...'));
      u.timer.textContent = '';
      setTimeout(function () {                  // some depois de um instante, para ver a batalha
        if (MP.coopUi === u && MP.coopGuest && !MP.coopGuest.turn) u.cmdBox.style.display = 'none';
      }, 1500);
    }
  };

  // o anfitrião mandou o resultado final
  MP.coopFinish = function (d) {
    var g = MP.coopGuest;
    if (!g || g.over) return;
    g.over = true;
    g.turn = null;
    var leader = $gameParty && $gameParty.leader();
    var mine = d.per && MP.socket && d.per[MP.socket.id];
    if (d.aborted) {
      MP.coopLog('A batalha foi encerrada' + (d.reason ? ': ' + d.reason : '.'));
    } else {
      MP.coopLog(d.result === 0 ? 'Vitória!' : d.result === 1 ? 'A batalha terminou.' : 'Derrota...');
      if (leader && mine) {
        leader.setHp(mine.hp);
        leader.setMp(mine.mp);
        leader.setTp(mine.tp);
      }
      if (leader && d.result === 0 && d.exp > 0) {
        leader.gainExp(d.exp);
        MP.coopLog('Você ganhou ' + d.exp + ' de EXP.');
      }
    }
    if (MP.coopUi) {
      MP.coopUi.cmd.innerHTML = '';
      MP.coopUi.timer.textContent = '';
      MP.coopUi.cmdBox.style.display = 'none';
    }
    if (d.aborted) MP.coopToast('A batalha foi encerrada');
    else if (d.result === 0) MP.coopToast('Vitória!' + (d.exp > 0 ? '  +' + d.exp + ' EXP' : ''));
    else if (d.result === 1) MP.coopToast('A batalha terminou');
    else MP.coopToast('Derrota...');
    MP.nextSaveAt = Date.now() + 4000;       // grava logo o EXP ganho
    setTimeout(function () { if (MP.coopGuest === g) MP.coopClose(false); }, 3500);
  };

  MP.coopGuestMsg = function (m) {
    var g = MP.coopGuest;
    if (!g) return;
    var d = m.data || {};
    if (m.kind === 'state') { g.state = d; MP.coopRender(); }
    else if (m.kind === 'log') MP.coopLog(d.text);
    else if (m.kind === 'turn') MP.coopShowTurn(d);
    else if (m.kind === 'end') MP.coopFinish(d);
  };

  // posiciona avisos e painel em relação à tela do jogo; contagem regressiva do turno
  MP.coopTick = function () {
    var c = window.Graphics && Graphics._canvas;
    if (!c) return;
    var r = c.getBoundingClientRect();
    var u = MP.coopUi;
    if (u && u.box) {
      u.box.style.top = Math.round(r.top + 8) + 'px';
      u.box.style.left = Math.max(0, Math.round(r.right - u.box.offsetWidth - 8)) + 'px';
      if (u.video) {                              // o vídeo cobre exatamente a tela do jogo
        u.video.style.left = Math.round(r.left) + 'px';
        u.video.style.top = Math.round(r.top) + 'px';
        u.video.style.width = Math.round(r.width) + 'px';
        u.video.style.height = Math.round(r.height) + 'px';
      }
      if (u.cmdBox) {
        u.cmdBox.style.left = Math.max(0, Math.round(r.right - u.cmdBox.offsetWidth - 10)) + 'px';
        u.cmdBox.style.top = Math.max(0, Math.round(r.bottom - u.cmdBox.offsetHeight - 10)) + 'px';
      }
      if (u.toast) {
        u.toast.style.left = Math.round(r.left + r.width / 2) + 'px';
        u.toast.style.top = Math.round(r.top + 14) + 'px';
      }
      var g = MP.coopGuest;
      // se o vídeo não chegar em 4 segundos, mostra o painel de texto como reserva
      if (g && !g.gotFrame && !g.textMode && Date.now() - g.startedAt > 4000) {
        g.textMode = true;
        u.text.style.display = 'block';
        MP.coopRender();
      }
      if (g && g.turn) {
        var left = Math.max(0, Math.ceil((g.deadline - Date.now()) / 1000));
        u.timer.textContent = 'Tempo: ' + left + 's';
        if (left <= 0) {
          g.turn = null;
          u.cmd.innerHTML = '';
          u.cmd.appendChild(el('div', 'color:#aaa;margin:4px 0;', 'Tempo esgotado: ação automática.'));
          u.timer.textContent = '';
          setTimeout(function () {
            if (MP.coopUi === u && MP.coopGuest && !MP.coopGuest.turn) u.cmdBox.style.display = 'none';
          }, 1500);
        }
      }
    }
    var cx = Math.round(r.left + r.width / 2);
    if (MP.coopBannerEl) {
      MP.coopBannerEl.style.left = cx + 'px';
      MP.coopBannerEl.style.top = Math.round(r.top + 8) + 'px';
    }
    [MP.coopHostPromptEl, MP.coopAskEl].forEach(function (b) {
      if (b) { b.style.left = cx + 'px'; b.style.top = Math.round(r.top + r.height * 0.32) + 'px'; }
    });
  };

  // ---------------- ganchos do RPG Maker (protegidos) ----------------
  if (COOP) {
    // ajudantes entram na lista de membros enquanto durar a batalha
    var _GP_allMembers = Game_Party.prototype.allMembers;
    Game_Party.prototype.allMembers = function () {
      var list = _GP_allMembers.call(this);
      return (MP.guests && MP.guests.length) ? list.concat(MP.guests) : list;
    };

    // o comando dos ajudantes vem do painel deles, não da tela do anfitrião
    var _GA_isAutoBattle = Game_Actor.prototype.isAutoBattle;
    Game_Actor.prototype.isAutoBattle = function () {
      return !!this._mpGuest || _GA_isAutoBattle.call(this);
    };

    // o RPG Maker acha o autor da ação pelo número do ator: o ajudante precisa ser lembrado direto
    var _GAct_setSubject = Game_Action.prototype.setSubject;
    Game_Action.prototype.setSubject = function (subject) {
      _GAct_setSubject.call(this, subject);
      this._mpSubject = (subject && subject._mpGuest) ? subject : null;
    };
    var _GAct_subject = Game_Action.prototype.subject;
    Game_Action.prototype.subject = function () {
      return this._mpSubject || _GAct_subject.call(this);
    };

    // o turno só começa depois que os ajudantes escolheram (ou o tempo acabou)
    BattleManager.startTurn = function () {
      var asked = 0;
      if (MP.guests.length && !MP.coopWait) {
        asked = coopTry('pedir comandos', function () { return MP.coopAskCommands(); }) || 0;
      }
      if (asked > 0) { this._phase = 'mpwait'; return; }
      _BM_startTurn.call(this);
    };

    var _BM_startInput = BattleManager.startInput;
    BattleManager.startInput = function () {
      _BM_startInput.call(this);
      if (MP.guests.length) coopTry('estado', MP.coopSendState);
    };
    var _BM_endAction = BattleManager.endAction;
    BattleManager.endAction = function () {
      _BM_endAction.call(this);
      if (MP.guests.length) coopTry('estado', MP.coopSendState);
    };

    // o relato da batalha também vai para os ajudantes
    var _WBL_addText = Window_BattleLog.prototype.addText;
    Window_BattleLog.prototype.addText = function (text) {
      _WBL_addText.call(this, text);
      if (MP.guests.length) MP.coopHostSend('log', { text: String(text) });
    };

    // depois de cada desenho do jogo, se houver ajudantes, transmite a tela de batalha
    var _Graphics_render = Graphics.render;
    Graphics.render = function () {
      _Graphics_render.apply(this, arguments);
      if (MP.guests.length && this._rendered) coopTry('vídeo', MP.coopCaptureFrame);
    };

    // enquanto ajuda, o personagem fica parado no mapa e não abre o menu
    var _GPl_canMove = Game_Player.prototype.canMove;
    Game_Player.prototype.canMove = function () {
      return !MP.coopGuest && _GPl_canMove.call(this);
    };
    var _SM_isMenuEnabled = Scene_Map.prototype.isMenuEnabled;
    Scene_Map.prototype.isMenuEnabled = function () {
      return !MP.coopGuest && _SM_isMenuEnabled.call(this);
    };
  }

  // este evento deve copiar o regente (em vez de se mover sozinho)?
  Game_Event.prototype.mpFollowing = function () {
    return MP.connected && !MP.isAuth && this._mpTx !== undefined && this.mpIsSync();
  };

  Game_Event.prototype.mpStep = function () {
    if (this.mpFrozen() || this._locked || this.isMoving() || this._moveRouteForcing) return;
    var dx = this._mpTx - this._x;
    var dy = this._mpTy - this._y;
    if (dx !== 0 || dy !== 0) {
      if (Math.abs(dx) + Math.abs(dy) <= 3) {
        var through = this._through;
        this._through = true;           // o jogador local não trava o passo do NPC
        if (dx !== 0) this.moveStraight(dx > 0 ? 6 : 4);
        else this.moveStraight(dy > 0 ? 2 : 8);
        this._through = through;
      } else {
        this.locate(this._mpTx, this._mpTy);
      }
    } else if (this.direction() !== this._mpTd && !this.isDirectionFixed()) {
      this.setDirection(this._mpTd);
    }
  };

  var _Game_Event_update = Game_Event.prototype.update;
  Game_Event.prototype.update = function () {
    _Game_Event_update.call(this);
    if (this.mpFollowing()) this.mpStep();
  };

  // quem copia o regente não anda sozinho
  ['moveTypeRandom', 'moveTypeTowardPlayer', 'moveTypeCustom'].forEach(function (fn) {
    var original = Game_Event.prototype[fn];
    Game_Event.prototype[fn] = function () {
      if (this.mpFollowing() || this.mpFrozen()) return;   // copiando o regente, ou lutando
      original.call(this);
    };
  });

  //---------------------------------------------------------------------------
  // Jogadores remotos
  //---------------------------------------------------------------------------
  MP.applyState = function (s) {
    if (!$gameMap || s.mapId !== $gameMap.mapId()) return;
    var r = MP.remotes[s.id];
    if (!r) {
      r = new Game_RemotePlayer(s.id);
      r.locate(s.x, s.y);
      r.setDirection(s.d || 2);
      MP.remotes[s.id] = r;
    }
    r._mpName = s.name;
    r._mpBattle = !!s.b;
    r._tx = s.x;
    r._ty = s.y;
    r._td = s.d || 2;
    r.setImage(s.cn, s.ci);
    r.setMoveSpeed(s.ms || 4);
  };

  MP.sendState = function () {
    if (!MP.connected || !$gamePlayer || !$gameMap) return;
    var p = $gamePlayer;
    var info = window.$dataMapInfos && $dataMapInfos[$gameMap.mapId()];
    var data = {
      mapId: $gameMap.mapId(),
      mapName: info ? String(info.name || '') : '',  // nome do mapa no editor
      x: p.x, y: p.y, d: p.direction(),
      cn: p.characterName(), ci: p.characterIndex(),
      ms: p.realMoveSpeed()
    };
    var key = [data.mapId, data.x, data.y, data.d, data.cn, data.ci, data.ms].join('|');
    if (key === MP.lastKey) return;
    MP.lastKey = key;
    MP.socket.emit('state', data);
  };

  function Game_RemotePlayer() { this.initialize.apply(this, arguments); }
  Game_RemotePlayer.prototype = Object.create(Game_Character.prototype);
  Game_RemotePlayer.prototype.constructor = Game_RemotePlayer;

  Game_RemotePlayer.prototype.initialize = function (id) {
    Game_Character.prototype.initialize.call(this);
    this._remoteId = id;
    this._mpName = '';
    this._mpBattle = false;
    this._tx = 0; this._ty = 0; this._td = 2;
    this.setThrough(true);
    this.setPriorityType(1);
  };

  Game_RemotePlayer.prototype.update = function () {
    if (!this.isMoving()) {
      var dx = this._tx - this._x;
      var dy = this._ty - this._y;
      if (dx !== 0 || dy !== 0) {
        if (Math.abs(dx) + Math.abs(dy) <= 4) {
          if (dx !== 0) this.moveStraight(dx > 0 ? 6 : 4);
          else this.moveStraight(dy > 0 ? 2 : 8);
        } else {
          this.locate(this._tx, this._ty);
        }
      } else if (this.direction() !== this._td) {
        this.setDirection(this._td);
      }
    }
    Game_Character.prototype.update.call(this);
  };

  //---------------------------------------------------------------------------
  // Hooks do jogo
  //---------------------------------------------------------------------------
  var _Game_Map_setup = Game_Map.prototype.setup;
  Game_Map.prototype.setup = function (mapId) {
    _Game_Map_setup.call(this, mapId);
    MP.remotes = {};
    MP.lastKey = '';
    MP.isAuth = false;   // o servidor responde se este jogo é o regente
  };

  // controle na tela ligado: o toque no mapa (andar até o ponto / tocar em evento) fica desativado
  var _Scene_Map_processMapTouch = Scene_Map.prototype.processMapTouch;
  Scene_Map.prototype.processMapTouch = function () {
    if (MP.dpadOn) return;
    _Scene_Map_processMapTouch.call(this);
  };

  var _Scene_Map_start = Scene_Map.prototype.start;
  Scene_Map.prototype.start = function () {
    _Scene_Map_start.call(this);
    // ao chegar num mapa (ou voltar de batalha/menu) grava logo em seguida
    if (MP.connected) MP.nextSaveAt = Date.now() + 2000;
  };

  var _Scene_Map_update = Scene_Map.prototype.update;
  Scene_Map.prototype.update = function () {
    _Scene_Map_update.call(this);
    if (MP.chatPending && !this.isBusy()) {
      MP.chatPending = false;
      MP.chatOpenInput();
      if (MP.chatInput && OSK !== 'never') MP.kbOpen(MP.chatInput);
    }
    MP.sendState();
    MP.sendNpcs();
    var f = MP.fightMonster;
    if (f && !f.began && Date.now() - f.at > 1500) {   // a batalha não chegou a começar
      MP.fightMonster = null;
      if (MP.connected) MP.socket.emit('monster:end', { eventId: f.id, result: 1 });
    }
    for (var id in MP.remotes) MP.remotes[id].update();
    if (MP.connected && Date.now() >= MP.nextSaveAt && MP.canSave()) {
      MP.saveNow();
      MP.nextSaveAt = Date.now() + AUTOSAVE_MS;
    }
  };

  // Entrando em batalha o mapa para de rodar: passa o comando dos NPCs a outro jogador
  var _Scene_Battle_create = Scene_Battle.prototype.create;
  Scene_Battle.prototype.create = function () {
    if (MP.connected) {
      if (MP.isAuth) MP.socket.emit('npc:yield');
      if (MP.fightMonster) MP.fightMonster.began = true;
      MP.socket.emit('battle', { on: true });          // os outros veem o ícone de espadas
    }
    MP.guests = [];                                    // batalha nova: ainda sem ajudantes
    MP.coopEndedSent = false;
    MP.coopWait = null;
    _Scene_Battle_create.call(this);
  };

  var _Scene_Battle_terminate = Scene_Battle.prototype.terminate;
  Scene_Battle.prototype.terminate = function () {
    _Scene_Battle_terminate.call(this);
    if (MP.connected) MP.socket.emit('battle', { on: false });
    coopTry('terminate', function () {
      if (MP.guests.length && !MP.coopEndedSent) MP.coopHostSend('end', { result: 1, aborted: true });
      MP.guests = [];
      if (MP.coopWait) { clearTimeout(MP.coopWait.timer); MP.coopWait = null; }
      MP.coopHideBanner();
      MP.coopHostPromptClose();
    });
  };

  // A tela de título é substituída pela tela de login
  var _SceneManager_goto = SceneManager.goto;
  SceneManager.goto = function (sceneClass) {
    if (sceneClass === Scene_Title) sceneClass = Scene_Login;
    _SceneManager_goto.call(this, sceneClass);
  };

  // Menu: "Salvar" vira "Trocar personagem" (o servidor salva sozinho)
  Window_MenuCommand.prototype.addSaveCommand = function () {
    this.addCommand('Trocar personagem', 'mpchars', true);
  };
  var _Scene_Menu_createCommandWindow = Scene_Menu.prototype.createCommandWindow;
  Scene_Menu.prototype.createCommandWindow = function () {
    _Scene_Menu_createCommandWindow.call(this);
    this._commandWindow.setHandler('mpchars', this.commandMPChars.bind(this));
    this._commandWindow.setHandler('mpchat', this.commandMPChat.bind(this));
  };
  var _Window_MenuCommand_addOriginalCommands = Window_MenuCommand.prototype.addOriginalCommands;
  Window_MenuCommand.prototype.addOriginalCommands = function () {
    _Window_MenuCommand_addOriginalCommands.call(this);
    this.addCommand('Chat', 'mpchat', true);
  };
  Scene_Menu.prototype.commandMPChat = function () {
    MP.chatPending = true;               // abre ao voltar para o mapa
    SceneManager.pop();
  };
  Scene_Menu.prototype.commandMPChars = function () {
    MP.leaveWorld();
    this.fadeOutAll();
    SceneManager.goto(Scene_CharSelect);
  };
  // evento "Abrir tela de salvar" não faz nada no jogo online
  Game_Interpreter.prototype.command352 = function () { return true; };

  //---------------------------------------------------------------------------
  // Sprites dos jogadores remotos
  //---------------------------------------------------------------------------
  var _createCharacters = Spriteset_Map.prototype.createCharacters;
  Spriteset_Map.prototype.createCharacters = function () {
    _createCharacters.call(this);
    this._mpSprites = {};
  };

  var _Spriteset_Map_update = Spriteset_Map.prototype.update;
  Spriteset_Map.prototype.update = function () {
    _Spriteset_Map_update.call(this);
    this.updateRemoteSprites();
  };

  Spriteset_Map.prototype.updateRemoteSprites = function () {
    if (!this._mpSprites) return;
    var id;
    for (id in MP.remotes) {
      if (!this._mpSprites[id]) {
        var sp = new Sprite_Character(MP.remotes[id]);
        this._mpSprites[id] = sp;
        this._tilemap.addChild(sp);
      }
    }
    for (id in this._mpSprites) {
      if (MP.remotes[id] !== this._mpSprites[id]._character) {
        this._tilemap.removeChild(this._mpSprites[id]);
        delete this._mpSprites[id];
      }
    }
  };

  //---------------------------------------------------------------------------
  // Nome sobre a cabeça
  //---------------------------------------------------------------------------
  var _Sprite_Character_update = Sprite_Character.prototype.update;
  Sprite_Character.prototype.update = function () {
    _Sprite_Character_update.call(this);
    this.updateMPName();
  };

  Sprite_Character.prototype.updateMPName = function () {
    var c = this._character;
    var name = '';
    if (c === $gamePlayer) name = (SHOW_OWN && MP.connected) ? MP.name : '';
    else if (c && c._mpName) name = c._mpName;

    if (!name) {
      if (this._nameSprite) {
        this.removeChild(this._nameSprite);
        this._nameSprite = null;
      }
      this.updateMPIcon(-this.patternHeight() - 2, false);
      return;
    }
    if (!this._nameSprite) {
      this._nameSprite = new Sprite();
      this._nameSprite.anchor.x = 0.5;
      this._nameSprite.anchor.y = 1;
      this.addChild(this._nameSprite);
      this._nameText = '';
    }
    if (this._nameText !== name) {
      var bmp = new Bitmap(200, 28);
      bmp.fontFace = 'GameFont';
      bmp.fontSize = 16;
      bmp.outlineWidth = 4;
      bmp.outlineColor = 'rgba(0, 0, 0, 0.85)';
      bmp.textColor = '#ffffff';
      bmp.drawText(name, 0, 0, 200, 28, 'center');
      this._nameSprite.bitmap = bmp;
      this._nameText = name;
    }
    this._nameSprite.y = -this.patternHeight() - 2;
    this.updateMPIcon(-this.patternHeight() - 2, true);
  };

  // espadas cruzadas desenhadas por código (não precisa de arquivo de imagem)
  var _battleIcon = null;
  function battleIconBitmap() {
    if (_battleIcon) return _battleIcon;
    var b = new Bitmap(32, 32);
    var c = b._context;
    function line(x1, y1, x2, y2, color, w) {
      c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
    }
    line(6, 6, 22, 22, '#000000', 8); line(26, 6, 10, 22, '#000000', 8);       // contorno
    line(21, 21, 28, 28, '#000000', 9); line(11, 21, 4, 28, '#000000', 9);
    line(6, 6, 21, 21, '#e8f1ff', 4); line(26, 6, 11, 21, '#e8f1ff', 4);       // lâminas
    line(17, 25, 25, 17, '#ffcc33', 4); line(7, 17, 15, 25, '#ffcc33', 4);     // guardas
    line(21, 21, 28, 28, '#8a5a2b', 5); line(11, 21, 4, 28, '#8a5a2b', 5);     // cabos
    if (b._setDirty) b._setDirty();
    _battleIcon = b;
    return b;
  }

  // ícone pulsando sobre quem está em batalha (jogador remoto ou monstro ocupado)
  Sprite_Character.prototype.updateMPIcon = function (baseY, hasName) {
    var c = this._character;
    var show = !!(c && (c._mpBattle || c._mpMState === 'fight'));
    if (!show) {
      if (this._iconSprite) {
        this.removeChild(this._iconSprite);
        this._iconSprite = null;
      }
      return;
    }
    if (!this._iconSprite) {
      this._iconSprite = new Sprite(battleIconBitmap());
      this._iconSprite.anchor.x = 0.5;
      this._iconSprite.anchor.y = 1;
      this.addChild(this._iconSprite);
    }
    var pulse = 1 + 0.12 * Math.sin(Graphics.frameCount / 6);
    this._iconSprite.scale.x = this._iconSprite.scale.y = pulse;
    this._iconSprite.y = baseY - (hasName ? 24 : 0);
  };

  //---------------------------------------------------------------------------
  // Ajudantes de interface (HTML por cima do jogo)
  //---------------------------------------------------------------------------
  var BOX_CSS =
    'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);' +
    'padding:20px;background:rgba(10,20,40,0.90);border:2px solid #c9a24b;' +
    'border-radius:8px;color:#fff;font-family:GameFont,sans-serif;z-index:100;' +
    'text-align:center;box-sizing:content-box;max-width:92vw;';

  // O RPG Maker escuta todos os toques/cliques da tela e cancela o comportamento normal deles
  // (foco do campo, teclado virtual, clique). Como as caixas do plugin são HTML por cima do jogo,
  // cada elemento impede que esses eventos subam até o RPG Maker (sem cancelar o evento em si).
  var SHIELD_EVENTS = ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'mousedown', 'mouseup', 'mousemove'];
  function stopEv(e) {
    e.stopPropagation();
  }

  function el(tag, css, text) {
    var e = document.createElement(tag);
    e._mpUi = true;
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    for (var i = 0; i < SHIELD_EVENTS.length; i++) e.addEventListener(SHIELD_EVENTS[i], stopEv);
    return e;
  }

  function btn(text, onclick, primary, disabled) {
    var b = el('button',
      'padding:9px 16px;margin:4px 5px 0;font-size:15px;border-radius:4px;cursor:pointer;' +
      'color:#fff;border:1px solid #c9a24b;background:' + (primary ? '#2d6a3a' : '#2a3f6a') + ';',
      text);
    b.disabled = !!disabled;
    if (disabled) b.style.opacity = '0.5';
    b.addEventListener('click', onclick);
    return b;
  }

  // impede o RPG Maker de "roubar" as teclas digitadas (Backspace, setas...)
  function protectKeys(input) {
    // garante o foco (e o teclado virtual) ao tocar, mesmo que o navegador do aparelho não o dê sozinho
    input.addEventListener('touchend', function () {
      if (document.activeElement !== input) { try { input.focus(); } catch (e) { /* ignora */ } }
    });
    ['keydown', 'keyup', 'keypress'].forEach(function (ev) {
      input.addEventListener(ev, function (e) {
        if (e.keyCode >= 112 && e.keyCode <= 123) return; // deixa F1-F12 passarem
        e.stopPropagation();
      });
    });
  }

  function classLabel(actorId) {
    var a = $dataActors[actorId];
    if (!a) return '?';
    var c = $dataClasses[a.classId];
    return (c && c.name) ? c.name : a.name;
  }

  // desenha o personagem (de frente, parado) num <canvas>
  function drawSprite(canvas, characterName, characterIndex, scale) {
    if (!characterName) return;
    var bmp = ImageManager.loadCharacter(characterName);
    bmp.addLoadListener(function () {
      var big = ImageManager.isBigCharacter(characterName);
      var pw = bmp.width / (big ? 3 : 12);
      var ph = bmp.height / (big ? 4 : 8);
      var n = big ? 0 : characterIndex;
      var sx = big ? pw : ((n % 4) * 3 + 1) * pw;
      var sy = big ? 0 : Math.floor(n / 4) * 4 * ph;
      canvas.width = pw * scale;
      canvas.height = ph * scale;
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      var src = bmp._canvas || bmp._image;
      if (src) ctx.drawImage(src, sx, sy, pw, ph, 0, 0, canvas.width, canvas.height);
    });
  }

  function makeBackground(scene) {
    scene._back = new Sprite(ImageManager.loadTitle1($dataSystem.title1Name));
    scene._back.anchor.x = 0.5;
    scene._back.anchor.y = 0.5;
    scene._back.x = Graphics.width / 2;
    scene._back.y = Graphics.height / 2;
    scene.addChild(scene._back);
  }

  //---------------------------------------------------------------------------
  // Scene_Login: tela de Login / Registro
  //---------------------------------------------------------------------------
  function Scene_Login() { this.initialize.apply(this, arguments); }
  Scene_Login.prototype = Object.create(Scene_Base.prototype);
  Scene_Login.prototype.constructor = Scene_Login;
  window.Scene_Login = Scene_Login;

  Scene_Login.prototype.initialize = function () {
    Scene_Base.prototype.initialize.call(this);
    this._form = null;
    this._busy = false;
    this._lastConnected = null;
    this._retry = 0;
  };

  Scene_Login.prototype.create = function () {
    Scene_Base.prototype.create.call(this);
    if (MP.connected) MP.leaveWorld();   // veio de dentro do jogo (ex: Game Over)
    if (MP.loggedIn) MP.logout();
    makeBackground(this);
  };

  Scene_Login.prototype.start = function () {
    Scene_Base.prototype.start.call(this);
    SceneManager.clearStack();
    AudioManager.playBgm($dataSystem.titleBgm);
    AudioManager.stopBgs();
    AudioManager.stopMe();
    this.createForm();
    this.startFadeIn(this.fadeSpeed(), false);
  };

  Scene_Login.prototype.terminate = function () {
    Scene_Base.prototype.terminate.call(this);
    this.removeForm();
  };

  Scene_Login.prototype.createForm = function () {
    var self = this;
    var box = el('div', BOX_CSS + 'width:300px;');
    box.appendChild(el('div', 'font-size:22px;margin-bottom:12px;color:#ffd86b;',
      $dataSystem.gameTitle || 'Login'));

    function mkInput(type, placeholder, max) {
      var i = el('input',
        'display:block;width:100%;box-sizing:border-box;padding:8px;margin:6px 0;' +
        'font-size:16px;border-radius:4px;border:1px solid #888;background:#fff;color:#000;');
      i.type = type;
      i.placeholder = placeholder;
      i.maxLength = max;
      i.autocomplete = 'off';
      protectKeys(i);
      return i;
    }

    this._user = mkInput('text', 'Usuário', 16);
    this._pass = mkInput('password', 'Senha', 64);
    this._msg = el('div', 'min-height:36px;margin-top:8px;font-size:14px;');
    this._btnLogin = btn('Entrar', function () { self.submit('login'); }, false);
    this._btnReg = btn('Criar conta', function () { self.submit('register'); }, false);

    this._user.addEventListener('keydown', function (e) {
      if (e.keyCode === 13) self._pass.focus();
    });
    this._pass.addEventListener('keydown', function (e) {
      if (e.keyCode === 13) self.submit('login');
    });

    [this._user, this._pass].forEach(function (input) {
      var line = el('div', 'display:flex;align-items:center;');
      line.appendChild(input);
      line.appendChild(kbButton(input));
      box.appendChild(line);
    });
    box.appendChild(this._msg);
    box.appendChild(this._btnLogin);
    box.appendChild(this._btnReg);
    if (SERVER_URL !== window.location.origin) {   // jogo de pacote/celular: dá para trocar o servidor
      var link = el('div', 'margin-top:12px;font-size:12px;color:#9fd0ff;cursor:pointer;text-decoration:underline;word-break:break-all;',
        'Servidor: ' + SERVER_URL.replace(/^https?:\/\//, '') + '  (alterar)');
      link._mpTap = true;
      link.setAttribute('data-mpnav', '1');
      link.addEventListener('click', function () { self.askServerUrl(); });
      box.appendChild(link);
    }
    document.body.appendChild(box);
    this._form = box;

    this._notice = MP.notice || '';
    MP.notice = '';
    if (this._notice) this.setMsg(this._notice, '#ff8a8a');
    this.refreshState();
    if (!('ontouchstart' in window)) this._user.focus();   // no celular o foco vem do toque
  };

  // tela simples para colar um novo endereço de servidor (fica guardado neste aparelho)
  Scene_Login.prototype.askServerUrl = function () {
    var self = this;
    if (this._askBox) return;
    var box = el('div', BOX_CSS + 'width:320px;z-index:120;');
    box.appendChild(el('div', 'font-size:16px;margin-bottom:8px;color:#ffd86b;', 'Endereço do servidor'));
    var input = el('input',
      'display:block;width:100%;box-sizing:border-box;padding:8px;margin:6px 0;font-size:14px;' +
      'border-radius:4px;border:1px solid #888;background:#fff;color:#000;');
    input.type = 'text';
    input.value = SERVER_URL;
    input.placeholder = 'https://...';
    protectKeys(input);
    var msg = el('div', 'min-height:18px;font-size:13px;color:#ff8a8a;');
    function close() { if (box.parentNode) box.parentNode.removeChild(box); self._askBox = null; }
    box.appendChild(input);
    box.appendChild(kbButton(input));
    box.appendChild(msg);
    box.appendChild(btn('Salvar e reiniciar', function () {
      var v = input.value.trim().replace(/\/$/, '');
      if (!/^https?:\/\/\S+$/i.test(v)) { msg.textContent = 'Digite um endereço que comece com http:// ou https://'; return; }
      try { window.localStorage.setItem('mp_server_url', v); } catch (e) { msg.textContent = 'Não consegui guardar neste aparelho.'; return; }
      window.location.reload();
    }, true));
    box.appendChild(btn('Voltar ao padrão', function () {
      try { window.localStorage.removeItem('mp_server_url'); } catch (e) { /* ignora */ }
      window.location.reload();
    }, false));
    box.appendChild(btn('Cancelar', close, false));
    document.body.appendChild(box);
    this._askBox = box;
    input.focus();
  };

  Scene_Login.prototype.removeForm = function () {
    MP.kbClose();
    if (this._askBox && this._askBox.parentNode) this._askBox.parentNode.removeChild(this._askBox);
    this._askBox = null;
    if (this._form && this._form.parentNode) this._form.parentNode.removeChild(this._form);
    this._form = null;
  };

  Scene_Login.prototype.setMsg = function (text, color) {
    if (!this._msg) return;
    this._msg.textContent = text;
    this._msg.style.color = color || '#ff8a8a';
  };

  Scene_Login.prototype.refreshState = function () {
    var connected = !!(MP.socket && MP.socket.connected);
    this._btnLogin.disabled = this._btnReg.disabled = this._busy || !connected;
    if (this._notice || this._busy) return;
    if (connected) this.setMsg('Conectado! Entre ou crie sua conta.', '#9be29b');
    else this.setMsg('Conectando ao servidor...', '#ffe9a0');
  };

  Scene_Login.prototype.update = function () {
    Scene_Base.prototype.update.call(this);
    if (!this._form) return;
    var self = this;
    if (this._askBox) MP.navBox(this._askBox, function () {
      self._askBox.parentNode.removeChild(self._askBox);
      self._askBox = null;
    });
    else MP.navBox(this._form);
    var connected = !!(MP.socket && MP.socket.connected);
    if (connected !== this._lastConnected) {
      this._lastConnected = connected;
      this.refreshState();
    }
    if (!connected && !MP.started) {
      if (--this._retry <= 0) {
        this._retry = 180; // tenta de novo a cada ~3 segundos
        MP.connect();
      }
    }
  };

  Scene_Login.prototype.setBusy = function (busy) {
    this._busy = busy;
    this.refreshState();
  };

  Scene_Login.prototype.submit = function (mode) {
    var self = this;
    if (this._busy) return;
    var username = this._user.value.trim();
    var password = this._pass.value;
    this._notice = '';
    if (!username || !password) {
      this.setMsg('Preencha usuário e senha.');
      return;
    }
    if (!MP.socket || !MP.socket.connected) {
      this.setMsg('Sem conexão com o servidor.');
      return;
    }
    this.setBusy(true);
    this.setMsg('Aguarde...', '#ffe9a0');

    MP.socket.timeout(8000).emit(mode, { username: username, password: password, proto: PROTOCOL, build: BUILD }, function (err, res) {
      if (!self._form) return; // cena já foi fechada
      if (err || !res) {
        self.setBusy(false);
        self.setMsg('O servidor não respondeu. Tente de novo.');
        return;
      }
      if (!res.ok) {
        self.setBusy(false);
        self.setMsg(res.error || 'Erro desconhecido.');
        return;
      }
      if (mode === 'register') {
        // conta criada: já entra automaticamente
        self.setBusy(false);
        self.submit('login');
        return;
      }
      MP.loggedIn = true;
      MP.account = res.username;
      // pacote de celular mais antigo que o jogo do servidor? (navegador: BUILD vazio, nunca avisa)
      MP.outdated = !!(BUILD && res.build && BUILD !== res.build);
      self.removeForm();
      self.fadeOutAll();
      SceneManager.goto(Scene_CharSelect);
    });
  };

  //---------------------------------------------------------------------------
  // Scene_CharSelect: seleção e criação de personagem (estilo Ragnarok)
  //---------------------------------------------------------------------------
  function Scene_CharSelect() { this.initialize.apply(this, arguments); }
  Scene_CharSelect.prototype = Object.create(Scene_Base.prototype);
  Scene_CharSelect.prototype.constructor = Scene_CharSelect;
  window.Scene_CharSelect = Scene_CharSelect;

  Scene_CharSelect.prototype.initialize = function () {
    Scene_Base.prototype.initialize.call(this);
    this._form = null;
    this._busy = false;
    this._chars = [];
    this._sel = 0;
    this._mode = 'loading';   // loading | list | create
    this._confirmDel = false;
    this._opts = [];
    this._optIdx = 0;
  };

  Scene_CharSelect.prototype.create = function () {
    Scene_Base.prototype.create.call(this);
    makeBackground(this);
  };

  Scene_CharSelect.prototype.start = function () {
    Scene_Base.prototype.start.call(this);
    SceneManager.clearStack();
    AudioManager.playBgm($dataSystem.titleBgm);
    this.buildBox();
    this.loadChars();
    this.startFadeIn(this.fadeSpeed(), false);
  };

  // navegação por teclado/controle (setas, OK, cancelar): vale também para os controles virtuais do celular
  Scene_CharSelect.prototype.update = function () {
    Scene_Base.prototype.update.call(this);
    this.updateKeys();
  };

  Scene_CharSelect.prototype.updateKeys = function () {
    if (this._busy || !this._body) return;
    if (this._mode === 'list') {
      var n = this._sel;
      if (Input.isRepeated('left')) n = Math.max(0, n - 1);
      else if (Input.isRepeated('right')) n = Math.min(MAX_SLOTS - 1, n + 1);
      if (n !== this._sel) { this._sel = n; this._confirmDel = false; this.setMsg(''); this.renderAll(); return; }
      if (Input.isTriggered('ok')) {
        var ch = (this._chars || [])[this._sel];
        if (ch) this.enter(ch); else this.startCreate();
      }
    } else if (this._mode === 'create') {
      MP.navBox(this._form, this._cancelCreate);
    }
  };

  Scene_CharSelect.prototype.terminate = function () {
    Scene_Base.prototype.terminate.call(this);
    this.removeForm();
  };

  Scene_CharSelect.prototype.removeForm = function () {
    MP.kbClose();
    if (this._form && this._form.parentNode) this._form.parentNode.removeChild(this._form);
    this._form = null;
  };

  Scene_CharSelect.prototype.buildBox = function () {
    var box = el('div', BOX_CSS + 'width:620px;');
    box.appendChild(el('div', 'font-size:22px;color:#ffd86b;', 'Seleção de personagem'));
    box.appendChild(el('div', 'font-size:13px;color:#9aa;margin-bottom:8px;', 'Conta: ' + MP.account));
    if (MP.outdated) {
      box.appendChild(el('div',
        'margin:6px 0 8px;padding:6px 10px;border-radius:6px;background:rgba(120,70,0,0.55);' +
        'border:1px solid #ffb300;color:#ffe9a0;font-size:13px;',
        '⚠ Há uma versão nova do jogo. Este pacote está desatualizado: peça o pacote atualizado ' +
        'ao administrador (o jogo pode dar erros).'));
    }
    this._body = el('div', '');
    this._msg = el('div', 'min-height:22px;margin-top:10px;font-size:14px;');
    box.appendChild(this._body);
    box.appendChild(this._msg);
    document.body.appendChild(box);
    this._form = box;
  };

  Scene_CharSelect.prototype.setMsg = function (text, color) {
    if (!this._msg) return;
    this._msg.textContent = text || '';
    this._msg.style.color = color || '#ff8a8a';
  };

  Scene_CharSelect.prototype.rpc = function (event, data, done) {
    var self = this;
    MP.socket.timeout(8000).emit(event, data, function (err, res) {
      if (!self._form) return;
      if (err || !res) { done({ ok: false, error: 'O servidor não respondeu. Tente de novo.' }); return; }
      done(res);
    });
  };

  Scene_CharSelect.prototype.loadChars = function (flash, selectName) {
    var self = this;
    this._mode = 'loading';
    this.setMsg('Carregando personagens...', '#ffe9a0');
    this.renderAll();
    this.rpc('chars:list', {}, function (res) {
      self._mode = 'list';
      if (!res.ok) {
        self._chars = [];
        self.setMsg(res.error);
      } else {
        self._chars = res.chars;
        if (selectName) {
          for (var i = 0; i < self._chars.length; i++) {
            if (self._chars[i].name.toLowerCase() === selectName.toLowerCase()) self._sel = i;
          }
        }
        if (self._sel >= MAX_SLOTS) self._sel = 0;
        if (flash) self.setMsg(flash, '#9be29b'); else self.setMsg('');
      }
      self.renderAll();
    });
  };

  Scene_CharSelect.prototype.renderAll = function () {
    this._body.innerHTML = '';
    if (this._mode === 'create') this.renderCreate();
    else if (this._mode === 'list') this.renderList();
  };

  // ---------- lista de slots ----------
  Scene_CharSelect.prototype.makeCard = function (i) {
    var self = this;
    var ch = this._chars[i] || null;
    var sel = (i === this._sel);
    var card = el('div',
      'width:172px;padding:10px;text-align:center;cursor:pointer;border-radius:8px;box-sizing:border-box;' +
      'border:2px ' + (ch ? 'solid' : 'dashed') + ' ' + (sel ? '#ffd86b' : '#47608f') + ';' +
      'background:' + (sel ? 'rgba(60,90,150,0.45)' : 'rgba(20,30,60,0.6)') + ';');
    if (ch) {
      var cv = el('canvas', 'display:block;margin:0 auto 6px;image-rendering:pixelated;');
      cv.width = 96; cv.height = 96;
      card.appendChild(cv);
      var a = $dataActors[ch.actorId];
      if (a) drawSprite(cv, a.characterName, a.characterIndex, 2);
      card.appendChild(el('div', 'font-size:17px;color:#fff;word-break:break-all;', ch.name));
      card.appendChild(el('div', 'font-size:13px;color:#9fd0ff;',
        classLabel(ch.actorId) + '  •  Nv ' + ch.level));
      card.appendChild(el('div', 'font-size:12px;color:#9aa;margin-top:2px;', ch.mapName || '—'));
    } else {
      card.appendChild(el('div',
        'height:96px;display:flex;align-items:center;justify-content:center;font-size:15px;color:#8ca;',
        '+ Criar personagem'));
      card.appendChild(el('div', 'font-size:13px;color:#789;margin-top:6px;', 'Slot ' + (i + 1) + ' (vazio)'));
      card.appendChild(el('div', 'font-size:12px;margin-top:2px;', '\u00a0'));
    }
    card._mpTap = true;
    card.setAttribute('data-mpnav', '1');
    card.addEventListener('click', function () {
      self._sel = i;
      self._confirmDel = false;
      self.setMsg('');
      self.renderAll();
    });
    card.addEventListener('dblclick', function () {
      if (ch) self.enter(ch); else self.startCreate();
    });
    return card;
  };

  Scene_CharSelect.prototype.renderList = function () {
    var self = this;
    var row = el('div', 'display:flex;justify-content:center;gap:12px;margin:10px 0;flex-wrap:wrap;');
    for (var i = 0; i < MAX_SLOTS; i++) row.appendChild(this.makeCard(i));
    this._body.appendChild(row);

    var ch = this._chars[this._sel] || null;
    var foot = el('div', 'margin-top:10px;');
    if (ch) {
      foot.appendChild(btn('Entrar no jogo', function () { self.enter(ch); }, true, this._busy));
      foot.appendChild(btn(this._confirmDel ? 'Confirmar exclusão' : 'Excluir',
        function () { self.del(ch); }, false, this._busy));
    } else {
      foot.appendChild(btn('Criar personagem', function () { self.startCreate(); }, true, this._busy));
    }
    foot.appendChild(btn('Sair da conta', function () { self.logout(); }, false, this._busy));
    this._body.appendChild(foot);
    this._body.appendChild(el('div', 'margin-top:8px;font-size:12px;color:#789;',
      'Controle/teclado: ◀ ▶ escolhem o slot e OK entra (ou cria). Toque/clique também funciona.'));
  };

  Scene_CharSelect.prototype.enter = function (ch) {
    var self = this;
    if (this._busy) return;
    this._busy = true;
    this.setMsg('Entrando no jogo...', '#ffe9a0');
    this.renderAll();
    this.rpc('enter', { charId: ch.id }, function (res) {
      self._busy = false;
      if (!res.ok) {
        self.setMsg(res.error);
        self.renderAll();
        return;
      }
      self.removeForm();
      MP.enterWorld(res.char);
      (res.history || []).forEach(function (m) {
        MP.chatAdd(m.from, m.text, m.from === MP.name ? 'me' : 'other', true);
      });
      MP.chatAdd('', 'Toque em 💬 (ou aperte T) para conversar.', 'sys');
      if (MP.outdated) MP.chatAdd('', '⚠ Jogo desatualizado: peça o pacote novo ao administrador.', 'sys');
      self.fadeOutAll();
      SceneManager.goto(Scene_Map);
    });
  };

  Scene_CharSelect.prototype.del = function (ch) {
    var self = this;
    if (this._busy) return;
    if (!this._confirmDel) {
      this._confirmDel = true;
      this.setMsg('Clique em "Confirmar exclusão" para apagar ' + ch.name + ' PARA SEMPRE.', '#ffb300');
      this.renderAll();
      return;
    }
    this._confirmDel = false;
    this._busy = true;
    this.rpc('chars:delete', { id: ch.id }, function (res) {
      self._busy = false;
      if (!res.ok) { self.setMsg(res.error); self.renderAll(); return; }
      self.loadChars('Personagem excluído.');
    });
  };

  Scene_CharSelect.prototype.logout = function () {
    MP.logout();
    this.removeForm();
    this.fadeOutAll();
    SceneManager.goto(Scene_Login);
  };

  // ---------- criação ----------
  Scene_CharSelect.prototype.startCreate = function () {
    this._opts = [];
    for (var i = 1; i < $dataActors.length; i++) {
      var a = $dataActors[i];
      if (a && a.name) this._opts.push({ id: a.id, cn: a.characterName, ci: a.characterIndex });
    }
    this._optIdx = 0;
    this._mode = 'create';
    this.setMsg('');
    this.renderAll();
  };

  Scene_CharSelect.prototype.renderCreate = function () {
    var self = this;
    var body = this._body;
    body.appendChild(el('div', 'font-size:18px;margin:8px 0;color:#fff;', 'Criar personagem'));

    if (!this._opts.length) {
      body.appendChild(el('div', 'color:#ff8a8a;margin:10px;',
        'Nenhuma classe disponível. Cadastre atores no Banco de Dados do RPG Maker.'));
      body.appendChild(btn('Voltar', function () { self._mode = 'list'; self.renderAll(); }, false));
      return;
    }

    var input = el('input',
      'display:block;width:260px;margin:10px auto;box-sizing:border-box;padding:8px;font-size:16px;' +
      'border-radius:4px;border:1px solid #888;background:#fff;color:#000;text-align:center;');
    input.type = 'text';
    input.placeholder = 'Nome do personagem';
    input.maxLength = 16;
    input.autocomplete = 'off';
    protectKeys(input);
    body.appendChild(input);
    var kbName = kbButton(input);
    body.appendChild(kbName);

    var canvas = el('canvas', 'display:block;margin:0 10px;image-rendering:pixelated;');
    canvas.width = 96; canvas.height = 96;
    var label = el('div', 'font-size:17px;color:#9fd0ff;margin:4px 0 8px;');
    function refreshPreview() {
      var o = self._opts[self._optIdx];
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      drawSprite(canvas, o.cn, o.ci, 2);
      label.textContent = classLabel(o.id) + '  (' + (self._optIdx + 1) + '/' + self._opts.length + ')';
    }
    function move(d) {
      self._optIdx = (self._optIdx + d + self._opts.length) % self._opts.length;
      refreshPreview();
    }
    var sel = el('div', 'display:flex;justify-content:center;align-items:center;');
    sel.appendChild(btn('◀', function () { move(-1); }, false));
    sel.appendChild(canvas);
    sel.appendChild(btn('▶', function () { move(1); }, false));
    body.appendChild(sel);
    body.appendChild(label);
    refreshPreview();

    function create() {
      if (self._busy) return;
      var name = input.value.replace(/\s+/g, ' ').trim();
      if (name.length < 3) { self.setMsg('O nome precisa ter pelo menos 3 caracteres.'); return; }
      self._busy = true;
      self.setMsg('Criando personagem...', '#ffe9a0');
      self.rpc('chars:create', { name: name, actorId: self._opts[self._optIdx].id }, function (res) {
        self._busy = false;
        if (!res.ok) { self.setMsg(res.error); return; }
        self._mode = 'list';
        self.loadChars('Personagem "' + name + '" criado!', name);
      });
    }
    function cancel() { self._mode = 'list'; self.setMsg(''); self.renderAll(); }
    self._moveClass = move;
    self._doCreate = create;
    self._cancelCreate = cancel;
    input.addEventListener('keydown', function (e) {
      if (e.keyCode === 13) create();
      else if (e.keyCode === 38) move(-1);      // ↑ ↓ trocam a classe sem sair do campo do nome
      else if (e.keyCode === 40) move(1);
      else if (e.keyCode === 27) cancel();
    });

    var foot = el('div', 'margin-top:6px;');
    foot.appendChild(btn('Criar', create, true));
    foot.appendChild(btn('Cancelar', function () {
      self._mode = 'list'; self.setMsg(''); self.renderAll();
    }, false));
    body.appendChild(foot);
    if (!('ontouchstart' in window)) input.focus();
  };

})();