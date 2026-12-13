/**
 * dev_ux/kit_ux.js — Kit Limpo, Puro & Portátil de Validação, Bloqueios e Escalabilidade Multi-Sistema
 *
 * Regras:
 * 1. Caminhos 100% relativos (funciona dentro de /dev_ux/ ou importado pelas páginas principais).
 * 2. NUNCA marca automaticamente "Funcionando" ou "Com Problema" (sempre neutro até marcação manual).
 * 3. Persistência no Firestore por sistema_id (multi-sistema / Hub Central DuGeekSP) com fallback localStorage.
 * 4. Hooks estruturais (data-sistema-id, data-origem-hub, data-perfil-master) sem autenticação ativa.
 */
(function (global) {
  'use strict';

  const FALLBACK_CONFIG = {
    sistema_id: 'qgdopapai',
    nome_sistema: 'QG do Papai',
    versao_atual: 'dev 4.0.2',
    is_hub_central: false,
    hub_central_id: 'dugeeksp',
    hub_central_nome: 'DuGeekSP',
    admin_emails: ['dev.dugik@gmail.com', 'dugiksp@gmail.com'],
    master_local_id: 'papai',
    firestore: {
      collection_versionamento: 'dev_ux_versionamento',
      collection_regras: 'dev_ux_regras_bloqueio',
      collection_notas: 'dev_ux_informacoes',
    },
    paginas_dev_ux: [
      { titulo: 'Validação Dev', arquivo: './validacao_dev.html', descricao: 'Checklist técnico por sistema' },
      { titulo: 'Validação UX', arquivo: './validacao_ux.html', descricao: 'Checklist de interface e usabilidade' },
      { titulo: 'Mapa do Site', arquivo: './mapa_site.html', descricao: 'Navegação rápida entre telas' },
    ],
    paginas_principais: [
      { titulo: 'Entrada (Home)', arquivo: '../index.html', descricao: 'Login e entrada do sistema' },
      { titulo: 'Lobby do Perfil', arquivo: '../lobby.html', descricao: 'Lobby do usuário, sininho, amigos e salas' },
      { titulo: 'Admin do Papai', arquivo: '../papai.html', descricao: 'Painel Master local' },
      { titulo: 'Perfil Padronizado', arquivo: '../perfil.html', descricao: 'Perfil e Mural de Recados' },
      { titulo: 'Espaço do Integrante', arquivo: '../usuario.html', descricao: 'Espaço do integrante' },
      { titulo: 'Partida Temporária', arquivo: '../partida-temporaria.html', descricao: 'Sala temporária de partida' },
      { titulo: 'Chat Isolado', arquivo: '../chat.html', descricao: 'Atalho do módulo de chat' },
      { titulo: 'Validação Clássica', arquivo: '../validacao.html', descricao: 'Validação legada completa' },
    ],
    sistemas_registrados: [
      { sistema_id: 'qgdopapai', nome: 'QG do Papai', url_base: '../index.html' },
    ],
  };

  const FALLBACK_RULES = {
    schema_version: '1.0',
    sistema_id: 'qgdopapai',
    instrucao_ia: 'Leia este arquivo antes de qualquer alteração no sistema. Respeite os itens marcados como bloqueados.',
    categorias: [
      { id: 'paginas_telas', nome: 'Páginas/Telas', descricao: 'Páginas HTML ou fluxos protegidos.', itens: [] },
      { id: 'css_layout', nome: 'CSS/Layout', descricao: 'Arquivos de estilo e layout.', itens: [] },
      { id: 'modulos_sistemas', nome: 'Módulos/Sistemas', descricao: 'Módulos e scripts centrais.', itens: [] },
      { id: 'banco_dados', nome: 'Banco de Dados', descricao: 'Coleções e regras do banco.', itens: [] },
    ],
    updatedAt: '',
  };

  function isInsideDevUxFolder() {
    return /\/dev_ux(\/|$)/i.test(global.location.pathname || '');
  }

  function getPrefixToDevUx() {
    return isInsideDevUxFolder() ? './' : './dev_ux/';
  }

  function getPrefixToRoot() {
    return isInsideDevUxFolder() ? '../' : './';
  }

  function clone(obj) {
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return obj;
    }
  }

  function storageRead(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (!raw) return clone(fallback);
      return JSON.parse(raw);
    } catch (e) {
      return clone(fallback);
    }
  }

  function storageWrite(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // Ignora erro de quota
    }
  }

  function showDuxToast(msg) {
    let el = document.getElementById('dux-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dux-toast';
      el.className = 'dux-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, 3000);
  }

  function getContextHooks(config) {
    const body = document.body;
    const params = new URLSearchParams(global.location.search || '');
    const attrSystem = body ? body.getAttribute('data-sistema-id') : '';
    const attrOriginHub = body ? body.getAttribute('data-origem-hub') : '';
    const attrMaster = body ? body.getAttribute('data-perfil-master') : '';

    return {
      sistema_id: String(params.get('sistema_id') || attrSystem || (config && config.sistema_id) || 'qgdopapai').trim(),
      origem_hub: String(params.get('origem_hub') || attrOriginHub || '').trim(),
      perfil_master: String(attrMaster || (config && config.master_local_id) || 'papai').trim(),
      is_hub_central: Boolean(config && config.is_hub_central),
      admin_emails: Array.isArray(config && config.admin_emails) ? config.admin_emails.slice() : [],
    };
  }

  async function fetchJsonWithFallback(url, fallbackObj) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return clone(fallbackObj);
      const data = await res.json();
      return data && typeof data === 'object' ? data : clone(fallbackObj);
    } catch (e) {
      return clone(fallbackObj);
    }
  }

  async function getFirestoreBridgeOptional() {
    if (global.QGFirestoreBridge) return global.QGFirestoreBridge;
    const rootPrefix = getPrefixToRoot();
    try {
      await import(rootPrefix + 'core/js/firebase-config.js');
    } catch (e) {
      // Projeto externo sem core/js/firebase-config.js segue operando 100% em localStorage
    }
    return global.QGFirestoreBridge || null;
  }

  function buildStorageKey(prefix, systemId, extra) {
    return 'devux_v1_' + prefix + '_' + systemId + (extra ? '_' + extra : '');
  }

  async function loadSystemRecord(collectionName, docId, localKey, fallbackValue) {
    const localData = storageRead(localKey, fallbackValue);
    const bridge = await getFirestoreBridgeOptional();
    if (!bridge) return localData;
    try {
      const snap = await Promise.race([
        bridge.collection(collectionName).doc(docId).get(),
        new Promise(function (_, reject) {
          setTimeout(function () { reject(new Error('timeout')); }, 2200);
        }),
      ]);
      if (snap && snap.exists) {
        const remote = snap.data();
        if (remote && typeof remote === 'object') {
          storageWrite(localKey, remote);
          return remote;
        }
      }
    } catch (e) {
      // Fallback silencioso para cache local
    }
    return localData;
  }

  async function saveSystemRecord(collectionName, docId, localKey, payload) {
    const clean = Object.assign({}, payload, {
      updatedAt: new Date().toISOString(),
    });
    storageWrite(localKey, clean);
    const bridge = await getFirestoreBridgeOptional();
    if (!bridge) return { savedCloud: false, data: clean };
    try {
      await bridge.collection(collectionName).doc(docId).set(clean, { merge: true });
      return { savedCloud: true, data: clean };
    } catch (e) {
      return { savedCloud: false, data: clean };
    }
  }

  async function loadKnownSystemsFromCloud(config) {
    const baseList = Array.isArray(config.sistemas_registrados) ? config.sistemas_registrados.slice() : [];
    const byId = new Map(baseList.map(function (s) { return [s.sistema_id, s]; }));
    if (!byId.has(config.sistema_id)) {
      byId.set(config.sistema_id, {
        sistema_id: config.sistema_id,
        nome: config.nome_sistema || config.sistema_id,
        url_base: '../index.html',
      });
    }
    if (!config.is_hub_central) {
      return Array.from(byId.values());
    }
    const bridge = await getFirestoreBridgeOptional();
    if (bridge) {
      try {
        const snap = await bridge.collection(config.firestore.collection_versionamento).get();
        snap.forEach(function (doc) {
          const data = doc.data() || {};
          if (data.sistema_id && !byId.has(data.sistema_id)) {
            byId.set(data.sistema_id, {
              sistema_id: data.sistema_id,
              nome: data.nome_sistema || data.sistema_id,
              url_base: '',
            });
          }
        });
      } catch (e) {
        // Ignora caso offline
      }
    }
    return Array.from(byId.values());
  }

  // =========================================================================
  // Botões flutuantes no canto direito das páginas principais
  // =========================================================================
  function mountFloatingShortcuts(config) {
    if (document.getElementById('devux-floating-shortcuts')) return;
    const prefix = getPrefixToDevUx();
    const versionText = (config && config.versao_atual) || 'dev';

    const wrap = document.createElement('nav');
    wrap.id = 'devux-floating-shortcuts';
    wrap.className = 'devux-floating-shortcuts';
    wrap.setAttribute('aria-label', 'Atalhos rápidos de Mapa do Site e Versão');

    const mapLink = document.createElement('a');
    mapLink.className = 'devux-floating-shortcuts__btn';
    mapLink.href = prefix + 'mapa_site.html';
    mapLink.textContent = '🗺️ Mapa do Site';

    const verLink = document.createElement('a');
    verLink.className = 'devux-floating-shortcuts__btn devux-floating-shortcuts__btn--version';
    verLink.href = prefix + 'validacao_dev.html';
    verLink.textContent = '🏷️ Versão atual · ' + versionText;

    wrap.appendChild(mapLink);
    wrap.appendChild(verLink);
    document.body.appendChild(wrap);
  }

  // =========================================================================
  // Controlador das páginas dev_ux/validacao_dev.html e dev_ux/validacao_ux.html
  // =========================================================================
  async function initValidationPage(mode, config, rulesTemplate) {
    const ctx = getContextHooks(config);
    let activeSystemId = ctx.sistema_id;
    let activeRules = clone(rulesTemplate);
    let activeRuleCategory = (activeRules.categorias[0] && activeRules.categorias[0].id) || 'paginas_telas';
    let versionData = {
      sistema_id: activeSystemId,
      nome_sistema: config.nome_sistema || activeSystemId,
      tipo: mode,
      versao_atual: config.versao_atual || 'dev 4.0.2',
      blocos: [],
    };
    let savedNotes = { sistema_id: activeSystemId, itens: [] };

    const systemBadgeEl = document.getElementById('devux-active-system-badge');
    const systemBarEl = document.getElementById('devux-system-bar');
    const systemTabsEl = document.getElementById('devux-system-tabs');
    const accordionsContainer = document.getElementById('devux-accordions');
    const summaryTextarea = document.getElementById('devux-audit-summary');
    const vaultListEl = document.getElementById('devux-vault-list');

    const modalRules = document.getElementById('devux-rules-modal');
    const rulesCatTabsEl = document.getElementById('devux-rules-cat-tabs');
    const rulesListEl = document.getElementById('devux-rules-list');
    const ruleForm = document.getElementById('devux-rule-form');
    const ruleTargetInput = document.getElementById('devux-rule-target');
    const ruleReasonInput = document.getElementById('devux-rule-reason');

    const modalInfo = document.getElementById('devux-info-modal');
    const infoForm = document.getElementById('devux-info-form');
    const infoTitleInput = document.getElementById('devux-info-title');
    const infoTextInput = document.getElementById('devux-info-text');

    const addBlockForm = document.getElementById('devux-new-block-form');
    const addBlockTitleInput = document.getElementById('devux-new-block-title');
    const addBlockItemInput = document.getElementById('devux-new-block-item');

    function getVersionDocId(sysId) {
      return sysId + '__' + mode;
    }

    async function loadDataForSystem(sysId) {
      activeSystemId = sysId;
      if (systemBadgeEl) {
        systemBadgeEl.textContent = 'Sistema: ' + sysId + ' · ' + (config.versao_atual || '');
      }

      const verCol = config.firestore.collection_versionamento;
      const rulesCol = config.firestore.collection_regras;
      const notesCol = config.firestore.collection_notas;

      const [loadedVer, loadedRules, loadedNotes] = await Promise.all([
        loadSystemRecord(
          verCol,
          getVersionDocId(sysId),
          buildStorageKey('ver_' + mode, sysId),
          {
            sistema_id: sysId,
            nome_sistema: sysId === config.sistema_id ? config.nome_sistema : sysId,
            tipo: mode,
            versao_atual: config.versao_atual || 'dev 4.0.2',
            blocos: [],
          }
        ),
        loadSystemRecord(
          rulesCol,
          sysId,
          buildStorageKey('rules', sysId),
          Object.assign({}, clone(rulesTemplate), { sistema_id: sysId })
        ),
        loadSystemRecord(
          notesCol,
          sysId,
          buildStorageKey('notes', sysId),
          { sistema_id: sysId, itens: [] }
        ),
      ]);

      versionData = loadedVer && Array.isArray(loadedVer.blocos)
        ? loadedVer
        : { sistema_id: sysId, tipo: mode, versao_atual: config.versao_atual, blocos: [] };

      // Garantia absoluta: nunca inicializar nenhum item sem status definido como marcado automaticamente
      versionData.blocos.forEach(function (bloco) {
        if (!Array.isArray(bloco.itens)) bloco.itens = [];
        bloco.itens.forEach(function (item) {
          if (item.status !== 'ok' && item.status !== 'error') {
            item.status = 'pending';
          }
        });
      });

      activeRules = loadedRules && Array.isArray(loadedRules.categorias)
        ? loadedRules
        : Object.assign({}, clone(rulesTemplate), { sistema_id: sysId });
      savedNotes = loadedNotes && Array.isArray(loadedNotes.itens)
        ? loadedNotes
        : { sistema_id: sysId, itens: [] };

      renderSystemTabs();
      renderAccordions();
      renderVaultList();
      refreshAuditSummary();
      renderRulesModalContent();
    }

    async function persistVersionData() {
      const res = await saveSystemRecord(
        config.firestore.collection_versionamento,
        getVersionDocId(activeSystemId),
        buildStorageKey('ver_' + mode, activeSystemId),
        versionData
      );
      refreshAuditSummary();
      return res;
    }

    async function persistRules() {
      const res = await saveSystemRecord(
        config.firestore.collection_regras,
        activeSystemId,
        buildStorageKey('rules', activeSystemId),
        activeRules
      );
      refreshAuditSummary();
      return res;
    }

    async function persistVault() {
      const res = await saveSystemRecord(
        config.firestore.collection_notas,
        activeSystemId,
        buildStorageKey('notes', activeSystemId),
        savedNotes
      );
      refreshAuditSummary();
      return res;
    }

    async function renderSystemTabs() {
      if (!systemBarEl || !systemTabsEl) return;
      if (!config.is_hub_central) {
        systemBarEl.hidden = false;
        systemTabsEl.innerHTML = '';
        const span = document.createElement('span');
        span.className = 'dux-count-text';
        span.textContent = 'Modo Sistema Individual (' + activeSystemId + ')';
        systemTabsEl.appendChild(span);
        return;
      }

      const systems = await loadKnownSystemsFromCloud(config);
      systemBarEl.hidden = false;
      systemTabsEl.innerHTML = '';
      systems.forEach(function (sys) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dux-btn dux-btn--secondary dux-btn--sm' + (sys.sistema_id === activeSystemId ? ' is-current' : '');
        btn.textContent = sys.nome || sys.sistema_id;
        btn.addEventListener('click', function () {
          loadDataForSystem(sys.sistema_id);
        });
        systemTabsEl.appendChild(btn);
      });
    }

    function renderAccordions() {
      if (!accordionsContainer) return;
      accordionsContainer.innerHTML = '';

      if (!versionData.blocos || versionData.blocos.length === 0) {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'dux-card';
        emptyCard.innerHTML =
          '<p class="dux-empty">Esqueleto limpo (sem histórico antigo). Adicione blocos acima conforme novos prompts forem executados.</p>';
        accordionsContainer.appendChild(emptyCard);
        return;
      }

      versionData.blocos.forEach(function (bloco, bIdx) {
        const items = Array.isArray(bloco.itens) ? bloco.itens : [];
        const okCount = items.filter(function (i) { return i.status === 'ok'; }).length;

        const acc = document.createElement('article');
        acc.className = 'dux-accordion' + (bloco.aberta !== false ? ' is-open' : '');

        const trig = document.createElement('button');
        trig.type = 'button';
        trig.className = 'dux-accordion__trigger';
        trig.setAttribute('aria-expanded', bloco.aberta !== false ? 'true' : 'false');

        const left = document.createElement('div');
        const h3 = document.createElement('h3');
        h3.className = 'dux-accordion__title';
        h3.textContent = bloco.titulo || 'Bloco sem título';
        const sub = document.createElement('p');
        sub.className = 'dux-accordion__sub';
        sub.textContent = items.length ? 'Aguardando marcação manual' : 'Sem itens adicionados';
        left.appendChild(h3);
        left.appendChild(sub);

        const right = document.createElement('div');
        right.className = 'dux-accordion__right';
        const cnt = document.createElement('span');
        cnt.className = 'dux-count-text';
        cnt.textContent = okCount + '/' + items.length;
        right.appendChild(cnt);
        right.insertAdjacentHTML(
          'beforeend',
          '<svg class="dux-chevron" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
        );

        trig.appendChild(left);
        trig.appendChild(right);
        trig.addEventListener('click', function () {
          bloco.aberta = !(bloco.aberta !== false);
          acc.classList.toggle('is-open', bloco.aberta);
          trig.setAttribute('aria-expanded', bloco.aberta ? 'true' : 'false');
        });

        const body = document.createElement('div');
        body.className = 'dux-accordion__body';

        const list = document.createElement('div');
        list.className = 'dux-items-list';

        items.forEach(function (item, iIdx) {
          const isOk = item.status === 'ok';
          const isErr = item.status === 'error';

          const card = document.createElement('div');
          card.className = 'dux-item-card' + (isOk ? ' is-ok' : isErr ? ' is-error' : '');

          const titleP = document.createElement('p');
          titleP.className = 'dux-item-card__title';
          titleP.textContent = item.titulo || 'Item';

          const controls = document.createElement('div');
          controls.className = 'dux-status-row';

          const okLabel = document.createElement('label');
          okLabel.className = 'dux-check-btn dux-check-btn--ok' + (isOk ? ' is-active' : '');
          const okInput = document.createElement('input');
          okInput.type = 'checkbox';
          okInput.checked = isOk;
          okInput.addEventListener('change', async function () {
            item.status = okInput.checked ? 'ok' : 'pending';
            renderAccordions();
            await persistVersionData();
          });
          okLabel.appendChild(okInput);
          okLabel.appendChild(document.createTextNode('Funcionando'));

          const errLabel = document.createElement('label');
          errLabel.className = 'dux-check-btn dux-check-btn--err' + (isErr ? ' is-active' : '');
          const errInput = document.createElement('input');
          errInput.type = 'checkbox';
          errInput.checked = isErr;
          errInput.addEventListener('change', async function () {
            item.status = errInput.checked ? 'error' : 'pending';
            renderAccordions();
            await persistVersionData();
          });
          errLabel.appendChild(errInput);
          errLabel.appendChild(document.createTextNode('Não funcionando'));

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'dux-btn dux-btn--danger-outline dux-btn--sm';
          delBtn.textContent = 'Remover';
          delBtn.addEventListener('click', async function () {
            bloco.itens.splice(iIdx, 1);
            if (bloco.itens.length === 0) {
              versionData.blocos.splice(bIdx, 1);
            }
            renderAccordions();
            await persistVersionData();
          });

          controls.appendChild(okLabel);
          controls.appendChild(errLabel);
          controls.appendChild(delBtn);

          const noteInput = document.createElement('input');
          noteInput.type = 'text';
          noteInput.className = 'dux-input';
          noteInput.value = item.obs || '';
          noteInput.placeholder = 'Observação opcional deste item...';
          noteInput.addEventListener('change', async function () {
            item.obs = noteInput.value.trim();
            await persistVersionData();
          });

          card.appendChild(titleP);
          card.appendChild(controls);
          card.appendChild(noteInput);
          list.appendChild(card);
        });

        body.appendChild(list);
        acc.appendChild(trig);
        acc.appendChild(body);
        accordionsContainer.appendChild(acc);
      });
    }

    function refreshAuditSummary() {
      if (!summaryTextarea) return;
      const lines = [];
      lines.push('=== RESUMO DE AUDITORIA (' + mode.toUpperCase() + ') ===');
      lines.push('Sistema: ' + activeSystemId);
      lines.push('Versão atual: ' + (config.versao_atual || 'dev 4.0.2'));
      lines.push('Modo Hub Central: ' + (config.is_hub_central ? 'SIM (DuGeekSP)' : 'NÃO (Individual)'));
      lines.push('Gerado em: ' + new Date().toLocaleString('pt-BR'));
      lines.push('');

      const activeLocks = [];
      (activeRules.categorias || []).forEach(function (cat) {
        (cat.itens || []).forEach(function (it) {
          if (it.bloqueado !== false) {
            activeLocks.push('[' + cat.nome + '] ' + it.alvo + (it.motivo ? ' — ' + it.motivo : ''));
          }
        });
      });

      lines.push('Regras de Bloqueio Ativas (' + activeLocks.length + '):');
      if (activeLocks.length === 0) {
        lines.push('- Nenhuma trava cadastrada no momento.');
      } else {
        activeLocks.forEach(function (l) { lines.push('- ' + l); });
      }
      lines.push('');

      lines.push('Blocos / Checklists (' + (versionData.blocos || []).length + '):');
      if (!versionData.blocos || versionData.blocos.length === 0) {
        lines.push('- Esqueleto limpo pronto para próximas entregas.');
      } else {
        versionData.blocos.forEach(function (bloco) {
          lines.push('* ' + (bloco.titulo || 'Bloco'));
          (bloco.itens || []).forEach(function (item) {
            const tag = item.status === 'ok' ? '[FUNCIONANDO]' : item.status === 'error' ? '[NÃO FUNCIONANDO]' : '[PENDENTE]';
            lines.push('  - ' + tag + ' ' + item.titulo + (item.obs ? ' (Obs: ' + item.obs + ')' : ''));
          });
        });
      }
      lines.push('');

      const vaultItems = (savedNotes && savedNotes.itens) || [];
      lines.push('Informações Guardadas (' + vaultItems.length + '):');
      vaultItems.forEach(function (v) {
        lines.push('- ' + v.titulo);
      });

      summaryTextarea.value = lines.join('\n');
    }

    function renderVaultList() {
      if (!vaultListEl) return;
      vaultListEl.innerHTML = '';
      const items = (savedNotes && savedNotes.itens) || [];
      if (items.length === 0) {
        vaultListEl.innerHTML =
          '<p class="dux-empty">Nenhuma informação guardada ainda. Use o botão "Adicionar / Guardar Informação" para salvar chaves do Firebase, segredos do GitHub ou dados do FTP.</p>';
        return;
      }
      items.forEach(function (entry, idx) {
        const card = document.createElement('div');
        card.className = 'dux-vault-entry';

        const head = document.createElement('div');
        head.className = 'dux-vault-entry__head';

        const h4 = document.createElement('h4');
        h4.className = 'dux-vault-entry__title';
        h4.textContent = entry.titulo || 'Sem título';

        const actions = document.createElement('div');
        actions.className = 'dux-topbar__actions';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'dux-btn dux-btn--secondary dux-btn--sm';
        copyBtn.textContent = 'Copiar';
        copyBtn.addEventListener('click', function () {
          copyToClipboard(entry.texto || '');
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'dux-btn dux-btn--danger-outline dux-btn--sm';
        delBtn.textContent = 'Excluir';
        delBtn.addEventListener('click', async function () {
          savedNotes.itens.splice(idx, 1);
          renderVaultList();
          await persistVault();
          showDuxToast('Informação removida.');
        });

        actions.appendChild(copyBtn);
        actions.appendChild(delBtn);
        head.appendChild(h4);
        head.appendChild(actions);

        const body = document.createElement('pre');
        body.className = 'dux-vault-entry__body';
        body.textContent = entry.texto || '';

        card.appendChild(head);
        card.appendChild(body);
        vaultListEl.appendChild(card);
      });
    }

    function renderRulesModalContent() {
      if (!rulesCatTabsEl || !rulesListEl) return;
      const cats = activeRules.categorias || [];
      rulesCatTabsEl.innerHTML = '';
      cats.forEach(function (cat) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dux-btn dux-btn--secondary dux-btn--sm' + (cat.id === activeRuleCategory ? ' is-current' : '');
        btn.textContent = cat.nome + ' (' + (cat.itens ? cat.itens.length : 0) + ')';
        btn.addEventListener('click', function () {
          activeRuleCategory = cat.id;
          renderRulesModalContent();
        });
        rulesCatTabsEl.appendChild(btn);
      });

      const currentCat = cats.find(function (c) { return c.id === activeRuleCategory; }) || cats[0];
      rulesListEl.innerHTML = '';
      if (!currentCat || !currentCat.itens || currentCat.itens.length === 0) {
        rulesListEl.innerHTML =
          '<p class="dux-empty">Nenhuma regra cadastrada nesta categoria. Adicione abaixo para salvar automaticamente.</p>';
        return;
      }

      currentCat.itens.forEach(function (rule, idx) {
        const row = document.createElement('div');
        row.className = 'dux-rule-row' + (rule.bloqueado !== false ? ' is-blocked' : '');

        const info = document.createElement('div');
        const target = document.createElement('div');
        target.className = 'dux-rule-row__target';
        target.textContent = (rule.bloqueado !== false ? '🔒 ' : '🔓 ') + rule.alvo;
        const reason = document.createElement('div');
        reason.className = 'dux-rule-row__reason';
        reason.textContent = rule.motivo || 'Sem observação';
        info.appendChild(target);
        info.appendChild(reason);

        const btns = document.createElement('div');
        btns.className = 'dux-topbar__actions';

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'dux-btn dux-btn--secondary dux-btn--sm';
        toggleBtn.textContent = rule.bloqueado !== false ? 'Liberar' : 'Bloquear';
        toggleBtn.addEventListener('click', async function () {
          rule.bloqueado = !(rule.bloqueado !== false);
          renderRulesModalContent();
          await persistRules();
          showDuxToast('Regra atualizada e salva automaticamente.');
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'dux-btn dux-btn--danger-outline dux-btn--sm';
        delBtn.textContent = 'Excluir';
        delBtn.addEventListener('click', async function () {
          currentCat.itens.splice(idx, 1);
          renderRulesModalContent();
          await persistRules();
          showDuxToast('Regra removida.');
        });

        btns.appendChild(toggleBtn);
        btns.appendChild(delBtn);
        row.appendChild(info);
        row.appendChild(btns);
        rulesListEl.appendChild(row);
      });
    }

    async function copyToClipboard(text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        try {
          await navigator.clipboard.writeText(text);
          showDuxToast('Copiado para a área de transferência!');
          return true;
        } catch (e) {
          // Segue fallback
        }
      }
      const tmp = document.createElement('textarea');
      tmp.value = text;
      document.body.appendChild(tmp);
      tmp.select();
      try {
        document.execCommand('copy');
        showDuxToast('Copiado!');
      } catch (e) {
        showDuxToast('Selecione e copie manualmente.');
      }
      document.body.removeChild(tmp);
      return false;
    }

    // Bind sanfona permanente "Informações Importantes & Arquitetura Futura de Permissões"
    document.querySelectorAll('[data-dux-static-accordion]').forEach(function (acc) {
      const btn = acc.querySelector('.dux-accordion__trigger');
      if (!btn) return;
      btn.addEventListener('click', function () {
        const open = !acc.classList.contains('is-open');
        acc.classList.toggle('is-open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });

    if (addBlockForm) {
      addBlockForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const blockTitle = (addBlockTitleInput && addBlockTitleInput.value.trim()) || '';
        const itemTitle = (addBlockItemInput && addBlockItemInput.value.trim()) || '';
        if (!blockTitle || !itemTitle) return;

        let existing = (versionData.blocos || []).find(function (b) {
          return String(b.titulo || '').toLowerCase() === blockTitle.toLowerCase();
        });
        if (!existing) {
          existing = {
            id: 'blk_' + Date.now(),
            titulo: blockTitle,
            aberta: true,
            itens: [],
          };
          versionData.blocos.unshift(existing);
        }
        existing.itens.push({
          id: 'itm_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          titulo: itemTitle,
          status: 'pending',
          obs: '',
        });
        if (addBlockItemInput) addBlockItemInput.value = '';
        renderAccordions();
        await persistVersionData();
        showDuxToast('Item adicionado (neutro para validação manual).');
      });
    }

    const btnRefreshSummary = document.getElementById('btn-dux-refresh-summary');
    if (btnRefreshSummary) {
      btnRefreshSummary.addEventListener('click', function () {
        refreshAuditSummary();
        showDuxToast('Resumo de auditoria atualizado!');
      });
    }

    const btnCopySummary = document.getElementById('btn-dux-copy-summary');
    if (btnCopySummary) {
      btnCopySummary.addEventListener('click', function () {
        refreshAuditSummary();
        copyToClipboard(summaryTextarea ? summaryTextarea.value : '');
      });
    }

    const btnOpenInfo = document.getElementById('btn-dux-open-info');
    if (btnOpenInfo && modalInfo) {
      btnOpenInfo.addEventListener('click', function () {
        modalInfo.hidden = false;
        if (infoTitleInput) infoTitleInput.focus();
      });
    }

    document.querySelectorAll('[data-close-info-modal]').forEach(function (el) {
      el.addEventListener('click', function () {
        if (modalInfo) modalInfo.hidden = true;
      });
    });

    if (infoForm) {
      infoForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const titulo = (infoTitleInput && infoTitleInput.value.trim()) || '';
        const texto = (infoTextInput && infoTextInput.value.trim()) || '';
        if (!titulo || !texto) return;
        savedNotes.itens.unshift({
          id: 'info_' + Date.now(),
          titulo: titulo,
          texto: texto,
          createdAt: new Date().toISOString(),
        });
        if (infoTitleInput) infoTitleInput.value = '';
        if (infoTextInput) infoTextInput.value = '';
        if (modalInfo) modalInfo.hidden = true;
        renderVaultList();
        await persistVault();
        showDuxToast('Informação guardada com sucesso!');
      });
    }

    const btnOpenRules = document.getElementById('btn-dux-open-rules');
    if (btnOpenRules && modalRules) {
      btnOpenRules.addEventListener('click', function () {
        renderRulesModalContent();
        modalRules.hidden = false;
      });
    }

    document.querySelectorAll('[data-close-rules-modal]').forEach(function (el) {
      el.addEventListener('click', function () {
        if (modalRules) modalRules.hidden = true;
      });
    });

    if (ruleForm) {
      ruleForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        const target = (ruleTargetInput && ruleTargetInput.value.trim()) || '';
        const reason = (ruleReasonInput && ruleReasonInput.value.trim()) || '';
        if (!target) return;
        const cat = (activeRules.categorias || []).find(function (c) { return c.id === activeRuleCategory; });
        if (!cat) return;
        if (!Array.isArray(cat.itens)) cat.itens = [];
        cat.itens.push({
          id: 'regra_' + Date.now(),
          alvo: target,
          motivo: reason,
          bloqueado: true,
          criadoEm: new Date().toISOString(),
        });
        if (ruleTargetInput) ruleTargetInput.value = '';
        if (ruleReasonInput) ruleReasonInput.value = '';
        renderRulesModalContent();
        await persistRules();
        showDuxToast('Regra de bloqueio salva automaticamente!');
      });
    }

    const btnDownloadRules = document.getElementById('btn-dux-download-rules');
    if (btnDownloadRules) {
      btnDownloadRules.addEventListener('click', function () {
        const content = JSON.stringify(activeRules, null, 2);
        const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'regras_bloqueio.json';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        showDuxToast('Arquivo regras_bloqueio.json baixado!');
      });
    }

    await loadDataForSystem(activeSystemId);
  }

  // =========================================================================
  // Controlador da página dev_ux/mapa_site.html
  // =========================================================================
  function initSiteMapPage(config) {
    let viewMode = 'sistema';
    const toggleBtn = document.getElementById('btn-dux-map-toggle');
    const modeTitleEl = document.getElementById('dux-map-mode-title');
    const gridEl = document.getElementById('dux-map-grid');

    function renderGrid() {
      if (!gridEl) return;
      const isUx = viewMode === 'dev_ux';
      const list = isUx ? config.paginas_dev_ux || [] : config.paginas_principais || [];
      if (modeTitleEl) {
        modeTitleEl.textContent = isUx
          ? 'Páginas do Kit dev_ux/ (Ferramentas de Validação & Regras)'
          : 'Páginas Principais do Sistema (public_html / raiz)';
      }
      if (toggleBtn) {
        toggleBtn.textContent = isUx
          ? '🔄 Alternar para Páginas do Sistema (public_html)'
          : '🔄 Alternar para Páginas do dev_ux/';
      }

      gridEl.innerHTML = '';
      list.forEach(function (item) {
        const card = document.createElement('a');
        card.className = 'dux-map-card';
        card.href = item.arquivo;

        const top = document.createElement('div');
        const h3 = document.createElement('h3');
        h3.className = 'dux-map-card__title';
        h3.textContent = item.titulo;
        const pathSpan = document.createElement('span');
        pathSpan.className = 'dux-map-card__path';
        pathSpan.textContent = item.arquivo;
        top.appendChild(h3);
        top.appendChild(pathSpan);

        const desc = document.createElement('p');
        desc.className = 'dux-map-card__desc';
        desc.textContent = item.descricao || '';

        card.appendChild(top);
        card.appendChild(desc);
        gridEl.appendChild(card);
      });
    }

    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        viewMode = viewMode === 'sistema' ? 'dev_ux' : 'sistema';
        renderGrid();
      });
    }

    renderGrid();
  }

  // =========================================================================
  // Boot Automático
  // =========================================================================
  async function boot() {
    const prefix = getPrefixToDevUx();
    const [config, rulesTemplate] = await Promise.all([
      fetchJsonWithFallback(prefix + 'config_projeto.json', FALLBACK_CONFIG),
      fetchJsonWithFallback(prefix + 'regras_bloqueio.json', FALLBACK_RULES),
    ]);

    const pageType = document.body ? document.body.getAttribute('data-devux-page') : '';

    global.DevUXKit = {
      getConfig: function () { return clone(config); },
      getContext: function () { return getContextHooks(config); },
      getRulesTemplate: function () { return clone(rulesTemplate); },
    };

    if (pageType === 'validacao-dev') {
      await initValidationPage('dev', config, rulesTemplate);
    } else if (pageType === 'validacao-ux') {
      await initValidationPage('ux', config, rulesTemplate);
    } else if (pageType === 'mapa-site') {
      initSiteMapPage(config);
    } else {
      mountFloatingShortcuts(config);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
