/**
 * QG do Papai — Controlador do Chat Família Portátil (MVP.1)
 * 100% autocontido (caminhos relativos, zero dependência de outras pastas ou PHP).
 */
(function (global) {
  'use strict';

  const PROFILE_STORAGE_KEY = 'qg_chat_portatil_profile_v1';
  const MAX_AUDIO_SECONDS = 60;
  const MAX_IMAGE_DATAURL_CHARS = 240000;
  const MAX_AUDIO_DATAURL_CHARS = 650000;

  const PROFILES = {
    papai: { id: 'papai', name: 'Papai', avatar: '🧔', roleText: 'Papai (Família · Miguel · Sophia)' },
    miguel: { id: 'miguel', name: 'Miguel', avatar: '👦', roleText: 'Miguel (Família · Papai e Miguel)' },
    sophia: { id: 'sophia', name: 'Sophia', avatar: '👧', roleText: 'Sophia (Família · Papai e Sophia)' },
  };

  const ROOMS = [
    {
      id: 'sala_familia',
      title: 'Família (Os 3 juntos)',
      shortTitle: 'Família',
      participantsLabel: 'Papai · Miguel · Sophia',
      members: ['papai', 'miguel', 'sophia'],
      icon: '👨‍👧‍👦',
    },
    {
      id: 'sala_papai_miguel',
      title: 'Papai e Miguel',
      shortTitle: 'Papai e Miguel',
      participantsLabel: 'Apenas Papai e Miguel',
      members: ['papai', 'miguel'],
      icon: '⚽',
    },
    {
      id: 'sala_papai_sophia',
      title: 'Papai e Sophia',
      shortTitle: 'Papai e Sophia',
      participantsLabel: 'Apenas Papai e Sophia',
      members: ['papai', 'sophia'],
      icon: '🦋',
    },
  ];

  let toastTimer = null;
  let bannerTimer = null;
  const objectUrlCache = new Map();

  function showToast(msg, variant) {
    const el = document.getElementById('toast-banner');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast-banner is-visible';
    if (variant === 'success') el.classList.add('toast-banner--success');
    if (variant === 'error') el.classList.add('toast-banner--error');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 3400);
  }

  function playMessageSound() {
    try {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(function () {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } catch (_) {
      // Ignora se bloqueado pelo navegador
    }
  }

  function formatTime(ms) {
    const d = ms ? new Date(ms) : new Date();
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function formatMmSs(sec) {
    const total = Math.max(0, Math.floor(sec || 0));
    const m = String(Math.floor(total / 60)).padStart(2, '0');
    const s = String(total % 60).padStart(2, '0');
    return m + ':' + s;
  }

  function sanitizeImageSrc(src) {
    const str = String(src || '').trim();
    if (/^data:image\/(jpeg|png|webp|gif);base64,[a-z0-9+/=]+$/i.test(str)) {
      return str;
    }
    return '';
  }

  function dataUrlToPlayableAudioSrc(dataUrl) {
    const str = String(dataUrl || '').trim();
    if (!/^data:audio\/[a-z0-9.+-]+(?:;\s*codecs=[^;,]+)?;base64,[a-z0-9+/=]+$/i.test(str)) {
      return '';
    }
    if (objectUrlCache.has(str)) {
      return objectUrlCache.get(str);
    }
    try {
      const commaIdx = str.indexOf(',');
      const header = str.slice(5, commaIdx);
      const mime = header.split(';')[0] || 'audio/webm';
      const b64 = str.slice(commaIdx + 1);
      const bin = global.atob(b64);
      const len = bin.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      objectUrlCache.set(str, url);
      return url;
    } catch (_) {
      return str;
    }
  }

  function compressImageFile(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          try {
            const presets = [
              { maxDim: 840, quality: 0.74 },
              { maxDim: 680, quality: 0.62 },
              { maxDim: 520, quality: 0.5 },
            ];
            let bestUrl = '';
            for (let i = 0; i < presets.length; i++) {
              const p = presets[i];
              const scale = Math.min(1, p.maxDim / Math.max(img.width || 1, img.height || 1));
              const w = Math.max(1, Math.round((img.width || 1) * scale));
              const h = Math.max(1, Math.round((img.height || 1) * scale));
              const canvas = document.createElement('canvas');
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) break;
              ctx.drawImage(img, 0, 0, w, h);
              bestUrl = canvas.toDataURL('image/jpeg', p.quality);
              if (bestUrl.length <= MAX_IMAGE_DATAURL_CHARS) {
                resolve(bestUrl);
                return;
              }
            }
            if (bestUrl && bestUrl.length <= 450000) {
              resolve(bestUrl);
            } else {
              reject(new Error('A imagem ficou grande demais para envio direto no Firestore.'));
            }
          } catch (err) {
            reject(err);
          }
        };
        img.onerror = function () {
          reject(new Error('Não foi possível processar a imagem selecionada.'));
        };
        img.src = String(reader.result || '');
      };
      reader.onerror = function () {
        reject(new Error('Falha ao ler a foto do dispositivo.'));
      };
      reader.readAsDataURL(file);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(new Error('Falha ao preparar áudio para envio.'));
      };
      reader.readAsDataURL(blob);
    });
  }

  function pickAudioRecorderMimeType() {
    if (!global.MediaRecorder || typeof global.MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    const ua = String((global.navigator && global.navigator.userAgent) || '').toLowerCase();
    const isApple = /iphone|ipad|ipod|safari/.test(ua) && ua.indexOf('chrome') === -1 && ua.indexOf('android') === -1;
    const candidates = isApple
      ? ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']
      : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus'];

    for (let i = 0; i < candidates.length; i++) {
      try {
        if (global.MediaRecorder.isTypeSupported(candidates[i])) {
          return candidates[i];
        }
      } catch (_) {}
    }
    return '';
  }

  function readSavedProfileId() {
    try {
      const id = global.localStorage.getItem(PROFILE_STORAGE_KEY) || '';
      return PROFILES[id] ? id : '';
    } catch (_) {
      return '';
    }
  }

  function saveProfileId(id) {
    try {
      if (id) global.localStorage.setItem(PROFILE_STORAGE_KEY, id);
      else global.localStorage.removeItem(PROFILE_STORAGE_KEY);
    } catch (_) {}
  }

  function initPortableChat() {
    const topbarMetaEl = document.getElementById('topbar-user-meta');
    const switchProfileBtn = document.getElementById('btn-switch-profile');
    const dbStatusBar = document.getElementById('db-status-bar');
    const dbStatusTitle = document.getElementById('db-status-title');
    const dbStatusDetail = document.getElementById('db-status-detail');
    const recheckDbBtn = document.getElementById('btn-recheck-db');

    const profileGateEl = document.getElementById('profile-gate');
    const chatWorkspaceEl = document.getElementById('chat-workspace');
    const roomSwitcherEl = document.getElementById('room-switcher');
    const roomStageTitleEl = document.getElementById('room-stage-title');
    const roomStageSubEl = document.getElementById('room-stage-sub');
    const newMsgBannerEl = document.getElementById('new-msg-banner');
    const messagesFeedEl = document.getElementById('messages-feed');

    const mediaDrawerEl = document.getElementById('media-drawer');
    const toggleMediaBtn = document.getElementById('btn-toggle-media');
    const closeMediaBtn = document.getElementById('btn-close-media');
    const cameraInputEl = document.getElementById('input-camera-photo');
    const galleryInputEl = document.getElementById('input-gallery-photo');

    const recordingBarEl = document.getElementById('recording-bar');
    const recordingStatusEl = document.getElementById('recording-status-text');
    const recordingTimerEl = document.getElementById('recording-timer');
    const recordAudioBtn = document.getElementById('btn-record-audio');
    const cancelAudioBtn = document.getElementById('btn-cancel-audio');
    const sendAudioBtn = document.getElementById('btn-send-audio');

    const composerForm = document.getElementById('composer-form');
    const textInputEl = document.getElementById('composer-text-input');
    const sendTextBtn = document.getElementById('btn-send-text');

    const lightboxEl = document.getElementById('image-lightbox');
    const lightboxImgEl = document.getElementById('lightbox-img');
    const closeLightboxBtn = document.getElementById('btn-close-lightbox');

    let currentProfileId = readSavedProfileId();
    let activeRoomId = 'sala_familia';
    let allMessages = [];
    let hasReceivedInitialSnapshot = false;
    const knownMsgIds = new Set();
    const unreadByRoom = {};
    let lastRenderedRoomId = '';
    let lastRenderedCount = -1;

    let bridgeUnsub = null;
    let isSending = false;

    let mediaStream = null;
    let mediaRecorder = null;
    let audioChunks = [];
    let recTimerId = null;
    let recStartTs = 0;
    let recElapsedSec = 0;

    function getBridge() {
      return global.QGPortableFirebase || null;
    }

    function setDbStatus(state, title, detail) {
      if (dbStatusBar) {
        dbStatusBar.classList.remove('is-online', 'is-offline', 'is-checking');
        dbStatusBar.classList.add('is-' + state);
      }
      if (dbStatusTitle) dbStatusTitle.textContent = title;
      if (dbStatusDetail) dbStatusDetail.textContent = detail || '';
    }

    function getAllowedRoomsForProfile(profileId) {
      if (!profileId) return [];
      return ROOMS.filter(function (r) {
        return r.members.indexOf(profileId) !== -1;
      });
    }

    function showNewMsgNotice(text) {
      if (!newMsgBannerEl) return;
      newMsgBannerEl.textContent = text;
      newMsgBannerEl.hidden = false;
      if (bannerTimer) clearTimeout(bannerTimer);
      bannerTimer = setTimeout(function () {
        newMsgBannerEl.hidden = true;
      }, 4200);
    }

    function renderScreen() {
      const profile = currentProfileId ? PROFILES[currentProfileId] : null;
      if (!profile) {
        if (profileGateEl) profileGateEl.hidden = false;
        if (chatWorkspaceEl) chatWorkspaceEl.hidden = true;
        if (switchProfileBtn) switchProfileBtn.hidden = true;
        if (topbarMetaEl) topbarMetaEl.textContent = 'Escolha quem está usando o aparelho';
        return;
      }

      if (profileGateEl) profileGateEl.hidden = true;
      if (chatWorkspaceEl) chatWorkspaceEl.hidden = false;
      if (switchProfileBtn) switchProfileBtn.hidden = false;
      if (topbarMetaEl) {
        topbarMetaEl.textContent = profile.avatar + ' ' + profile.roleText;
      }

      const allowedRooms = getAllowedRoomsForProfile(profile.id);
      if (!allowedRooms.some(function (r) { return r.id === activeRoomId; })) {
        activeRoomId = allowedRooms[0] ? allowedRooms[0].id : 'sala_familia';
      }
      unreadByRoom[activeRoomId] = 0;

      if (roomSwitcherEl) {
        roomSwitcherEl.innerHTML = '';
        allowedRooms.forEach(function (room) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'room-tab-btn tactile' + (room.id === activeRoomId ? ' is-active' : '');

          const left = document.createElement('span');
          left.className = 'room-tab-btn__main';
          left.textContent = room.icon + ' ' + room.shortTitle;

          btn.appendChild(left);

          const unread = unreadByRoom[room.id] || 0;
          if (unread > 0 && room.id !== activeRoomId) {
            const countEl = document.createElement('span');
            countEl.className = 'room-tab-btn__unread';
            countEl.textContent = '+' + unread;
            btn.appendChild(countEl);
          }

          btn.addEventListener('click', function () {
            activeRoomId = room.id;
            unreadByRoom[room.id] = 0;
            renderScreen();
          });
          roomSwitcherEl.appendChild(btn);
        });
      }

      const currentRoom = allowedRooms.find(function (r) { return r.id === activeRoomId; }) || allowedRooms[0];
      if (currentRoom) {
        if (roomStageTitleEl) roomStageTitleEl.textContent = currentRoom.title;
        if (roomStageSubEl) roomStageSubEl.textContent = currentRoom.participantsLabel;
      }

      renderMessages(profile, currentRoom);
    }

    function renderMessages(profile, currentRoom) {
      if (!messagesFeedEl || !profile || !currentRoom) return;
      const roomMessages = (allMessages || []).filter(function (m) {
        return m && m.roomId === currentRoom.id;
      });

      const shouldScroll =
        lastRenderedRoomId !== currentRoom.id || roomMessages.length !== lastRenderedCount;
      lastRenderedRoomId = currentRoom.id;
      lastRenderedCount = roomMessages.length;

      messagesFeedEl.innerHTML = '';
      if (roomMessages.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'empty-feed-msg';
        empty.textContent = 'Nenhuma mensagem em "' + currentRoom.title + '" ainda. Mande um oi!';
        messagesFeedEl.appendChild(empty);
        return;
      }

      roomMessages.forEach(function (msg) {
        const isMine = msg.senderId === profile.id;
        const senderMeta = PROFILES[msg.senderId] || { name: msg.senderName || 'Família', avatar: '👤' };

        const row = document.createElement('div');
        row.className = 'msg-row ' + (isMine ? 'msg-row--mine' : 'msg-row--other');

        const av = document.createElement('div');
        av.className = 'msg-avatar';
        av.setAttribute('aria-hidden', 'true');
        av.textContent = senderMeta.avatar;
        row.appendChild(av);

        const bubble = document.createElement('div');
        bubble.className = 'msg-bubble';

        if (!isMine) {
          const senderSpan = document.createElement('span');
          senderSpan.className = 'msg-sender';
          senderSpan.textContent = msg.senderName || senderMeta.name;
          bubble.appendChild(senderSpan);
        }

        if (msg.type === 'image') {
          const safeImg = sanitizeImageSrc(msg.mediaDataUrl);
          if (safeImg) {
            const imgBtn = document.createElement('button');
            imgBtn.type = 'button';
            imgBtn.className = 'msg-image-btn';
            imgBtn.setAttribute('aria-label', 'Ampliar foto enviada por ' + (msg.senderName || senderMeta.name));

            const img = document.createElement('img');
            img.className = 'msg-image-thumb';
            img.src = safeImg;
            img.alt = 'Foto enviada no chat';
            imgBtn.appendChild(img);
            imgBtn.addEventListener('click', function () {
              if (lightboxEl && lightboxImgEl) {
                lightboxImgEl.src = safeImg;
                lightboxEl.hidden = false;
              }
            });
            bubble.appendChild(imgBtn);
          } else {
            const fallbackP = document.createElement('p');
            fallbackP.className = 'msg-text';
            fallbackP.textContent = '📷 Foto indisponível';
            bubble.appendChild(fallbackP);
          }
        } else if (msg.type === 'audio') {
          const audioSrc = dataUrlToPlayableAudioSrc(msg.audioDataUrl);
          if (audioSrc) {
            const wrap = document.createElement('div');
            wrap.className = 'msg-audio-wrap';

            const audioEl = document.createElement('audio');
            audioEl.className = 'msg-audio-player';
            audioEl.controls = true;
            audioEl.preload = 'metadata';
            audioEl.setAttribute('playsinline', '');
            audioEl.src = audioSrc;
            wrap.appendChild(audioEl);

            if (msg.audioDurationSec) {
              const dur = document.createElement('span');
              dur.className = 'msg-audio-meta';
              dur.textContent = '🎤 Áudio · ' + formatMmSs(msg.audioDurationSec);
              wrap.appendChild(dur);
            }
            bubble.appendChild(wrap);
          } else {
            const fallbackP = document.createElement('p');
            fallbackP.className = 'msg-text';
            fallbackP.textContent = '🎤 Mensagem de áudio (' + formatMmSs(msg.audioDurationSec || 1) + ')';
            bubble.appendChild(fallbackP);
          }
        } else {
          const textP = document.createElement('p');
          textP.className = 'msg-text';
          textP.textContent = msg.text || '';
          bubble.appendChild(textP);
        }

        const timeSpan = document.createElement('span');
        timeSpan.className = 'msg-time';
        timeSpan.textContent = formatTime(msg.createdAtMs);
        bubble.appendChild(timeSpan);

        row.appendChild(bubble);
        messagesFeedEl.appendChild(row);
      });

      if (shouldScroll) {
        messagesFeedEl.scrollTop = messagesFeedEl.scrollHeight;
      }
    }

    async function sendToFirestore(payload) {
      const bridge = getBridge();
      if (!bridge || !bridge.isConfigured || !bridge.db) {
        throw new Error(
          bridge ? bridge.formatError(null) : 'Firebase não configurado em firebase-config.js.'
        );
      }
      if (isSending) return;
      isSending = true;
      if (sendTextBtn) sendTextBtn.disabled = true;
      try {
        await bridge.sendMessage(
          Object.assign({}, payload, {
            createdAtMs: Date.now(),
            createdAtIso: new Date().toISOString(),
          })
        );
        setDbStatus('online', 'Conectado ao Firestore', 'Projeto: ' + bridge.projectId);
      } catch (err) {
        const msg = bridge.formatError(err);
        setDbStatus('offline', 'Erro ao enviar no Firestore', msg);
        throw new Error(msg);
      } finally {
        isSending = false;
        if (sendTextBtn) sendTextBtn.disabled = false;
      }
    }

    function attachSnapshotListener() {
      const bridge = getBridge();
      if (!bridge || !bridge.isConfigured || !bridge.db) return;
      if (bridgeUnsub) {
        bridgeUnsub();
        bridgeUnsub = null;
      }

      bridgeUnsub = bridge.subscribeMessages(
        function (list) {
          allMessages = list || [];
          setDbStatus('online', 'Conectado ao Firestore', 'Tempo real ativo · ' + bridge.projectId);

          if (!hasReceivedInitialSnapshot) {
            allMessages.forEach(function (m) {
              if (m && m.id) knownMsgIds.add(m.id);
            });
            hasReceivedInitialSnapshot = true;
            renderScreen();
            return;
          }

          let arrivedForMe = null;
          const allowed = getAllowedRoomsForProfile(currentProfileId).map(function (r) { return r.id; });
          allMessages.forEach(function (m) {
            if (!m || !m.id || knownMsgIds.has(m.id)) return;
            knownMsgIds.add(m.id);
            if (m.senderId !== currentProfileId && allowed.indexOf(m.roomId) !== -1) {
              arrivedForMe = m;
              if (m.roomId !== activeRoomId) {
                unreadByRoom[m.roomId] = (unreadByRoom[m.roomId] || 0) + 1;
              }
            }
          });

          if (arrivedForMe) {
            playMessageSound();
            const roomMeta = ROOMS.find(function (r) { return r.id === arrivedForMe.roomId; });
            const roomLabel = roomMeta ? roomMeta.shortTitle : 'Chat';
            const who = arrivedForMe.senderName || 'Família';
            showNewMsgNotice('Nova mensagem de ' + who + ' em ' + roomLabel);
          }

          renderScreen();
        },
        function (err) {
          setDbStatus('offline', 'Firestore desconectado', bridge.formatError(err));
        }
      );
    }

    async function verifyFirestore(manual) {
      const bridge = getBridge();
      if (!bridge) {
        setDbStatus('offline', 'Bridge Firebase ausente', 'Recarregue a página ou revise firebase-config.js.');
        return;
      }
      setDbStatus('checking', 'Verificando Firestore...', 'Testando leitura em tempo real...');
      const res = await bridge.probeConnection(3800);
      if (res && res.ok) {
        setDbStatus('online', 'Conectado ao Firestore', res.detail);
        attachSnapshotListener();
        if (currentProfileId && PROFILES[currentProfileId]) {
          bridge.updatePresence(PROFILES[currentProfileId]).catch(function () {});
        }
        if (manual) showToast('Conexão com o Firestore confirmada!', 'success');
      } else {
        const msg = (res && res.detail) || 'Sem conexão com o Firestore.';
        setDbStatus('offline', 'Firestore offline / pendente', msg);
        if (manual) showToast(msg, 'error');
      }
    }

    // Seleção de Perfil (Papai / Miguel / Sophia)
    document.querySelectorAll('[data-pick-profile]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const picked = btn.getAttribute('data-pick-profile');
        if (!PROFILES[picked]) return;
        currentProfileId = picked;
        saveProfileId(picked);
        playMessageSound();
        const bridge = getBridge();
        if (bridge && bridge.isConfigured && bridge.db) {
          bridge.updatePresence(PROFILES[picked]).catch(function () {});
        }
        renderScreen();
      });
    });

    if (switchProfileBtn) {
      switchProfileBtn.addEventListener('click', function () {
        currentProfileId = '';
        saveProfileId('');
        renderScreen();
      });
    }

    if (recheckDbBtn) {
      recheckDbBtn.addEventListener('click', function () {
        verifyFirestore(true);
      });
    }

    // Gaveta de Fotos (Câmera vs Galeria)
    if (toggleMediaBtn && mediaDrawerEl) {
      toggleMediaBtn.addEventListener('click', function () {
        mediaDrawerEl.hidden = !mediaDrawerEl.hidden;
      });
    }

    if (closeMediaBtn && mediaDrawerEl) {
      closeMediaBtn.addEventListener('click', function () {
        mediaDrawerEl.hidden = true;
      });
    }

    async function handlePhotoSelected(inputEl) {
      const file = inputEl && inputEl.files && inputEl.files[0];
      if (!file) return;
      const profile = PROFILES[currentProfileId];
      if (!profile) {
        inputEl.value = '';
        return;
      }
      try {
        showToast('Comprimindo foto para envio...', 'success');
        const compressedDataUrl = await compressImageFile(file);
        await sendToFirestore({
          roomId: activeRoomId,
          senderId: profile.id,
          senderName: profile.name,
          type: 'image',
          mediaDataUrl: compressedDataUrl,
        });
        if (mediaDrawerEl) mediaDrawerEl.hidden = true;
        showToast('Foto enviada!', 'success');
      } catch (err) {
        showToast((err && err.message) || 'Erro ao enviar foto.', 'error');
      } finally {
        inputEl.value = '';
      }
    }

    if (cameraInputEl) {
      cameraInputEl.addEventListener('change', function () {
        handlePhotoSelected(cameraInputEl);
      });
    }

    if (galleryInputEl) {
      galleryInputEl.addEventListener('change', function () {
        handlePhotoSelected(galleryInputEl);
      });
    }

    // Gravação de Áudio (PC + Android)
    function cleanupRecording() {
      if (recTimerId) {
        clearInterval(recTimerId);
        recTimerId = null;
      }
      if (mediaStream) {
        try {
          mediaStream.getTracks().forEach(function (t) {
            t.stop();
          });
        } catch (_) {}
        mediaStream = null;
      }
      mediaRecorder = null;
      if (recordingBarEl) recordingBarEl.hidden = true;
    }

    async function stopAndSendRecordedAudio() {
      const profile = PROFILES[currentProfileId];
      if (!profile || !mediaRecorder) {
        cleanupRecording();
        return;
      }
      const durationSec = Math.max(1, recElapsedSec || Math.round((Date.now() - recStartTs) / 1000) || 1);
      const recorderRef = mediaRecorder;
      const chosenMime = recorderRef.mimeType || pickAudioRecorderMimeType() || 'audio/webm';

      if (recorderRef.state !== 'inactive') {
        await new Promise(function (resolve) {
          recorderRef.addEventListener('stop', resolve, { once: true });
          try {
            recorderRef.stop();
          } catch (_) {
            resolve();
          }
        });
      }

      const chunksSnapshot = audioChunks.slice();
      cleanupRecording();

      if (chunksSnapshot.length === 0) {
        showToast('Nenhum áudio foi captado pelo microfone.', 'error');
        return;
      }

      try {
        const blob = new Blob(chunksSnapshot, { type: chosenMime });
        const audioDataUrl = await blobToDataUrl(blob);
        if (!audioDataUrl || audioDataUrl.length > MAX_AUDIO_DATAURL_CHARS) {
          showToast('Áudio ficou longo demais para o Firestore. Tente uma gravação mais curta.', 'error');
          return;
        }
        await sendToFirestore({
          roomId: activeRoomId,
          senderId: profile.id,
          senderName: profile.name,
          type: 'audio',
          audioDataUrl: audioDataUrl,
          audioDurationSec: durationSec,
        });
        showToast('Áudio enviado!', 'success');
      } catch (err) {
        showToast((err && err.message) || 'Erro ao enviar áudio.', 'error');
      }
    }

    async function startRecording() {
      if (recordingBarEl && !recordingBarEl.hidden) return;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !global.MediaRecorder) {
        showToast('Seu navegador não permite gravação de áudio.', 'error');
        return;
      }
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = pickAudioRecorderMimeType();
        const options = { audioBitsPerSecond: 24000 };
        if (mimeType) options.mimeType = mimeType;

        try {
          mediaRecorder = new global.MediaRecorder(mediaStream, options);
        } catch (_) {
          mediaRecorder = new global.MediaRecorder(mediaStream);
        }

        audioChunks = [];
        recElapsedSec = 0;
        recStartTs = Date.now();
        if (recordingTimerEl) recordingTimerEl.textContent = '00:00';
        if (recordingStatusEl) recordingStatusEl.textContent = 'Gravando áudio...';
        if (recordingBarEl) recordingBarEl.hidden = false;
        if (mediaDrawerEl) mediaDrawerEl.hidden = true;

        mediaRecorder.ondataavailable = function (ev) {
          if (ev.data && ev.data.size > 0) {
            audioChunks.push(ev.data);
          }
        };

        // Timeslice de 250ms garante captura confiável no Android e desktop
        mediaRecorder.start(250);

        recTimerId = setInterval(function () {
          recElapsedSec = Math.max(0, Math.floor((Date.now() - recStartTs) / 1000));
          if (recordingTimerEl) recordingTimerEl.textContent = formatMmSs(recElapsedSec);
          if (recElapsedSec >= MAX_AUDIO_SECONDS) {
            stopAndSendRecordedAudio();
          }
        }, 250);
      } catch (err) {
        cleanupRecording();
        showToast('Permita o acesso ao microfone para gravar áudio.', 'error');
      }
    }

    if (recordAudioBtn) {
      recordAudioBtn.addEventListener('click', startRecording);
    }

    if (cancelAudioBtn) {
      cancelAudioBtn.addEventListener('click', function () {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
          try {
            mediaRecorder.stop();
          } catch (_) {}
        }
        audioChunks = [];
        cleanupRecording();
      });
    }

    if (sendAudioBtn) {
      sendAudioBtn.addEventListener('click', stopAndSendRecordedAudio);
    }

    // Envio de Texto
    if (composerForm) {
      composerForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const profile = PROFILES[currentProfileId];
        if (!profile || !textInputEl) return;
        const text = textInputEl.value.trim();
        if (!text) return;
        try {
          await sendToFirestore({
            roomId: activeRoomId,
            senderId: profile.id,
            senderName: profile.name,
            type: 'text',
            text: text,
          });
          textInputEl.value = '';
          textInputEl.focus();
        } catch (err) {
          showToast((err && err.message) || 'Erro ao enviar mensagem.', 'error');
        }
      });
    }

    if (closeLightboxBtn && lightboxEl) {
      closeLightboxBtn.addEventListener('click', function () {
        lightboxEl.hidden = true;
        if (lightboxImgEl) lightboxImgEl.src = '';
      });
    }
    if (lightboxEl) {
      lightboxEl.addEventListener('click', function (ev) {
        if (ev.target === lightboxEl) {
          lightboxEl.hidden = true;
          if (lightboxImgEl) lightboxImgEl.src = '';
        }
      });
    }

    if (typeof global.addEventListener === 'function') {
      global.addEventListener('portable:firebase-ready', function () {
        verifyFirestore(false);
      });
      global.addEventListener('portable:firebase-error', function () {
        verifyFirestore(false);
      });
    }

    renderScreen();
    if (getBridge()) {
      verifyFirestore(false);
    }
  }

  document.addEventListener('DOMContentLoaded', initPortableChat);
})(window);
