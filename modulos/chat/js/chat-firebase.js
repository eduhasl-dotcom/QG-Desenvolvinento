// MÓDULO DE CHAT ISOLADO — NÃO ALTERAR EM PROMPTS DE OUTRAS ÁREAS DO HUB SEM AUTORIZAÇÃO EXPRESSA

/**
 * Repositório em Tempo Real do Módulo de Chat (./modulos/chat/chat.html).
 *
 * - Conecta via window.QGFirestoreBridge (../../core/js/firebase-config.js · SDK v13.4.0).
 * - Utiliza exclusivamente coleções isoladas do chat:
 *   chat_salas, chat_mensagens, chat_historico, chat_midias_meta, chat_figurinhas.
 * - Nunca grava arquivos binários ou Base64 pesado no Firestore (apenas URLs e metadados).
 * - Quando offline ou sem permissão remota, funciona 100% em localStorage.
 */

(function (global) {
  'use strict';

  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

  const LOCAL_KEYS = {
    ROOMS: 'qgdopapai_v2_salas_chat',
    MESSAGES: 'qgdopapai_v2_mensagens_chat',
    HISTORY: 'qgdopapai_chat_historico_v1',
    MEDIA_META: 'qgdopapai_v2_galeria_midias',
    STICKERS: 'qgdopapai_v2_figurinhas_emojis',
    PREVIEW_CACHE: 'qgdopapai_v2_preview_cache',
  };

  const DEFAULT_CHAT_ROOMS = [
    {
      id: 'sala_familia',
      slug: 'familia',
      isFixed: true,
      isPrivate: false,
      isActive: false,
      status: 'active',
      defaultName: 'Família',
      participants: ['papai', 'miguel', 'sophia'],
      participantsLabel: 'Família no QG',
      visibleTo: ['papai', 'miguel', 'sophia', 'outro'],
      invitedUserIds: [],
      approvedVisitorIds: [],
      joinRequests: [],
      activeMembers: [],
      emptySince: null,
      expiredAt: null,
      createdById: 'papai',
      createdByName: 'Papai',
      createdAt: '2026-01-01T10:00:00.000Z',
      nameByProfile: {
        papai: 'Família',
        miguel: 'Família',
        sophia: 'Família',
      },
    },
    {
      id: 'sala_miguel',
      slug: 'miguel',
      isFixed: true,
      isPrivate: false,
      isActive: false,
      status: 'active',
      defaultName: 'Miguel',
      participants: ['papai', 'miguel'],
      participantsLabel: 'Papai e Miguel',
      visibleTo: ['papai', 'miguel'],
      invitedUserIds: [],
      approvedVisitorIds: [],
      joinRequests: [],
      activeMembers: [],
      emptySince: null,
      expiredAt: null,
      createdById: 'papai',
      createdByName: 'Papai',
      createdAt: '2026-01-01T10:00:00.000Z',
      nameByProfile: {
        papai: 'Miguel',
        miguel: 'Papai',
      },
    },
    {
      id: 'sala_sophia',
      slug: 'sophia',
      isFixed: true,
      isPrivate: false,
      isActive: false,
      status: 'active',
      defaultName: 'Sophia',
      participants: ['papai', 'sophia'],
      participantsLabel: 'Papai e Sophia',
      visibleTo: ['papai', 'sophia'],
      invitedUserIds: [],
      approvedVisitorIds: [],
      joinRequests: [],
      activeMembers: [],
      emptySince: null,
      expiredAt: null,
      createdById: 'papai',
      createdByName: 'Papai',
      createdAt: '2026-01-01T10:00:00.000Z',
      nameByProfile: {
        papai: 'Sophia',
        sophia: 'Papai',
      },
    },
  ];

  const DEFAULT_STICKERS = [
    { id: 'stk_estrela', kind: 'sticker', layer: 'neutro', label: 'Estrela Brawl', symbol: '⭐', bgColor: '#fef3c7', accentColor: '#d97706', anim: 'pulse', imageUrl: '' },
    { id: 'stk_trofeu', kind: 'sticker', layer: 'neutro', label: 'Troféu QG', symbol: '🏆', bgColor: '#dbeafe', accentColor: '#1d4ed8', anim: 'bounce', imageUrl: '' },
    { id: 'stk_foguete', kind: 'sticker', layer: 'neutro', label: 'Foguete Clã', symbol: '🚀', bgColor: '#ede9fe', accentColor: '#6d28d9', anim: 'float', imageUrl: '' },
    { id: 'emo_escudo', kind: 'emoji', layer: 'neutro', label: 'Escudo QG', symbol: '🛡️', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_trofeu', kind: 'emoji', layer: 'neutro', label: 'Vitória', symbol: '🏆', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_fogo', kind: 'emoji', layer: 'neutro', label: 'Fogo', symbol: '🔥', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'stk_raio', kind: 'sticker', layer: 'menino', label: 'Raio Turbo', symbol: '⚡', bgColor: '#fef9c3', accentColor: '#ca8a04', anim: 'wiggle', imageUrl: '' },
    { id: 'stk_controle', kind: 'sticker', layer: 'menino', label: 'Modo Gamer', symbol: '🎮', bgColor: '#dcfce7', accentColor: '#15803d', anim: 'bounce', imageUrl: '' },
    { id: 'emo_robo', kind: 'emoji', layer: 'menino', label: 'Robô', symbol: '🤖', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_leao', kind: 'emoji', layer: 'menino', label: 'Leão', symbol: '🦁', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'stk_coroa', kind: 'sticker', layer: 'menina', label: 'Coroa Real', symbol: '👑', bgColor: '#fce7f3', accentColor: '#db2777', anim: 'float', imageUrl: '' },
    { id: 'stk_coracao', kind: 'sticker', layer: 'menina', label: 'Super Amor', symbol: '💖', bgColor: '#ffe4e6', accentColor: '#e11d48', anim: 'pulse', imageUrl: '' },
    { id: 'emo_borboleta', kind: 'emoji', layer: 'menina', label: 'Borboleta', symbol: '🦋', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_flor', kind: 'emoji', layer: 'menina', label: 'Florzinha', symbol: '🌸', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
  ];

  const listeners = {
    rooms: new Set(),
    messages: new Set(),
    history: new Set(),
    mediaMeta: new Set(),
    stickers: new Set(),
    connection: new Set(),
  };

  let firestoreDb = null;
  let firestoreInitialized = false;
  let firestoreSnapshotsBound = false;
  let connectionState = {
    online: false,
    status: 'checking',
    label: 'Verificando banco...',
    detail: '',
    checkedAt: '',
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function safeRead(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (!raw) return clone(fallback);
      return JSON.parse(raw);
    } catch (err) {
      return clone(fallback);
    }
  }

  function safeWrite(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function generateId(prefix) {
    return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function slugify(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 32);
  }

  function notify(channel, payload) {
    const set = listeners[channel];
    if (!set) return;
    set.forEach(function (cb) {
      try {
        cb(clone(payload));
      } catch (err) {
        console.error('[QGChatRepository] Erro em listener:', err);
      }
    });
  }

  function getCollectionNames() {
    const cfg = global.QGFirebaseConfig;
    if (cfg && cfg.chatCollections) return cfg.chatCollections;
    return {
      rooms: 'chat_salas',
      messages: 'chat_mensagens',
      history: 'chat_historico',
      mediaMeta: 'chat_midias_meta',
      stickers: 'chat_figurinhas',
    };
  }

  function ensureLocalSeeds() {
    if (!global.localStorage.getItem(LOCAL_KEYS.ROOMS)) {
      safeWrite(LOCAL_KEYS.ROOMS, DEFAULT_CHAT_ROOMS);
    }
    if (!global.localStorage.getItem(LOCAL_KEYS.MESSAGES)) {
      safeWrite(LOCAL_KEYS.MESSAGES, []);
    }
    if (!global.localStorage.getItem(LOCAL_KEYS.HISTORY)) {
      safeWrite(LOCAL_KEYS.HISTORY, []);
    }
    if (!global.localStorage.getItem(LOCAL_KEYS.MEDIA_META)) {
      safeWrite(LOCAL_KEYS.MEDIA_META, []);
    }
    if (!global.localStorage.getItem(LOCAL_KEYS.STICKERS)) {
      safeWrite(LOCAL_KEYS.STICKERS, DEFAULT_STICKERS);
    }
  }

  function mergeFixedRooms(roomsList) {
    const list = Array.isArray(roomsList) ? roomsList : [];
    const byId = new Map(list.map(function (r) { return [r.id, r]; }));
    const fixed = DEFAULT_CHAT_ROOMS.map(function (def) {
      const existing = byId.get(def.id);
      return existing ? Object.assign({}, def, existing) : clone(def);
    });
    const extras = list.filter(function (r) {
      return !DEFAULT_CHAT_ROOMS.some(function (def) { return def.id === r.id; });
    });
    return fixed.concat(extras);
  }

  function formatChatFirestoreError(err) {
    if (!err) return 'Falha ao conectar ao Firestore.';
    const code = String(err.code || '').toLowerCase();
    const msg = String(err.message || err || '');
    const lower = msg.toLowerCase();
    if (code === 'service-access-denied' || lower.indexOf('permission denied on the service') !== -1) {
      return msg || 'Serviço Cloud Firestore (firestore.googleapis.com) sem acesso no projeto qgdopapai-com-br.';
    }
    if (code === 'database-not-found' || code.indexOf('not-found') !== -1 || lower.indexOf('does not exist') !== -1) {
      return msg || "Banco de dados Cloud Firestore '(default)' não foi criado no projeto qgdopapai-com-br.";
    }
    if (code === 'invalid-api-key' || code === 'sdk-transport-timeout') {
      return msg;
    }
    if (code.indexOf('permission-denied') !== -1 || lower.indexOf('missing or insufficient permissions') !== -1) {
      return 'Permissão negada no Firestore (publique o firestore.rules).';
    }
    if (code === 'timeout' || code.indexOf('deadline-exceeded') !== -1) {
      return msg || 'Tempo limite excedido ao consultar o Firestore.';
    }
    if (code.indexOf('unavailable') !== -1 || code.indexOf('network') !== -1 || lower.indexOf('offline') !== -1) {
      return 'Sem conexão com o servidor do Firestore.';
    }
    if (code === 'firebase-unavailable' || code === 'sdk-load-failed') {
      return msg || 'Bridge do Firebase não carregada.';
    }
    return msg || 'Erro desconhecido no Firestore.';
  }

  function withChatTimeout(promise, timeoutMs, message) {
    const ms = typeof timeoutMs === 'number' ? timeoutMs : 3500;
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        setTimeout(function () {
          const err = new Error(message || 'Tempo limite excedido ao conectar ao Firestore.');
          err.code = 'timeout';
          reject(err);
        }, ms);
      }),
    ]);
  }

  function updateConnectionState(nextOnline, status, label, detail) {
    connectionState = {
      online: Boolean(nextOnline),
      status: status || (nextOnline ? 'online' : 'offline'),
      label: label || (nextOnline ? 'Chat Online' : 'Chat Offline'),
      detail: detail || '',
      checkedAt: new Date().toISOString(),
    };
    notify('connection', connectionState);
    return clone(connectionState);
  }

  function ensureBridgeReady(timeoutMs) {
    const existing = global.QGFirestoreBridge || null;
    if (existing) return Promise.resolve(existing);
    if (global.QGFirestoreBridgeError) return Promise.resolve(null);
    if (typeof global.addEventListener !== 'function') {
      return Promise.resolve(null);
    }
    const waitMs = typeof timeoutMs === 'number' ? timeoutMs : 4500;
    return new Promise(function (resolve) {
      let settled = false;
      function finish(val) {
        if (settled) return;
        settled = true;
        global.removeEventListener('qg:firebase-ready', onReady);
        global.removeEventListener('qg:firebase-error', onErr);
        resolve(val || global.QGFirestoreBridge || null);
      }
      function onReady() {
        finish(global.QGFirestoreBridge || null);
      }
      function onErr() {
        finish(null);
      }
      global.addEventListener('qg:firebase-ready', onReady);
      global.addEventListener('qg:firebase-error', onErr);
      setTimeout(function () {
        finish(global.QGFirestoreBridge || null);
      }, waitMs);
    });
  }

  function initFirestoreIfReady() {
    if (firestoreInitialized) return firestoreDb;
    const bridge = global.QGFirestoreBridge;
    if (!bridge) {
      return null;
    }

    try {
      firestoreDb = bridge;
      firestoreInitialized = true;
      seedFirestoreDefaultsIfEmpty(firestoreDb);
      bindFirestoreSnapshots(firestoreDb);
      return firestoreDb;
    } catch (err) {
      console.warn('[QGChatRepository] Falha ao iniciar Firestore, mantendo modo local:', err);
      updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(err));
      return null;
    }
  }

  async function safeFirestoreWrite(fn, label) {
    try {
      await fn();
      updateConnectionState(true, 'online', 'Chat Online', 'Conectado ao Firestore');
    } catch (err) {
      updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(err));
      console.warn('[QGChatRepository] Aviso ao sincronizar ' + (label || 'Firestore') + ' (modo local mantido):', err);
    }
  }

  async function strictFirestoreWrite(fn, label) {
    const bridge = await ensureBridgeReady(4500);
    if (!bridge) {
      const noDb = new Error('Firestore não inicializado nesta página.');
      noDb.code = 'firebase-unavailable';
      updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(noDb));
      throw noDb;
    }
    try {
      await withChatTimeout(fn(bridge), 5000, 'Tempo limite excedido ao ' + (label || 'gravar no Firestore') + '.');
      updateConnectionState(true, 'online', 'Chat Online', 'Conectado ao Firestore');
    } catch (err) {
      const msg = formatChatFirestoreError(err);
      updateConnectionState(false, 'offline', 'Chat Offline', msg);
      const wrapped = new Error('Falha ao ' + (label || 'gravar no Firestore') + ': ' + msg);
      wrapped.savedLocally = true;
      wrapped.firestoreCode = err && err.code ? err.code : '';
      throw wrapped;
    }
  }

  async function seedFirestoreDefaultsIfEmpty(db) {
    const cols = getCollectionNames();
    try {
      const roomsSnap = await db.collection(cols.rooms).limit(1).get();
      if (roomsSnap.empty) {
        const batch = db.batch();
        DEFAULT_CHAT_ROOMS.forEach(function (room) {
          batch.set(db.collection(cols.rooms).doc(room.id), room, { merge: true });
        });
        await batch.commit();
      }
      const stickersSnap = await db.collection(cols.stickers).limit(1).get();
      if (stickersSnap.empty) {
        const batch2 = db.batch();
        DEFAULT_STICKERS.forEach(function (stk) {
          batch2.set(db.collection(cols.stickers).doc(stk.id), stk, { merge: true });
        });
        await batch2.commit();
      }
    } catch (err) {
      updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(err));
      console.warn('[QGChatRepository] Aviso ao inicializar coleções do chat:', err);
    }
  }

  function bindFirestoreSnapshots(db) {
    if (firestoreSnapshotsBound || !db) return;
    firestoreSnapshotsBound = true;
    const cols = getCollectionNames();

    db.collection(cols.rooms).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (doc) {
          list.push(Object.assign({ id: doc.id }, doc.data()));
        });
        const merged = mergeFixedRooms(list);
        safeWrite(LOCAL_KEYS.ROOMS, merged);
        notify('rooms', merged);
        updateConnectionState(true, 'online', 'Chat Online', 'Conectado ao Firestore');
      },
      function (err) {
        updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(err));
        console.warn('[QGChatRepository] Snapshot chat_salas:', err);
      }
    );

    db.collection(cols.messages)
      .orderBy('createdAt', 'asc')
      .onSnapshot(
        function (snap) {
          const list = [];
          snap.forEach(function (doc) {
            list.push(Object.assign({ id: doc.id }, doc.data()));
          });
          safeWrite(LOCAL_KEYS.MESSAGES, list);
          notify('messages', list);
          updateConnectionState(true, 'online', 'Chat Online', 'Conectado ao Firestore');
        },
        function (err) {
          updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(err));
          console.warn('[QGChatRepository] Snapshot chat_mensagens:', err);
        }
      );

    db.collection(cols.history).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (doc) {
          list.push(Object.assign({ id: doc.id }, doc.data()));
        });
        safeWrite(LOCAL_KEYS.HISTORY, list);
        notify('history', list);
      },
      function (err) {
        console.warn('[QGChatRepository] Snapshot chat_historico:', err);
      }
    );

    db.collection(cols.mediaMeta).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (doc) {
          list.push(Object.assign({ id: doc.id }, doc.data()));
        });
        safeWrite(LOCAL_KEYS.MEDIA_META, list);
        notify('mediaMeta', list);
      },
      function (err) {
        console.warn('[QGChatRepository] Snapshot chat_midias_meta:', err);
      }
    );

    db.collection(cols.stickers).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (doc) {
          list.push(Object.assign({ id: doc.id }, doc.data()));
        });
        const finalStickers = list.length > 0 ? list : clone(DEFAULT_STICKERS);
        safeWrite(LOCAL_KEYS.STICKERS, finalStickers);
        notify('stickers', finalStickers);
      },
      function (err) {
        console.warn('[QGChatRepository] Snapshot chat_figurinhas:', err);
      }
    );
  }

  function savePreviewCache(urlKey, dataUrl) {
    const cache = safeRead(LOCAL_KEYS.PREVIEW_CACHE, {});
    cache[urlKey] = dataUrl;
    safeWrite(LOCAL_KEYS.PREVIEW_CACHE, cache);
  }

  function resolveUploadEndpoint() {
    const path = String((global.location && global.location.pathname) || '');
    if (path.indexOf('/modulos/chat/') !== -1) {
      return '../../upload.php';
    }
    if (path.indexOf('/modulo-chat/') !== -1) {
      return '../upload.php';
    }
    return './upload.php';
  }

  function compressChatImage(file, maxDimArg, qualityArg) {
    const maxDim = maxDimArg || 720;
    const quality = qualityArg || 0.78;
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          try {
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(String(reader.result || ''));
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
            resolve(canvas.toDataURL(mime, quality));
          } catch (err) {
            resolve(String(reader.result || ''));
          }
        };
        img.onerror = function () { reject(new Error('Não foi possível ler a imagem selecionada.')); };
        img.src = String(reader.result || '');
      };
      reader.onerror = function () { reject(new Error('Falha ao carregar o arquivo de imagem.')); };
      reader.readAsDataURL(file);
    });
  }

  function readBlobAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('Falha ao ler arquivo de mídia.')); };
      reader.readAsDataURL(file);
    });
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('qg:firebase-ready', function () {
      initFirestoreIfReady();
      if (listeners.connection.size > 0 && connectionState.status !== 'online') {
        QGChatRepository.checkFirestoreConnection();
      }
    });
    global.addEventListener('qg:firebase-error', function (ev) {
      const err = ev && ev.detail ? ev.detail.error : null;
      updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(err));
    });
    global.addEventListener('storage', function (event) {
      if (event.key === LOCAL_KEYS.ROOMS) {
        notify('rooms', mergeFixedRooms(safeRead(LOCAL_KEYS.ROOMS, DEFAULT_CHAT_ROOMS)));
      } else if (event.key === LOCAL_KEYS.MESSAGES) {
        notify('messages', safeRead(LOCAL_KEYS.MESSAGES, []));
      } else if (event.key === LOCAL_KEYS.HISTORY) {
        notify('history', safeRead(LOCAL_KEYS.HISTORY, []));
      } else if (event.key === LOCAL_KEYS.MEDIA_META) {
        notify('mediaMeta', safeRead(LOCAL_KEYS.MEDIA_META, []));
      } else if (event.key === LOCAL_KEYS.STICKERS) {
        notify('stickers', safeRead(LOCAL_KEYS.STICKERS, DEFAULT_STICKERS));
      }
    });
  }

  const QGChatRepository = {
    isFirestoreActive: function () {
      return Boolean(initFirestoreIfReady());
    },

    getConnectionState: function () {
      return clone(connectionState);
    },

    async checkFirestoreConnection() {
      const cols = getCollectionNames();
      const db = initFirestoreIfReady() || (await ensureBridgeReady(4500));
      if (!db) {
        const reason = global.QGFirestoreBridgeError
          ? formatChatFirestoreError(global.QGFirestoreBridgeError)
          : 'Bridge do Firebase não inicializada nesta página.';
        return updateConnectionState(false, 'offline', 'Chat Offline', reason);
      }
      try {
        initFirestoreIfReady();
        if (typeof db.probeServer === 'function') {
          const probeRes = await db.probeServer(cols.rooms, 3500);
          if (probeRes && (probeRes.ok || probeRes.online)) {
            return updateConnectionState(true, 'online', 'Chat Online', probeRes.detail || 'Conectado ao Firestore');
          }
          return updateConnectionState(
            false,
            'offline',
            'Chat Offline',
            (probeRes && (probeRes.detail || probeRes.reason)) || 'Falha ao conectar ao Firestore.'
          );
        }

        const roomQuery = db.collection(cols.rooms).limit(1);
        await withChatTimeout(
          typeof roomQuery.getFromServer === 'function' ? roomQuery.getFromServer() : roomQuery.get(),
          3500,
          'Tempo esgotado (3,5s) ao consultar chat_salas no Firestore.'
        );
        return updateConnectionState(true, 'online', 'Chat Online', 'Conectado ao Firestore');
      } catch (err) {
        return updateConnectionState(false, 'offline', 'Chat Offline', formatChatFirestoreError(err));
      }
    },

    subscribeConnectionStatus: function (cb) {
      listeners.connection.add(cb);
      cb(clone(connectionState));
      this.checkFirestoreConnection();
      return function () { listeners.connection.delete(cb); };
    },

    getCollectionNames: getCollectionNames,

    resolveDisplaySrc: function (url) {
      if (!url) return '';
      const cache = safeRead(LOCAL_KEYS.PREVIEW_CACHE, {});
      if (cache && typeof cache[url] === 'string' && cache[url]) return cache[url];
      if (typeof url === 'string' && (url.indexOf('/uploads/') === 0 || url.indexOf('uploads/') === 0)) {
        const rel = url.indexOf('/') === 0 ? '.' + url : './' + url;
        if (cache && typeof cache[rel] === 'string' && cache[rel]) return cache[rel];
        return rel;
      }
      return url;
    },

    async expireStaleRooms() {
      ensureLocalSeeds();
      const rooms = mergeFixedRooms(safeRead(LOCAL_KEYS.ROOMS, DEFAULT_CHAT_ROOMS));
      const now = Date.now();
      let changed = false;
      const newlyExpired = [];

      const updated = rooms.map(function (room) {
        if (room.isFixed || room.status === 'expired') return room;
        const emptySince = room.emptySince ? Number(room.emptySince) : 0;
        const activeMembers = Array.isArray(room.activeMembers) ? room.activeMembers : [];
        if (activeMembers.length === 0 && emptySince && now - emptySince >= SIX_HOURS_MS) {
          changed = true;
          const expiredRoom = Object.assign({}, room, {
            status: 'expired',
            isActive: false,
            expiredAt: new Date(now).toISOString(),
          });
          newlyExpired.push(expiredRoom);
          return expiredRoom;
        }
        return room;
      });

      if (changed) {
        safeWrite(LOCAL_KEYS.ROOMS, updated);
        notify('rooms', updated);

        const allMsgs = safeRead(LOCAL_KEYS.MESSAGES, []);
        const allMedia = safeRead(LOCAL_KEYS.MEDIA_META, []);
        const historyList = safeRead(LOCAL_KEYS.HISTORY, []);

        const db = initFirestoreIfReady();
        const cols = getCollectionNames();

        for (let i = 0; i < newlyExpired.length; i += 1) {
          const expRoom = newlyExpired[i];
          const roomMsgs = allMsgs.filter(function (m) { return m.roomId === expRoom.id; });
          const roomMedia = allMedia.filter(function (m) { return m.roomId === expRoom.id; });
          const archiveEntry = {
            id: expRoom.id,
            roomId: expRoom.id,
            defaultName: expRoom.defaultName,
            isPrivate: Boolean(expRoom.isPrivate),
            createdById: expRoom.createdById || '',
            createdByName: expRoom.createdByName || 'Integrante',
            expiredAt: expRoom.expiredAt,
            archivedAt: new Date(now).toISOString(),
            messagesCount: roomMsgs.length,
            mediaCount: roomMedia.length,
            messages: roomMsgs,
          };

          const existingIdx = historyList.findIndex(function (h) { return h.id === archiveEntry.id; });
          if (existingIdx === -1) historyList.push(archiveEntry);
          else historyList[existingIdx] = archiveEntry;

          if (db) {
            await safeFirestoreWrite(function () {
              return Promise.all([
                db.collection(cols.rooms).doc(expRoom.id).set(expRoom, { merge: true }),
                db.collection(cols.history).doc(archiveEntry.id).set(archiveEntry, { merge: true }),
              ]);
            }, 'expirar sala');
          }
        }

        safeWrite(LOCAL_KEYS.HISTORY, historyList);
        notify('history', historyList);
      }

      return updated;
    },

    async getRooms() {
      initFirestoreIfReady();
      return this.expireStaleRooms();
    },

    filterRoomsForContract: function (rooms, contract) {
      const perms = global.QGChatPermissions;
      const all = Array.isArray(rooms) && rooms.length ? rooms : DEFAULT_CHAT_ROOMS;
      const kind = contract && contract.profileKind ? contract.profileKind : '';

      const withTitle = all.map(function (room) {
        const displayTitle =
          (room.nameByProfile && kind && room.nameByProfile[kind]) || room.defaultName || 'Sala';
        return Object.assign({}, room, { displayTitle: displayTitle });
      });

      const fixedRooms = withTitle.filter(function (room) {
        return Boolean(room.isFixed) && (!perms || perms.canSeeRoomInList(room, contract));
      });

      const activeRooms = withTitle.filter(function (room) {
        if (room.status === 'expired') return false;
        if (room.isFixed) {
          return Boolean(room.isActive) && (!perms || perms.canSeeRoomInList(room, contract));
        }
        return !perms || perms.canSeeRoomInList(room, contract);
      });

      const expiredRooms = withTitle.filter(function (room) {
        return !room.isFixed && room.status === 'expired';
      });

      return {
        fixedRooms: fixedRooms,
        activeRooms: activeRooms,
        expiredRooms: expiredRooms,
      };
    },

    async createRoom(input) {
      const creator = input.createdByContract || input.createdByUser;
      if (!creator || !creator.id) throw new Error('Sessão de chat não identificada.');
      const creatorName = creator.nome || creator.displayName || creator.username || 'Integrante';
      const name = String(input.name || '').trim();
      if (!name) throw new Error('Informe o nome da sala.');

      const isPrivate = Boolean(input.isPrivate);
      const invitedIds = Array.isArray(input.invitedUserIds) ? input.invitedUserIds.slice() : [];
      if (invitedIds.indexOf(creator.id) === -1) invitedIds.push(creator.id);

      const newRoom = {
        id: generateId('sala'),
        slug: slugify(name) || generateId('sl'),
        isFixed: false,
        isPrivate: isPrivate,
        isActive: true,
        status: 'active',
        defaultName: name,
        participants: invitedIds,
        participantsLabel: isPrivate
          ? 'Privada · Criada por ' + creatorName
          : 'Pública · Criada por ' + creatorName,
        visibleTo: [],
        invitedUserIds: isPrivate ? invitedIds : [],
        approvedVisitorIds: [creator.id],
        joinRequests: [],
        activeMembers: [],
        emptySince: Date.now(),
        expiredAt: null,
        createdById: creator.id,
        createdByName: creatorName,
        createdAt: new Date().toISOString(),
      };

      const rooms = await this.getRooms();
      rooms.push(newRoom);
      safeWrite(LOCAL_KEYS.ROOMS, rooms);
      notify('rooms', rooms);

      await strictFirestoreWrite(function (db) {
        return db.collection(getCollectionNames().rooms).doc(newRoom.id).set(newRoom);
      }, 'criar sala no Firestore');
      return clone(newRoom);
    },

    async updateRoom(roomId, partial) {
      const rooms = await this.getRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) throw new Error('Sala não encontrada.');
      rooms[idx] = Object.assign({}, rooms[idx], partial, {
        id: rooms[idx].id,
        updatedAt: new Date().toISOString(),
      });
      safeWrite(LOCAL_KEYS.ROOMS, rooms);
      notify('rooms', rooms);

      const db = initFirestoreIfReady();
      if (db) {
        await safeFirestoreWrite(function () {
          return db.collection(getCollectionNames().rooms).doc(roomId).set(rooms[idx], { merge: true });
        }, 'atualizar sala');
      }
      return clone(rooms[idx]);
    },

    async deleteRoom(roomId) {
      const rooms = await this.getRooms();
      const target = rooms.find(function (r) { return r.id === roomId; });
      if (target && target.isFixed) {
        throw new Error('As 3 salas fixas padrão não podem ser excluídas.');
      }
      const next = rooms.filter(function (r) { return r.id !== roomId; });
      safeWrite(LOCAL_KEYS.ROOMS, next);
      notify('rooms', next);

      await strictFirestoreWrite(function (db) {
        return db.collection(getCollectionNames().rooms).doc(roomId).delete();
      }, 'excluir sala no Firestore');
      return true;
    },

    async requestJoinPublicRoom(roomId, contract) {
      if (!contract || !contract.id) return null;
      const rooms = await this.getRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) return null;
      const room = rooms[idx];
      if (global.QGChatPermissions && global.QGChatPermissions.canAccessRoomDirectly(room, contract)) {
        return clone(room);
      }

      const reqs = Array.isArray(room.joinRequests) ? room.joinRequests.slice() : [];
      const existing = reqs.find(function (rq) { return rq.userId === contract.id; });
      if (!existing) {
        reqs.push({
          userId: contract.id,
          displayName: contract.nome || 'Integrante',
          status: 'pending',
          requestedAt: new Date().toISOString(),
        });
      } else if (existing.status === 'rejected') {
        return clone(room);
      }

      return this.updateRoom(roomId, { joinRequests: reqs });
    },

    async respondJoinRequest(roomId, requesterId, accept) {
      const rooms = await this.getRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) return null;
      const room = rooms[idx];
      const reqs = (Array.isArray(room.joinRequests) ? room.joinRequests : []).map(function (rq) {
        if (rq.userId !== requesterId) return rq;
        return Object.assign({}, rq, { status: accept ? 'approved' : 'rejected' });
      });
      const approved = Array.isArray(room.approvedVisitorIds) ? room.approvedVisitorIds.slice() : [];
      const participants = Array.isArray(room.participants) ? room.participants.slice() : [];
      if (accept) {
        if (approved.indexOf(requesterId) === -1) approved.push(requesterId);
        if (participants.indexOf(requesterId) === -1) participants.push(requesterId);
      }
      return this.updateRoom(roomId, {
        joinRequests: reqs,
        approvedVisitorIds: approved,
        participants: participants,
      });
    },

    async enterRoom(roomId, contract) {
      if (!contract || !contract.id) return null;
      const rooms = await this.getRooms();
      const room = rooms.find(function (r) { return r.id === roomId; });
      if (!room) return null;
      const activeMembers = Array.isArray(room.activeMembers) ? room.activeMembers.slice() : [];
      if (activeMembers.indexOf(contract.id) === -1) activeMembers.push(contract.id);
      return this.updateRoom(roomId, {
        activeMembers: activeMembers,
        emptySince: null,
      });
    },

    async leaveRoom(roomId, userId) {
      if (!userId) return null;
      const rooms = await this.getRooms();
      const room = rooms.find(function (r) { return r.id === roomId; });
      if (!room) return null;
      const activeMembers = (Array.isArray(room.activeMembers) ? room.activeMembers : []).filter(function (id) {
        return id !== userId;
      });
      return this.updateRoom(roomId, {
        activeMembers: activeMembers,
        emptySince: activeMembers.length === 0 ? room.emptySince || Date.now() : null,
      });
    },

    async simulateRoomEmpty6Hours(roomId) {
      const rooms = await this.getRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) throw new Error('Sala não encontrada.');
      if (rooms[idx].isFixed) throw new Error('Salas fixas não expiram.');
      rooms[idx] = Object.assign({}, rooms[idx], {
        activeMembers: [],
        emptySince: Date.now() - (SIX_HOURS_MS + 2000),
      });
      safeWrite(LOCAL_KEYS.ROOMS, rooms);
      return this.expireStaleRooms();
    },

    async getMessages(roomId) {
      ensureLocalSeeds();
      initFirestoreIfReady();
      const all = safeRead(LOCAL_KEYS.MESSAGES, []);
      if (!roomId) return all;
      return all.filter(function (m) { return m.roomId === roomId; });
    },

    async sendMessage(roomId, msgInput) {
      const rooms = await this.getRooms();
      const room = rooms.find(function (r) { return r.id === roomId; });
      const msgId = generateId('msg');
      const nowIso = new Date().toISOString();
      const cols = getCollectionNames();

      const rawMediaUrl = String(msgInput.mediaUrl || '');
      const rawAudioUrl = String(msgInput.audioUrl || '');
      const isSimAudio = Boolean(msgInput.isSimulatedAudio);
      const isHeavyLocalMedia = rawMediaUrl.indexOf('data:') === 0 || rawMediaUrl.indexOf('blob:') === 0;
      const isHeavyLocalAudio = rawAudioUrl.indexOf('data:') === 0 || rawAudioUrl.indexOf('blob:') === 0;

      const safeSticker = msgInput.sticker
        ? Object.assign({}, msgInput.sticker, {
            imageUrl:
              msgInput.sticker.imageUrl && msgInput.sticker.imageUrl.indexOf('data:') === 0
                ? ''
                : msgInput.sticker.imageUrl || '',
          })
        : null;

      // Payload completo local (mantém áudio/mídia leve reproduzível mesmo sem servidor PHP)
      const localPayload = {
        id: msgId,
        roomId: roomId,
        roomTitle: room ? room.defaultName : 'Chat',
        isFixedRoom: Boolean(room && room.isFixed),
        senderId: msgInput.senderId,
        senderName: msgInput.senderName || 'Integrante',
        senderSex: msgInput.senderSex || 'Masculino',
        senderAvatarUrl: msgInput.senderAvatarUrl || '',
        type: msgInput.type || 'text',
        text: msgInput.text || '',
        sticker: safeSticker,
        mediaUrl: rawMediaUrl,
        mediaLabel: msgInput.mediaLabel || '',
        audioUrl: rawAudioUrl,
        audioDurationSec: msgInput.audioDurationSec || 0,
        isSimulatedAudio: isSimAudio,
        isLocalVideoFallback: Boolean(msgInput.isLocalVideoFallback),
        uploadFallbackLocal: Boolean(msgInput.uploadFallbackLocal || isHeavyLocalMedia || isHeavyLocalAudio),
        hiddenForUserIds: [],
        createdAt: nowIso,
      };

      const messages = safeRead(LOCAL_KEYS.MESSAGES, []);
      messages.push(localPayload);
      safeWrite(LOCAL_KEYS.MESSAGES, messages);
      notify('messages', messages);

      // Payload leve para o Firestore: zero Base64/blob pesado no banco (apenas URLs relativas/metadados)
      const cloudPayload = Object.assign({}, localPayload, {
        mediaUrl: isHeavyLocalMedia ? '' : rawMediaUrl,
        audioUrl: isHeavyLocalAudio ? '' : rawAudioUrl,
      });

      await strictFirestoreWrite(function (db) {
        return db.collection(cols.messages).doc(cloudPayload.id).set(cloudPayload);
      }, 'enviar mensagem no Firestore');

      if (room && !room.isActive) {
        await this.updateRoom(room.id, { isActive: true });
      }

      if (localPayload.type === 'image' || localPayload.type === 'video') {
        const participantIds = room && Array.isArray(room.participants) ? room.participants.slice() : [];
        if (localPayload.senderId && participantIds.indexOf(localPayload.senderId) === -1) {
          participantIds.push(localPayload.senderId);
        }
        const mediaRecord = {
          id: 'med_' + msgId,
          messageId: msgId,
          roomId: roomId,
          roomTitle: room ? room.defaultName : 'Chat',
          isFixedRoom: Boolean(room && room.isFixed),
          senderId: localPayload.senderId,
          senderName: localPayload.senderName,
          participantIds: participantIds,
          type: localPayload.type,
          url: localPayload.mediaUrl,
          label: localPayload.mediaLabel || (localPayload.type === 'video' ? 'Vídeo no chat' : 'Foto no chat'),
          isLocalVideoFallback: localPayload.isLocalVideoFallback,
          hiddenForUserIds: [],
          createdAt: nowIso,
        };
        const mediaList = safeRead(LOCAL_KEYS.MEDIA_META, []);
        mediaList.push(mediaRecord);
        safeWrite(LOCAL_KEYS.MEDIA_META, mediaList);
        notify('mediaMeta', mediaList);

        const cloudMediaRecord = Object.assign({}, mediaRecord, {
          url: isHeavyLocalMedia ? '' : localPayload.mediaUrl,
        });
        if (cloudMediaRecord.url) {
          await safeFirestoreWrite(function () {
            const db = initFirestoreIfReady();
            return db ? db.collection(cols.mediaMeta).doc(cloudMediaRecord.id).set(cloudMediaRecord) : Promise.resolve();
          }, 'salvar metadado de mídia');
        }
      }

      return clone(localPayload);
    },

    async getStickersAndEmojis() {
      ensureLocalSeeds();
      initFirestoreIfReady();
      return safeRead(LOCAL_KEYS.STICKERS, DEFAULT_STICKERS);
    },

    async addStickerOrEmoji(item) {
      const cols = getCollectionNames();
      const record = {
        id: item.id || generateId('stk'),
        kind: item.kind === 'emoji' ? 'emoji' : 'sticker',
        layer: item.layer === 'menino' || item.layer === 'menina' ? item.layer : 'neutro',
        label: String(item.label || '').trim() || 'Item QG',
        symbol: String(item.symbol || '').trim() || '⭐',
        bgColor: item.bgColor || '#eff6ff',
        accentColor: item.accentColor || '#1d4ed8',
        anim: item.anim || 'pulse',
        imageUrl: item.imageUrl || '',
        createdAt: new Date().toISOString(),
      };

      if (record.imageUrl.indexOf('data:') === 0) {
        const refPath = './uploads/padrao/' + record.id + '.png';
        savePreviewCache(refPath, record.imageUrl);
        record.imageUrl = refPath;
      }

      const list = await this.getStickersAndEmojis();
      list.push(record);
      safeWrite(LOCAL_KEYS.STICKERS, list);
      notify('stickers', list);

      await strictFirestoreWrite(function (db) {
        return db.collection(cols.stickers).doc(record.id).set(record);
      }, 'salvar figurinha/emoji no Firestore');
      return clone(record);
    },

    async deleteStickerOrEmoji(id) {
      const list = await this.getStickersAndEmojis();
      const next = list.filter(function (entry) { return entry.id !== id; });
      safeWrite(LOCAL_KEYS.STICKERS, next);
      notify('stickers', next);

      await strictFirestoreWrite(function (db) {
        return db.collection(getCollectionNames().stickers).doc(id).delete();
      }, 'excluir figurinha/emoji no Firestore');
      return true;
    },

    async getExpiredHistory() {
      ensureLocalSeeds();
      initFirestoreIfReady();
      return safeRead(LOCAL_KEYS.HISTORY, []);
    },

    async saveChatAudioFile(blob, senderId) {
      if (!blob || blob.size === 0) {
        throw new Error('Áudio vazio.');
      }
      const mime = String(blob.type || 'audio/webm').split(';')[0];
      const ext = mime.indexOf('mp4') !== -1 || mime.indexOf('m4a') !== -1
        ? 'm4a'
        : mime.indexOf('ogg') !== -1
        ? 'ogg'
        : mime.indexOf('mpeg') !== -1 || mime.indexOf('mp3') !== -1
        ? 'mp3'
        : mime.indexOf('wav') !== -1
        ? 'wav'
        : 'webm';

      try {
        const formData = new FormData();
        formData.append('file', blob, 'audio_' + Date.now() + '.' + ext);
        formData.append('scope', 'usuarios');
        formData.append('mediaKind', 'audio');
        formData.append('userId', slugify(senderId || 'chat') || 'chat');
        const res = await fetch(resolveUploadEndpoint(), {
          method: 'POST',
          body: formData,
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.indexOf('application/json') !== -1) {
          const uploaded = await res.json();
          if (uploaded && uploaded.ok && uploaded.url) {
            return {
              url: uploaded.url,
              uploadFallbackLocal: false,
            };
          }
          if (uploaded && uploaded.error) {
            throw new Error(uploaded.error);
          }
        }
      } catch (err) {
        if (err && err.message && err.message.indexOf('Formato') !== -1) {
          throw err;
        }
      }

      if (blob.size <= 350 * 1024) {
        const dataUrl = await readBlobAsDataUrl(blob);
        return {
          url: dataUrl,
          uploadFallbackLocal: true,
        };
      }
      throw new Error('Servidor de upload PHP indisponível para salvar áudios maiores.');
    },

    async saveChatMediaPreview(file, senderId) {
      if (!file) throw new Error('Selecione uma mídia.');
      const isVideo = file.type.indexOf('video/') === 0;
      const isImage = file.type.indexOf('image/') === 0;
      if (!isImage && !isVideo) {
        throw new Error('Selecione uma imagem ou vídeo válido.');
      }

      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('scope', 'usuarios');
        formData.append('mediaKind', isVideo ? 'video' : 'image');
        formData.append('userId', slugify(senderId || 'chat') || 'chat');
        const res = await fetch(resolveUploadEndpoint(), {
          method: 'POST',
          body: formData,
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.indexOf('application/json') !== -1) {
          const uploaded = await res.json();
          if (uploaded && uploaded.ok && uploaded.url) {
            return {
              type: isVideo ? 'video' : 'image',
              url: uploaded.url,
              isLocalVideoFallback: false,
              uploadFallbackLocal: false,
              label: file.name || (isVideo ? 'Vídeo' : 'Foto'),
            };
          }
          if (uploaded && uploaded.error) {
            throw new Error(uploaded.error);
          }
        }
      } catch (err) {
        if (err && err.message && (err.message.indexOf('Formato') !== -1 || err.message.indexOf('excede') !== -1)) {
          throw err;
        }
      }

      if (isImage) {
        const dataUrl = await compressChatImage(file, 560, 0.72);
        return {
          type: 'image',
          url: dataUrl,
          isLocalVideoFallback: false,
          uploadFallbackLocal: true,
          label: file.name || 'Foto',
        };
      }

      if (file.size <= 450 * 1024) {
        const videoDataUrl = await readBlobAsDataUrl(file);
        return {
          type: 'video',
          url: videoDataUrl,
          isLocalVideoFallback: false,
          uploadFallbackLocal: true,
          label: file.name || 'Vídeo',
        };
      }

      throw new Error('Para enviar vídeos maiores entre dispositivos, é necessário o upload.php ativo no servidor PHP.');
    },

    subscribeRooms: function (cb) {
      listeners.rooms.add(cb);
      this.getRooms().then(cb);
      return function () { listeners.rooms.delete(cb); };
    },

    subscribeMessages: function (cb) {
      listeners.messages.add(cb);
      this.getMessages().then(cb);
      return function () { listeners.messages.delete(cb); };
    },

    subscribeHistory: function (cb) {
      listeners.history.add(cb);
      this.getExpiredHistory().then(cb);
      return function () { listeners.history.delete(cb); };
    },

    subscribeMediaMeta: function (cb) {
      listeners.mediaMeta.add(cb);
      ensureLocalSeeds();
      initFirestoreIfReady();
      cb(safeRead(LOCAL_KEYS.MEDIA_META, []));
      return function () { listeners.mediaMeta.delete(cb); };
    },

    subscribeStickers: function (cb) {
      listeners.stickers.add(cb);
      this.getStickersAndEmojis().then(cb);
      return function () { listeners.stickers.delete(cb); };
    },
  };

  global.QGChatRepository = QGChatRepository;
})(window);
