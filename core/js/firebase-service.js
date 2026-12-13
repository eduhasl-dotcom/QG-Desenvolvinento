/**
 * QG do Papai — Camada de Serviço do Hub Central (Build dev 4.0.1)
 *
 * Sincronização em tempo real com Firebase Firestore (projeto qgdopapai-com-br)
 * via window.QGFirestoreBridge, com cache imediato e fallback offline em localStorage.
 * Nunca grava mídia pesada/Base64 no Firestore (apenas URLs relativas e metadados).
 */

(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    CONFIG: 'qgdopapai_v2_config',
    USERS: 'qgdopapai_v2_usuarios',
    HUB_USERS: 'qgdopapai_v2_hub_usuarios',
    HUB_FRIENDSHIPS: 'qgdopapai_v2_hub_amizades',
    HUB_NOTIFICATIONS: 'qgdopapai_v2_hub_notificacoes',
    HUB_TEMP_MATCHES: 'qgdopapai_v2_hub_partidas_temp',
    HUB_PROFILE_NOTES: 'qgdopapai_v2_hub_perfil_recados',
    DEFAULT_GALLERY: 'qgdopapai_v2_galeria_padrao',
    ALERTS: 'qgdopapai_v2_alertas',
    PRESENCE: 'qgdopapai_v2_presenca',
    INVITES: 'qgdopapai_v2_convites',
    CHAT_ROOMS: 'qgdopapai_v2_salas_chat',
    CHAT_MESSAGES: 'qgdopapai_v2_mensagens_chat',
    STICKERS: 'qgdopapai_v2_figurinhas_emojis',
    MEDIA_LIBRARY: 'qgdopapai_v2_galeria_midias',
    VALIDATION: 'qgdopapai_v2_logs_validacao',
    RANKS: 'qgdopapai_v2_patentes',
    PREVIEW_CACHE: 'qgdopapai_v2_preview_cache',
    CUSTOM_COLLECTION_PREFIX: 'qgdopapai_v2_col_',
  };

  const LATEST_DEV_SUBVERSION = '4.0.2';
  const BUILD_VERSION = 'dev ' + LATEST_DEV_SUBVERSION;
  const SESSION_UID_KEY = 'qgdopapai_v2_session_uid';
  const PRESENCE_TTL_MS = 60000;
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
  const DEFAULT_TEMP_ROOM_INACTIVITY_MS = 2 * 60 * 60 * 1000;
  const TEMP_MATCH_INACTIVITY_MS = 30 * 60 * 1000;

  const FIRESTORE_COLLECTIONS = {
    CONFIG: 'qg_config',
    USERS: 'usuarios',
    HUB_USERS: 'hub_usuarios',
    HUB_FRIENDSHIPS: 'hub_amizades',
    HUB_NOTIFICATIONS: 'hub_notificacoes',
    HUB_TEMP_MATCHES: 'hub_partidas_temp',
    HUB_PROFILE_NOTES: 'hub_perfil_recados',
    RANKS: 'patentes',
    DEFAULT_GALLERY: 'galeria_padrao',
    ALERTS: 'alertas_qg',
    PRESENCE: 'presenca_online',
    INVITES: 'convites',
    CHAT_ROOMS: 'salas_chat',
    CHAT_MESSAGES: 'mensagens_chat',
    STICKERS: 'figurinhas_emojis',
    MEDIA_LIBRARY: 'galeria_midias',
    VALIDATION_LOGS: 'logs_validacao',
    LOGS: 'logs',
  };

  // Lista completa das 10 permissões granulares do sistema
  const PERMISSIONS_CATALOG = [
    { key: 'chat', label: 'Acessar Chat' },
    { key: 'jogos', label: 'Acessar Jogos' },
    { key: 'createRooms', label: 'Criar Salas Públicas e Privadas' },
    { key: 'inviteUsers', label: 'Convidar Novos Usuários para o QG' },
    { key: 'approvePending', label: 'Aprovar Cadastros Pendentes (como Responsável)' },
    { key: 'configBrawlPassword', label: 'Configurar Senha de Convite Brawl Stars (4 dígitos)' },
    { key: 'toggleMeet', label: 'Ativar / Desativar Botão "Papai tá ON no Google Meet"' },
    { key: 'editMission', label: 'Editar Missão / Aviso do Dia no Lobby' },
    { key: 'moderateChat', label: 'Moderar / Visualizar Histórico de Chats' },
    { key: 'manageGallery', label: 'Gerenciar Galeria de Avatares Padrão' },
  ];

  function getBuiltinDefaultPermissionsForRank(rank) {
    if (rank === 'General') {
      return {
        chat: true,
        jogos: true,
        createRooms: true,
        inviteUsers: true,
        approvePending: true,
        configBrawlPassword: true,
        toggleMeet: true,
        editMission: true,
        moderateChat: true,
        manageGallery: true,
        meet: true,
        adminMaster: true,
      };
    }
    if (rank === 'Coronel') {
      return {
        chat: true,
        jogos: true,
        createRooms: true,
        inviteUsers: true,
        approvePending: true,
        configBrawlPassword: true,
        toggleMeet: true,
        editMission: true,
        moderateChat: false,
        manageGallery: false,
        meet: true,
        adminMaster: false,
      };
    }
    if (rank === 'Tenente' || rank === 'Capitão') {
      return {
        chat: true,
        jogos: true,
        createRooms: true,
        inviteUsers: true,
        approvePending: false,
        configBrawlPassword: true,
        toggleMeet: false,
        editMission: false,
        moderateChat: false,
        manageGallery: false,
        meet: true,
        adminMaster: false,
      };
    }
    if (rank === 'Soldado') {
      return {
        chat: true,
        jogos: true,
        createRooms: false,
        inviteUsers: false,
        approvePending: false,
        configBrawlPassword: false,
        toggleMeet: false,
        editMission: false,
        moderateChat: false,
        manageGallery: false,
        meet: true,
        adminMaster: false,
      };
    }
    // Recruta ou outras patentes iniciais
    return {
      chat: true,
      jogos: true,
      createRooms: false,
      inviteUsers: false,
      approvePending: false,
      configBrawlPassword: false,
      toggleMeet: false,
      editMission: false,
      moderateChat: false,
      manageGallery: false,
      meet: true,
      adminMaster: false,
    };
  }

  const RANKS = [
    {
      id: 'General',
      label: 'General',
      order: 1,
      scope: 'papai',
      isSystem: true,
      permissions: getBuiltinDefaultPermissionsForRank('General'),
    },
    {
      id: 'Tenente',
      label: 'Tenente',
      order: 2,
      scope: 'filhos',
      isSystem: true,
      permissions: getBuiltinDefaultPermissionsForRank('Tenente'),
    },
    {
      id: 'Capitão',
      label: 'Capitão',
      order: 3,
      scope: 'filhos',
      isSystem: true,
      permissions: getBuiltinDefaultPermissionsForRank('Capitão'),
    },
    {
      id: 'Soldado',
      label: 'Soldado',
      order: 4,
      scope: 'outros',
      isSystem: true,
      permissions: getBuiltinDefaultPermissionsForRank('Soldado'),
    },
    {
      id: 'Recruta',
      label: 'Recruta',
      order: 5,
      scope: 'outros',
      isSystem: true,
      permissions: getBuiltinDefaultPermissionsForRank('Recruta'),
    },
  ];

  function normalizeRankPermissions(rankId, rawPerms) {
    const base = getBuiltinDefaultPermissionsForRank(rankId);
    const out = {};
    PERMISSIONS_CATALOG.forEach(function (perm) {
      if (rawPerms && Object.prototype.hasOwnProperty.call(rawPerms, perm.key)) {
        out[perm.key] = Boolean(rawPerms[perm.key]);
      } else {
        out[perm.key] = Boolean(base[perm.key]);
      }
    });
    out.meet = true;
    out.adminMaster = rankId === 'General';
    return out;
  }

  function normalizeRankDefinition(rankDef, fallbackOrder) {
    const id = String((rankDef && (rankDef.id || rankDef.label)) || 'Recruta').trim();
    const label = String((rankDef && (rankDef.label || rankDef.id)) || id).trim();
    return {
      id: id,
      label: label,
      order: Number(rankDef && rankDef.order) || fallbackOrder || 50,
      scope: (rankDef && rankDef.scope) || (id === 'General' ? 'papai' : 'outros'),
      isSystem: Boolean(rankDef && rankDef.isSystem),
      permissions: normalizeRankPermissions(id, rankDef && rankDef.permissions),
    };
  }

  function mergeRanksWithDefaults(savedList) {
    const saved = Array.isArray(savedList) ? savedList : [];
    const byId = new Map();
    saved.forEach(function (entry, idx) {
      const norm = normalizeRankDefinition(entry, 10 + idx);
      byId.set(norm.id, norm);
    });
    const merged = RANKS.map(function (def) {
      const existing = byId.get(def.id);
      if (!existing) return normalizeRankDefinition(def, def.order);
      return normalizeRankDefinition(
        Object.assign({}, def, existing, {
          id: def.id,
          label: existing.label || def.label,
          order: def.order,
          isSystem: true,
        }),
        def.order
      );
    });
    byId.forEach(function (entry, id) {
      if (!RANKS.some(function (def) { return def.id === id; })) {
        merged.push(entry);
      }
    });
    merged.sort(function (a, b) {
      if (a.order !== b.order) return a.order - b.order;
      return String(a.label).localeCompare(String(b.label), 'pt-BR');
    });
    return merged;
  }

  function getSavedRanksSync() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEYS.RANKS);
      if (!raw) return mergeRanksWithDefaults([]);
      return mergeRanksWithDefaults(JSON.parse(raw));
    } catch (err) {
      return mergeRanksWithDefaults([]);
    }
  }

  function getDefaultPermissionsForRank(rank) {
    const list = getSavedRanksSync();
    const found = list.find(function (r) {
      return r.id === rank || r.label === rank;
    });
    if (found && found.permissions) {
      return clone(found.permissions);
    }
    return getBuiltinDefaultPermissionsForRank(rank);
  }

  function computePermissionExceptions(rankPerms, userPerms) {
    const exceptions = {};
    PERMISSIONS_CATALOG.forEach(function (perm) {
      const k = perm.key;
      const rankVal = Boolean(rankPerms && rankPerms[k]);
      const userVal = Boolean(userPerms && userPerms[k]);
      if (userVal !== rankVal) {
        exceptions[k] = userVal;
      }
    });
    return exceptions;
  }

  const MODULE_STAGE_OPTIONS = [
    'Ideia futura',
    'Em desenvolvimento',
    'Pronto para ativar',
    'Em validação',
    'Ativo no QG',
  ];

  const DEV_MODULES_CATALOG = [
    {
      key: 'jogos',
      label: 'Jogos',
      icon: '🎮',
      sub: 'Diversão e partidas da família',
      defaultStage: 'Em desenvolvimento',
      adminDesc: 'Área de jogos da família e integração futura com jogos.qgdopapai.com.br.',
      userDesc:
        'Em breve no QG! O módulo Jogos será o espaço oficial para partidas, desafios e diversão segura da família.',
      validationSubGroup: 'v2_modulos_qg',
      validationItemId: 'v2_1_mod_jogos',
      href: './modulos/jogos/',
    },
    {
      key: 'financeiro',
      label: 'Financeiro',
      icon: '💰',
      sub: 'Mesada e controle financeiro',
      defaultStage: 'Ideia futura',
      adminDesc: 'Controle de mesada, cofrinho, metas e recompensas educativas.',
      userDesc:
        'Em breve no QG! Aqui você vai acompanhar sua mesada, cofrinho e conquistas combinadas com o Papai.',
      validationSubGroup: 'v2_modulos_qg',
      validationItemId: 'v2_1_mod_financeiro',
      href: './modulos/financeiro/',
    },
    {
      key: 'atividadesEscolares',
      label: 'Atividades Escolares',
      icon: '📚',
      sub: 'Lição de casa e estudos',
      defaultStage: 'Em desenvolvimento',
      adminDesc: 'Organização de lições de casa, provas, matérias e lembretes escolares.',
      userDesc:
        'Em breve no QG! Este espaço vai ajudar a organizar lições de casa, provas e estudos de um jeito simples.',
      validationSubGroup: 'v2_modulos_qg',
      validationItemId: 'v2_1_mod_atividades',
      href: './modulos/licao-de-casa/',
    },
    {
      key: 'tarefasDiarias',
      label: 'Tarefas Diárias',
      icon: '✅',
      sub: 'Missões e tarefas do dia',
      defaultStage: 'Em desenvolvimento',
      adminDesc: 'Checklist diário de tarefas de casa e missões combinadas com o Papai.',
      userDesc:
        'Em breve no QG! Aqui ficarão as suas missões e tarefas diárias para marcar conforme for concluindo.',
      validationSubGroup: 'v2_modulos_qg',
      validationItemId: 'v2_1_mod_tarefas',
      href: './modulos/tarefas/',
    },
    {
      key: 'rotinas',
      label: 'Rotinas',
      icon: '⏰',
      sub: 'Horários e hábitos da família',
      defaultStage: 'Ideia futura',
      adminDesc: 'Quadros de horários da manhã, tarde, estudos e hora de dormir.',
      userDesc:
        'Em breve no QG! O módulo Rotinas vai mostrar os horários combinados do dia e bons hábitos da família.',
      validationSubGroup: 'v2_modulos_qg',
      validationItemId: 'v2_1_mod_rotinas',
      href: './modulos/tarefas/',
    },
  ];

  const DEFAULT_CONFIG = {
    id: 'global',
    version: BUILD_VERSION,
    papaiOnlineStatus: 'online',
    meetActive: true,
    meetUrl: 'https://meet.google.com/new',
    developerMode: false,
    officialModules: {
      jogos: false,
      financeiro: false,
      atividadesEscolares: false,
      tarefasDiarias: false,
      rotinas: false,
    },
    moduleStages: {
      jogos: 'Em desenvolvimento',
      financeiro: 'Ideia futura',
      atividadesEscolares: 'Em desenvolvimento',
      tarefasDiarias: 'Em desenvolvimento',
      rotinas: 'Ideia futura',
    },
    dailyMission: 'Espalhar alegria, ajudar em casa e jogar uma partida juntos mais tarde!',
    familySeal: 'Clã Unido & Forte',
    familyMessage:
      'Este QG foi criado com muito amor pelo Papai para estarmos sempre pertinho — conversando, brincando e torcendo um pelo outro todos os dias.',
    familyPhotoUrl: '',
    brawlInviters: ['Ravenna', 'Miguel', 'Eduardo'],
    updatedAt: new Date().toISOString(),
  };

  // Sistema inicia APENAS com o usuário Papai (General, senha 123).
  const DEFAULT_USERS = [
    {
      id: 'papai',
      profileKind: 'papai',
      username: 'papai',
      displayName: 'Papai',
      sex: 'Masculino',
      rank: 'General',
      password: '123',
      brawlPassword: '2026',
      avatarUrl: '',
      avatarEmoji: '🧔',
      isResponsible: false,
      responsibleFor: '',
      approvalStatus: 'approved',
      invitedBy: '',
      brawlInviterName: '',
      signupOrigin: 'system',
      inviteId: '',
      personalPhotos: [],
      permissions: getDefaultPermissionsForRank('General'),
      createdAt: '2026-01-01T10:00:00.000Z',
    },
  ];

  // =========================================================================
  // Base Mínima de Perfis e Permissões do Hub (Etapa 1 — dev 3.6.3)
  // =========================================================================
  const HUB_USER_TYPES = ['master', 'filho', 'familia', 'brawl', 'comum'];

  function inferHubUserType(user) {
    if (user && HUB_USER_TYPES.indexOf(user.tipoUsuario) !== -1) {
      return user.tipoUsuario;
    }
    if (!user) return 'comum';
    if (user.id === 'papai' || user.profileKind === 'papai' || user.rank === 'General') {
      return 'master';
    }
    if (user.id === 'miguel' || user.id === 'sophia' || user.profileKind === 'miguel' || user.profileKind === 'sophia') {
      return 'filho';
    }
    if (user.signupOrigin === 'brawl_stars' || user.brawlInviterName) {
      return 'brawl';
    }
    if (
      user.isResponsible ||
      user.rank === 'Coronel' ||
      user.rank === 'Tenente' ||
      user.rank === 'Capitão'
    ) {
      return 'familia';
    }
    return 'comum';
  }

  function buildDefaultHubPermissions(tipoUsuario, legacyPerms) {
    const tipo = HUB_USER_TYPES.indexOf(tipoUsuario) !== -1 ? tipoUsuario : 'comum';
    const perms = legacyPerms && typeof legacyPerms === 'object' ? legacyPerms : {};
    if (tipo === 'master') {
      return {
        acessoTotalMaster: true,
        verChats: true,
        verJogos: true,
        verAmigos: true,
        verAtividadeCasa: true,
        verFinanceiro: true,
        criarSalaFixa: true,
        criarSalaTemporaria: true,
      };
    }
    if (tipo === 'filho') {
      return {
        acessoTotalMaster: false,
        verChats: perms.chat !== false,
        verJogos: perms.jogos !== false,
        verAmigos: true,
        verAtividadeCasa: true,
        verFinanceiro: true,
        criarSalaFixa: false,
        criarSalaTemporaria: perms.createRooms !== false,
      };
    }
    if (tipo === 'familia') {
      return {
        acessoTotalMaster: false,
        verChats: perms.chat !== false,
        verJogos: perms.jogos !== false,
        verAmigos: true,
        verAtividadeCasa: false,
        verFinanceiro: false,
        criarSalaFixa: false,
        criarSalaTemporaria: Boolean(perms.createRooms),
      };
    }
    if (tipo === 'brawl') {
      return {
        acessoTotalMaster: false,
        verChats: perms.chat !== false,
        verJogos: perms.jogos !== false,
        verAmigos: true,
        verAtividadeCasa: false,
        verFinanceiro: false,
        criarSalaFixa: false,
        criarSalaTemporaria: false,
      };
    }
    return {
      acessoTotalMaster: false,
      verChats: perms.chat !== false,
      verJogos: perms.jogos !== false,
      verAmigos: true,
      verAtividadeCasa: false,
      verFinanceiro: false,
      criarSalaFixa: false,
      criarSalaTemporaria: Boolean(perms.createRooms),
    };
  }

  const DEFAULT_HUB_USERS = [
    {
      id: 'papai',
      nome: 'Papai',
      username: 'papai',
      avatar: '🧔',
      avatarUrl: '',
      bio: 'Comandante do QG da Família ❤️',
      jogosFavoritos: ['Brawl Stars', 'Quem Sou Eu'],
      pontuacao: 0,
      online: false,
      ultimoAcessoMs: 0,
      tipoUsuario: 'master',
      permissoes: buildDefaultHubPermissions('master'),
      createdAt: '2026-01-01T10:00:00.000Z',
    },
    {
      id: 'miguel',
      nome: 'Miguel',
      username: 'miguel',
      avatar: '👦',
      avatarUrl: '',
      bio: 'Pronto para jogar e conversar com a família no QG!',
      jogosFavoritos: ['Brawl Stars', 'Quem Sou Eu'],
      pontuacao: 0,
      online: false,
      ultimoAcessoMs: 0,
      tipoUsuario: 'filho',
      permissoes: buildDefaultHubPermissions('filho'),
      createdAt: '2026-01-01T10:05:00.000Z',
    },
    {
      id: 'sophia',
      nome: 'Sophia',
      username: 'sophia',
      avatar: '👧',
      avatarUrl: '',
      bio: 'Adoro jogos, figurinhas e conversar no QG!',
      jogosFavoritos: ['Brawl Stars', 'Quem Sou Eu'],
      pontuacao: 0,
      online: false,
      ultimoAcessoMs: 0,
      tipoUsuario: 'filho',
      permissoes: buildDefaultHubPermissions('filho'),
      createdAt: '2026-01-01T10:10:00.000Z',
    },
  ];

  function normalizeHubUser(raw, existingOptional) {
    const base = existingOptional && typeof existingOptional === 'object' ? existingOptional : {};
    const src = raw && typeof raw === 'object' ? raw : {};
    const combined = Object.assign({}, base, src);
    const tipo = inferHubUserType(combined);
    const defaultPerms = buildDefaultHubPermissions(tipo, combined.permissions);
    const mergedPerms = Object.assign({}, defaultPerms, combined.permissoes || {});
    if (tipo === 'master') {
      mergedPerms.acessoTotalMaster = true;
    }

    const rawAvatarUrl = String(combined.avatarUrl || '').trim();
    const safeAvatarUrl = rawAvatarUrl.indexOf('data:') === 0 && rawAvatarUrl.length > 256 ? '' : rawAvatarUrl;
    const defaultEmoji =
      tipo === 'master'
        ? '🧔'
        : combined.id === 'sophia' || combined.sex === 'Feminino'
        ? '👧'
        : combined.id === 'miguel' || combined.sex === 'Masculino'
        ? '👦'
        : tipo === 'brawl'
        ? '⭐'
        : '👤';

    const jogosFav = Array.isArray(combined.jogosFavoritos)
      ? combined.jogosFavoritos.map(function (g) { return String(g || '').trim(); }).filter(Boolean).slice(0, 8)
      : ['Brawl Stars'];

    return {
      id: String(combined.id || generateId('hub')),
      nome: String(combined.nome || combined.displayName || combined.username || 'Integrante').trim(),
      username: String(combined.username || combined.id || 'usuario').trim(),
      avatar: String(combined.avatar || combined.avatarEmoji || defaultEmoji).trim() || defaultEmoji,
      avatarUrl: safeAvatarUrl,
      bio: String(combined.bio || '').trim().slice(0, 180),
      jogosFavoritos: jogosFav.length ? jogosFav : ['Brawl Stars'],
      pontuacao: Number(combined.pontuacao) || 0,
      online: Boolean(combined.online),
      ultimoAcessoMs: Number(combined.ultimoAcessoMs) || 0,
      tipoUsuario: tipo,
      permissoes: mergedPerms,
      createdAt: combined.createdAt || new Date().toISOString(),
      updatedAt: combined.updatedAt || new Date().toISOString(),
    };
  }

  function mergeHubUsersWithDefaults(rawList, legacyUsersOptional) {
    const byId = new Map();
    DEFAULT_HUB_USERS.forEach(function (def) {
      byId.set(def.id, normalizeHubUser(def));
    });
    if (Array.isArray(rawList)) {
      rawList.filter(Boolean).forEach(function (item) {
        const existing = byId.get(item.id);
        byId.set(item.id, normalizeHubUser(item, existing));
      });
    }
    if (Array.isArray(legacyUsersOptional)) {
      legacyUsersOptional.filter(Boolean).forEach(function (legacy) {
        if (!legacy || !legacy.id || legacy.approvalStatus === 'pending') return;
        const existing = byId.get(legacy.id) || {};
        byId.set(
          legacy.id,
          normalizeHubUser(
            {
              id: legacy.id,
              nome: legacy.displayName || legacy.username,
              username: legacy.username,
              sex: legacy.sex,
              rank: legacy.rank,
              profileKind: legacy.profileKind,
              signupOrigin: legacy.signupOrigin,
              brawlInviterName: legacy.brawlInviterName,
              isResponsible: legacy.isResponsible,
              avatarEmoji: legacy.avatarEmoji,
              avatarUrl: legacy.avatarUrl,
              permissions: legacy.permissions,
              bio: existing.bio,
              jogosFavoritos: existing.jogosFavoritos,
              pontuacao: existing.pontuacao,
              online: existing.online,
              ultimoAcessoMs: existing.ultimoAcessoMs,
              tipoUsuario: existing.tipoUsuario,
              permissoes: existing.permissoes,
            },
            existing
          )
        );
      });
    }
    return Array.from(byId.values());
  }

  function getFriendshipDocId(uidA, uidB) {
    return [String(uidA || '').trim(), String(uidB || '').trim()].sort().join('__');
  }

  const DEFAULT_GALLERY = [];

  const DEFAULT_CHAT_ROOMS = [
    {
      id: 'sala_familia',
      slug: 'familia',
      tipoSala: 'fixa',
      isFixed: true,
      isSystemDefault: true,
      isPrivate: false,
      isActive: false,
      status: 'active',
      defaultName: 'Família',
      participants: ['papai', 'miguel', 'sophia'],
      participantsLabel: 'Papai, Miguel e Sophia',
      visibleTo: ['papai', 'miguel', 'sophia'],
      invitedUserIds: [],
      pendingInviteUserIds: [],
      approvedVisitorIds: [],
      joinRequests: [],
      activeMembers: [],
      emptySince: null,
      tempInactivityMs: 0,
      lastActivityAtMs: 0,
      lastMessageAtMs: 0,
      lastMessageText: '',
      lastMessageSenderName: '',
      expiresAtMs: null,
      expiredAt: null,
      endedAt: null,
      endedReason: '',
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
      tipoSala: 'fixa',
      isFixed: true,
      isSystemDefault: true,
      isPrivate: false,
      isActive: false,
      status: 'active',
      defaultName: 'Miguel',
      participants: ['papai', 'miguel'],
      participantsLabel: 'Papai e Miguel',
      visibleTo: ['papai', 'miguel'],
      invitedUserIds: [],
      pendingInviteUserIds: [],
      approvedVisitorIds: [],
      joinRequests: [],
      activeMembers: [],
      emptySince: null,
      tempInactivityMs: 0,
      lastActivityAtMs: 0,
      lastMessageAtMs: 0,
      lastMessageText: '',
      lastMessageSenderName: '',
      expiresAtMs: null,
      expiredAt: null,
      endedAt: null,
      endedReason: '',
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
      tipoSala: 'fixa',
      isFixed: true,
      isSystemDefault: true,
      isPrivate: false,
      isActive: false,
      status: 'active',
      defaultName: 'Sophia',
      participants: ['papai', 'sophia'],
      participantsLabel: 'Papai e Sophia',
      visibleTo: ['papai', 'sophia'],
      invitedUserIds: [],
      pendingInviteUserIds: [],
      approvedVisitorIds: [],
      joinRequests: [],
      activeMembers: [],
      emptySince: null,
      tempInactivityMs: 0,
      lastActivityAtMs: 0,
      lastMessageAtMs: 0,
      lastMessageText: '',
      lastMessageSenderName: '',
      expiresAtMs: null,
      expiredAt: null,
      endedAt: null,
      endedReason: '',
      createdById: 'papai',
      createdByName: 'Papai',
      createdAt: '2026-01-01T10:00:00.000Z',
      nameByProfile: {
        papai: 'Sophia',
        sophia: 'Papai',
      },
    },
  ];

  function normalizeChatRoom(raw, existingOptional) {
    const base = existingOptional && typeof existingOptional === 'object' ? existingOptional : {};
    const src = raw && typeof raw === 'object' ? raw : {};
    const merged = Object.assign({}, base, src);
    const tipoSala =
      merged.tipoSala === 'fixa' || merged.isFixed === true ? 'fixa' : 'temporaria';
    const isFixed = tipoSala === 'fixa';
    const isSystemDefault = Boolean(
      merged.isSystemDefault ||
        merged.id === 'sala_familia' ||
        merged.id === 'sala_miguel' ||
        merged.id === 'sala_sophia'
    );
    const createdMs = merged.createdAt ? Date.parse(merged.createdAt) || Date.now() : Date.now();
    const lastActivityMs = Number(merged.lastActivityAtMs) || Number(merged.lastMessageAtMs) || createdMs;
    const tempInactivityMs = isFixed
      ? 0
      : Number(merged.tempInactivityMs) || DEFAULT_TEMP_ROOM_INACTIVITY_MS;
    const expiresAtMs = isFixed
      ? null
      : Number(merged.expiresAtMs) || lastActivityMs + tempInactivityMs;

    return Object.assign({}, merged, {
      id: String(merged.id || generateId('sala')),
      tipoSala: tipoSala,
      isFixed: isFixed,
      isSystemDefault: isSystemDefault,
      isPrivate: Boolean(merged.isPrivate),
      status: merged.status || 'active',
      defaultName: String(merged.defaultName || 'Sala de Chat').trim(),
      participants: Array.isArray(merged.participants) ? merged.participants.slice() : [],
      visibleTo: Array.isArray(merged.visibleTo) ? merged.visibleTo.slice() : [],
      invitedUserIds: Array.isArray(merged.invitedUserIds) ? merged.invitedUserIds.slice() : [],
      pendingInviteUserIds: Array.isArray(merged.pendingInviteUserIds)
        ? merged.pendingInviteUserIds.slice()
        : [],
      approvedVisitorIds: Array.isArray(merged.approvedVisitorIds)
        ? merged.approvedVisitorIds.slice()
        : [],
      joinRequests: Array.isArray(merged.joinRequests) ? merged.joinRequests.slice() : [],
      activeMembers: Array.isArray(merged.activeMembers) ? merged.activeMembers.slice() : [],
      tempInactivityMs: tempInactivityMs,
      lastActivityAtMs: lastActivityMs,
      lastMessageAtMs: Number(merged.lastMessageAtMs) || 0,
      lastMessageText: String(merged.lastMessageText || ''),
      lastMessageSenderName: String(merged.lastMessageSenderName || ''),
      expiresAtMs: expiresAtMs,
      endedReason: String(merged.endedReason || ''),
    });
  }

  function mergeChatRoomsWithDefaults(rawList) {
    const saved = Array.isArray(rawList) ? rawList.filter(Boolean) : [];
    const byId = new Map();
    saved.forEach(function (r) {
      if (r && r.id) byId.set(r.id, r);
    });
    const fixedMerged = DEFAULT_CHAT_ROOMS.map(function (def) {
      const existing = byId.get(def.id);
      return normalizeChatRoom(existing ? Object.assign({}, def, existing) : def);
    });
    const extras = saved
      .filter(function (r) {
        return r && r.id && !DEFAULT_CHAT_ROOMS.some(function (def) { return def.id === r.id; });
      })
      .map(function (r) {
        return normalizeChatRoom(r);
      });
    return fixedMerged.concat(extras);
  }

  function normalizeTempMatch(raw, existingOptional) {
    const base = existingOptional && typeof existingOptional === 'object' ? existingOptional : {};
    const src = raw && typeof raw === 'object' ? raw : {};
    const merged = Object.assign({}, base, src);
    const createdAtMs =
      Number(merged.createdAtMs) ||
      (merged.createdAt ? Date.parse(merged.createdAt) || Date.now() : Date.now());
    const ultimaAtividadeMs = Number(merged.ultimaAtividadeMs) || createdAtMs;
    const rawHeartbeats =
      merged.heartbeats && typeof merged.heartbeats === 'object' ? merged.heartbeats : {};

    return Object.assign({}, merged, {
      id: String(merged.id || generateId('match')),
      jogo: String(merged.jogo || 'quem_sou_eu'),
      jogoLabel: String(merged.jogoLabel || 'Quem Sou Eu'),
      titulo: String(merged.titulo || 'Partida no QG').trim(),
      categoria: String(merged.categoria || 'Misto').trim(),
      rodadas: Math.max(1, Number(merged.rodadas) || 5),
      tempoSegundos: Math.max(30, Number(merged.tempoSegundos) || 90),
      criadorId: String(merged.criadorId || ''),
      criadorNome: String(merged.criadorNome || 'Integrante'),
      origemSalaId: String(merged.origemSalaId || ''),
      origemSalaNome: String(merged.origemSalaNome || ''),
      status:
        merged.status === 'em_andamento' || merged.status === 'encerrada'
          ? merged.status
          : 'aguardando',
      convidadosIds: Array.isArray(merged.convidadosIds) ? merged.convidadosIds.slice() : [],
      pendentesIds: Array.isArray(merged.pendentesIds) ? merged.pendentesIds.slice() : [],
      confirmadosIds: Array.isArray(merged.confirmadosIds) ? merged.confirmadosIds.slice() : [],
      recusadosIds: Array.isArray(merged.recusadosIds) ? merged.recusadosIds.slice() : [],
      jogadoresAtivosIds: Array.isArray(merged.jogadoresAtivosIds)
        ? merged.jogadoresAtivosIds.slice()
        : [],
      heartbeats: Object.assign({}, rawHeartbeats),
      createdAtMs: createdAtMs,
      ultimaAtividadeMs: ultimaAtividadeMs,
      expiresAtMs: Number(merged.expiresAtMs) || createdAtMs + TEMP_MATCH_INACTIVITY_MS,
      iniciadaEmMs: Number(merged.iniciadaEmMs) || 0,
    });
  }

  function normalizeProfileNote(raw, existingOptional) {
    const base = existingOptional && typeof existingOptional === 'object' ? existingOptional : {};
    const src = raw && typeof raw === 'object' ? raw : {};
    const merged = Object.assign({}, base, src);
    const criadoEmMs =
      Number(merged.criadoEmMs) ||
      Number(merged.createdAtMs) ||
      (merged.createdAt ? Date.parse(merged.createdAt) || Date.now() : Date.now());
    const vis = merged.visibilidade === 'publico' ? 'publico' : 'privado';

    return Object.assign({}, merged, {
      id: String(merged.id || generateId('rec')),
      perfilDestinoId: String(merged.perfilDestinoId || ''),
      autorId: String(merged.autorId || ''),
      autorNome: String(merged.autorNome || 'Integrante').trim(),
      autorAvatar: String(merged.autorAvatar || '👤'),
      autorAvatarUrl: String(merged.autorAvatarUrl || ''),
      texto: String(merged.texto || '').trim(),
      visibilidade: vis,
      criadoEmMs: criadoEmMs,
      createdAt: String(merged.createdAt || new Date(criadoEmMs).toISOString()),
      updatedAt: String(merged.updatedAt || merged.createdAt || new Date(criadoEmMs).toISOString()),
      respostaParaRecadoId: merged.respostaParaRecadoId ? String(merged.respostaParaRecadoId) : '',
      respostaParaAutorId: merged.respostaParaAutorId ? String(merged.respostaParaAutorId) : '',
      respostaParaTextoResumo: merged.respostaParaTextoResumo
        ? String(merged.respostaParaTextoResumo)
        : '',
    });
  }

  const DEFAULT_STICKERS = [
    // Camada Neutro (todos os perfis)
    { id: 'stk_estrela', kind: 'sticker', layer: 'neutro', label: 'Estrela Brawl', symbol: '⭐', bgColor: '#fef3c7', accentColor: '#d97706', anim: 'pulse', imageUrl: '' },
    { id: 'stk_trofeu', kind: 'sticker', layer: 'neutro', label: 'Troféu QG', symbol: '🏆', bgColor: '#dbeafe', accentColor: '#1d4ed8', anim: 'bounce', imageUrl: '' },
    { id: 'stk_foguete', kind: 'sticker', layer: 'neutro', label: 'Foguete Clã', symbol: '🚀', bgColor: '#ede9fe', accentColor: '#6d28d9', anim: 'float', imageUrl: '' },
    { id: 'emo_escudo', kind: 'emoji', layer: 'neutro', label: 'Escudo QG', symbol: '🛡️', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_trofeu', kind: 'emoji', layer: 'neutro', label: 'Vitória', symbol: '🏆', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_fogo', kind: 'emoji', layer: 'neutro', label: 'Fogo', symbol: '🔥', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    // Camada Menino (masculino)
    { id: 'stk_raio', kind: 'sticker', layer: 'menino', label: 'Raio Turbo', symbol: '⚡', bgColor: '#fef9c3', accentColor: '#ca8a04', anim: 'wiggle', imageUrl: '' },
    { id: 'stk_controle', kind: 'sticker', layer: 'menino', label: 'Modo Gamer', symbol: '🎮', bgColor: '#dcfce7', accentColor: '#15803d', anim: 'bounce', imageUrl: '' },
    { id: 'emo_robo', kind: 'emoji', layer: 'menino', label: 'Robô', symbol: '🤖', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_leao', kind: 'emoji', layer: 'menino', label: 'Leão', symbol: '🦁', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    // Camada Menina (feminino)
    { id: 'stk_coroa', kind: 'sticker', layer: 'menina', label: 'Coroa Real', symbol: '👑', bgColor: '#fce7f3', accentColor: '#db2777', anim: 'float', imageUrl: '' },
    { id: 'stk_coracao', kind: 'sticker', layer: 'menina', label: 'Super Amor', symbol: '💖', bgColor: '#ffe4e6', accentColor: '#e11d48', anim: 'pulse', imageUrl: '' },
    { id: 'emo_borboleta', kind: 'emoji', layer: 'menina', label: 'Borboleta', symbol: '🦋', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
    { id: 'emo_flor', kind: 'emoji', layer: 'menina', label: 'Florzinha', symbol: '🌸', bgColor: '', accentColor: '', anim: '', imageUrl: '' },
  ];

  const DEFAULT_ALERTS = [
    {
      id: 'alerta_boas_vindas',
      fromUser: 'Sistema QG',
      message: 'Versão dev 3.6.1 ativa! Validação restrita ao menu Admin do Papai, botão flutuante removido, Ideias para o futuro e exportação consolidada em .MD/.TXT.',
      type: 'info',
      read: false,
      createdAt: new Date().toISOString(),
    },
  ];

  // Sanfonas independentes por área funcional:
  // - modulo_1: Módulo 1.0 — Layout, Design & Identidade Visual
  // - modulo_2: Módulo 2.0 — Usuários, Patentes & Permissões (inclui itens 2.0, 2.1, 2.2, 2.3 e 2.4)
  // - modulo_3: Módulo 3.0 — Chat Isolado, Firebase & Deploy FTP
  // - modulo_4: Versão 2.0 — Arquitetura Modular (Hub/Módulos), Firebase Real & Logs
  const DEFAULT_VALIDATION_ITEMS = [
    // --- MÓDULO 1.0 — Layout, Design & Identidade Visual ---
    {
      id: 'v1_logos_favicon',
      moduleGroup: 'modulo_1',
      subversion: '1.0',
      title: 'Logotipos oficiais (horizontal no topo, vertical no favicon e rodapés)',
      description: 'logo-horizontal.png na Home e logo-vertical.png pequeno nos rodapés e aba do navegador.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v1_meet_banner',
      moduleGroup: 'modulo_1',
      subversion: '1.0',
      title: 'Banner "Papai tá ON no Google Meet" visível e clicável',
      description: 'Botão de destaque abrindo o link configurado da reunião.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v1_chat_jogos_links',
      moduleGroup: 'modulo_1',
      subversion: '1.0',
      title: 'Atalhos para Chat e Jogos nos subdomínios',
      description: 'Links apontando corretamente para chat.qgdopapai.com.br e jogos.qgdopapai.com.br.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v1_home_footer',
      moduleGroup: 'modulo_1',
      subversion: '1.0',
      title: 'Rodapé acolhedor da família na Home e compacto nas internas',
      description: 'Espaço para foto da família, mensagem afetiva do Papai e rodapé resumido nas demais páginas.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v1_mobile_first',
      moduleGroup: 'modulo_1',
      subversion: '1.0',
      title: 'Layout Mobile-First limpo sem rolagem horizontal',
      description: 'Botões grandes confortáveis para uso com o polegar e alto contraste.',
      status: 'pending',
      note: '',
    },

    // --- MÓDULO 2.0 — Usuários, Patentes & Permissões (inclui 2.0, 2.1 e 2.2) ---
    {
      id: 'v2_home_two_buttons',
      moduleGroup: 'modulo_2',
      subversion: '2.0',
      title: '[2.0] Porta de entrada dinâmica na Home (Membro Cadastrado / Visitante)',
      description: 'Exibe os botões iniciais e alterna o fluxo na própria tela com botão Voltar.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_home_visitor_flow',
      moduleGroup: 'modulo_2',
      subversion: '2.0',
      title: '[2.0] Fluxo de Visitante com aviso de "em construção" e botão Voltar',
      description: 'Substitui os botões iniciais na própria tela sem modais pesados.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_home_member_login',
      moduleGroup: 'modulo_2',
      subversion: '2.0',
      title: '[2.0] Login de Membro Cadastrado (Google reservado + senha 123 / 321)',
      description: 'Senha 123 entra como Papai; senha 321 permite escolher entre Miguel e Sophia quando ambos usam 321.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_initial_only_papai',
      moduleGroup: 'modulo_2',
      subversion: '2.0',
      title: '[2.0] Base inicial contendo apenas Papai (General, senha 123)',
      description: 'Miguel e Sophia não vêm pré-criados e são cadastrados pelo Papai na interface.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_papai_user_crud_ranks',
      moduleGroup: 'modulo_2',
      subversion: '2.0',
      title: '[2.0] Cadastro de usuários, Nome de exibição automático, Sexo e 5 Patentes',
      description: 'Hierarquia General > Tenente > Capitão > Soldado > Recruta controlada apenas pelo Admin Master.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_papai_default_gallery',
      moduleGroup: 'modulo_2',
      subversion: '2.0',
      title: '[2.0] Galeria de fotos padrão (upload.php / Menino e Menina)',
      description: 'Upload envia apenas URLs para /uploads/padrao/ sem Base64 pesado no Firestore.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_miguel_sophia_pages',
      moduleGroup: 'modulo_2',
      subversion: '2.0',
      title: '[2.0] Páginas miguel.html e sophia.html e área de avatares privados',
      description: 'Mostram status do Papai, Meet ativo, atalhos Chat/Jogos, escolha de foto padrão e upload privado.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_online_presence_bar',
      moduleGroup: 'modulo_2',
      subversion: '2.1',
      title: '[2.1] Barra "Quem está online" em tempo real no Lobby',
      description: 'Exibe mensagem amigável quando todos estão offline e mostra nome/avatar com bolinha verde quando ativos.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_lobby_and_hamburger',
      moduleGroup: 'modulo_2',
      subversion: '2.1',
      title: '[2.1] Lobby padrão pós-login e Menu Hambúrguer na Administração do Papai',
      description: 'Todos acessam o Lobby; Papai tem acesso à Sala de Comando organizada com menu hambúrguer.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_responsible_checkbox',
      moduleGroup: 'modulo_2',
      subversion: '2.1',
      title: '[2.1] Vínculo de Responsável por Miguel / Sophia para aprovação',
      description: 'Não altera a patente do usuário; vincula responsabilidade por Miguel ou Sophia para aprovar convites.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_invites_and_approval',
      moduleGroup: 'modulo_2',
      subversion: '2.1',
      title: '[2.1] Fluxo de convite por Miguel/Sophia, cadastro pendente e aprovação restrita',
      description: 'Convidado entra como Pendente até ser aprovado pelo Papai (General) ou pelo Responsável vinculado.',
      status: 'pending',
      note: '',
    },
    // --- Atualização 2.2 dentro do Módulo 2.0 ---
    {
      id: 'v2_2_brawl_entry_flow',
      moduleGroup: 'modulo_2',
      subversion: '2.2',
      title: '[2.2] Botão "⭐ Brawl Stars" abaixo de Visitante + verificação de 4 caracteres',
      description: 'Valida simultaneamente as senhas Brawl Stars configuradas nos perfis autorizados e exibe erro claro se inválida.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_2_brawl_quick_signup',
      moduleGroup: 'modulo_2',
      subversion: '2.2',
      title: '[2.2] Cadastro rápido Brawl Stars (Nome, Usuário, Senha, "Quem convidou você?")',
      description: 'Lista Ravenna, Miguel e Eduardo (editáveis pelo Papai) e envia o cadastro como Pendente de Aprovação.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_2_brawl_config_profiles',
      moduleGroup: 'modulo_2',
      subversion: '2.2',
      title: '[2.2] Configurar Senha Brawl Stars (4 dígitos) nos perfis e 3 nomes no Papai',
      description: 'Papai, Miguel, Sophia e usuários com permissão configuram sua própria senha de 4 caracteres independentemente.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_2_granular_permissions',
      moduleGroup: 'modulo_2',
      subversion: '2.2',
      title: '[2.2] Expansão automática das 10 permissões individuais por checkbox (exclusivo Papai)',
      description: 'Patente pré-marca defaults e abre as 10 checkboxes para o General personalizar inclusive em Recrutas.',
      status: 'pending',
      note: '',
    },
    // --- Atualização 2.3 dentro do Módulo 2.0 ---
    {
      id: 'v2_3_users_form_hidden_initial',
      moduleGroup: 'modulo_2',
      subversion: '2.3',
      title: '[2.3] Formulário de Criar/Gerenciar Usuários oculto ao abrir a Administração',
      description: 'Ao entrar na área do Papai, a tela foca primeiro em Integrantes Cadastrados sem formulário aberto.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_3_users_list_load_more',
      moduleGroup: 'modulo_2',
      subversion: '2.3',
      title: '[2.3] Lista inicial com Papai, Miguel e Sophia + botão "Carregar mais" em lotes',
      description: 'Exibe a base principal primeiro e revela usuários adicionais em lotes de 5 ao clicar em "Carregar mais".',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_3_create_user_flow',
      moduleGroup: 'modulo_2',
      subversion: '2.3',
      title: '[2.3] Botão "Criar usuário" abaixo da lista abrindo cadastro limpo',
      description: 'Exibe Tipo de cadastro (Miguel, Sophia, Outro usuário), campos limpos, 10 permissões e rolagem suave.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_3_edit_user_no_kind',
      moduleGroup: 'modulo_2',
      subversion: '2.3',
      title: '[2.3] Botão "Editar" abrindo edição preenchida sem "Tipo de cadastro"',
      description: 'Preenche os dados do integrante mantendo Patente, 10 Permissões, Senha e "Salvar alterações", sem exibir Tipo de cadastro.',
      status: 'pending',
      note: '',
    },
    // --- Atualização 2.4 dentro do Módulo 2.0 ---
    {
      id: 'v2_4_meet_direct_control',
      moduleGroup: 'modulo_2',
      subversion: '2.4',
      title: '[2.4] Controle direto do Google Meet no Lobby/Admin do Papai',
      description: 'Campo para digitar/salvar link do Meet, botão ligar/desligar (verde ligado, cinza desligado) e botão Entrar direto no bloco.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_4_meet_hidden_when_off',
      moduleGroup: 'modulo_2',
      subversion: '2.4',
      title: '[2.4] Google Meet oculto nas páginas de usuários quando desligado',
      description: 'Em Miguel, Sophia e usuários do Lobby, o bloco "Papai tá ON no Google Meet" só aparece quando ligado.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_4_profile_edit_layer',
      moduleGroup: 'modulo_2',
      subversion: '2.4',
      title: '[2.4] Card de usuário limpo + botão "Editar Perfil / Foto" com camada organizada',
      description: 'Remove status redundante do Papai dentro do card e abre camada organizada com nome de exibição, fotos padrão e upload privado.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_4_chat_rooms_lobby',
      moduleGroup: 'modulo_2',
      subversion: '2.4',
      title: '[2.4] Salas de Chat Ativas + 3 salas fixas padrão com visibilidade por perfil',
      description: 'Exibe "Nenhum chat online no momento" quando inativas e lista Família, Miguel/Papai e Sophia/Papai conforme quem está logado.',
      status: 'pending',
      note: '',
    },

    // --- MÓDULO 3.0 — Chat Isolado, Firebase & Deploy FTP ---
    {
      id: 'v3_0_pages_deploy_fix',
      moduleGroup: 'modulo_3',
      subversion: '3.0',
      title: '[3.0] Deploy automático via FTP ativo (GitHub Pages deixado para depois)',
      description: 'Observação: o GitHub Pages ficou pendente/deixado para depois; deploy-pages.yml removido e foco em deploy automático via FTP (.github/workflows/deploy-ftp.yml) no domínio oficial qgdopapai.com.br.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v3_0_chat_isolation',
      moduleGroup: 'modulo_3',
      subversion: '3.0',
      title: '[3.0] Módulo de Chat isolado (./modulos/chat/) com permissões independentes',
      description: 'Arquivos do chat isolados com aviso de proteção, contrato de sessão simples (sem depender de patentes) e links 100% relativos.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v3_0_firebase_config',
      moduleGroup: 'modulo_3',
      subversion: '3.0',
      title: '[3.0] Conexão Firebase via core/js/firebase-config.js em tempo real nas coleções exclusivas',
      description: 'Sincroniza chat_salas, chat_mensagens, chat_historico, chat_midias_meta e chat_figurinhas com fallback local automático.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v3_0_chat_layout_composer',
      moduleGroup: 'modulo_3',
      subversion: '3.0',
      title: '[3.0] Sala de Chat com texto, áudio, foto/vídeo e Figurinhas/Emojis em 3 camadas',
      description: 'Envio pela galeria/câmera com URLs e metadados leves (zero Base64 pesado no Firestore) e figurinhas Neutro/Menino/Menina.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v3_0_public_private_6h_history',
      moduleGroup: 'modulo_3',
      subversion: '3.0',
      title: '[3.0] Salas Públicas (Aceitar/Recusar), Privadas e Histórico 6h em chat_historico',
      description: 'Criador aprova/recusa entrada em sala pública; sala vazia por 6h expira e vai para o Histórico exclusivo do Papai.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v3_0_gallery_and_moderation',
      moduleGroup: 'modulo_3',
      subversion: '3.0',
      title: '[3.0] Galeria em 3 blocos e moderação na Galeria do Admin (Ocultar / Excluir)',
      description: 'Mídias preservadas após expiração de 6h e controle do Admin para ocultar apenas para um usuário ou excluir definitivamente.',
      status: 'pending',
      note: '',
    },

    // --- VERSÃO 2.0 — Layout, Design & Estrutura Única de Usuário ---
    {
      id: 'v2_0_hub_modulos_structure',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.0',
      title: '[2.0] Separação clara entre Hub Central (core/, assets/) e Módulos (modulos/)',
      description: 'Páginas raiz limpas, recursos em assets/imagens/ e assets/logs/, núcleo em core/, chat ativo em modulos/chat/ e pastas base dos módulos futuros.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_relative_paths_and_logs',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.0',
      title: '[2.0] Caminhos 100% relativos, versao_v2.0 e salvamento de log .txt (salvar-log.php)',
      description: 'Navegação relativa sem barra inicial absoluta, indicador versao_v2.0 em todas as telas e exportação/gravação de log em assets/logs/.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_meet_compact_expandable',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.0',
      title: '[2.0] Botão compacto expansível do Google Meet (verde ligado / cinza desligado)',
      description: 'No padrão visual de Chat e Jogos: toca para abrir link + Ligado/Desligado e retorna ao botão compacto após salvar.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_admin_new_module_buttons',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.0',
      title: '[2.0] Novos botões na Administração: Financeiro, Atividades Escolares, Tarefas Diárias e Rotinas',
      description: 'Estrutura visual/navegação inicial na área do Papai pronta para evolução modular.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_single_user_page_firestore',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.0',
      title: '[2.0] Página única usuario.html via Firestore para todos os perfis (mantendo papai.html separado)',
      description: 'Carrega Miguel, Sophia, novos usuários, duplicados e visitantes dinamicamente por ID/sessão no Firestore com fallback local.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_validation_nested_order',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.0',
      title: '[2.0] Validação com Versão 2.0 no topo e Versão 1.0 agrupando Módulos 1.0, 2.0 e 3.0',
      description: 'Versão mais recente sempre em primeiro lugar, com sanfonas internas organizadas por área e preservação total dos módulos antigos.',
      status: 'pending',
      note: '',
    },

    // --- VERSÃO 2.0 — Usuários & Permissões ---
    {
      id: 'v2_0_firebase_real_connection',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_usuarios_permissoes',
      subversion: '2.0',
      title: '[2.0] Conexão real com Firebase Firestore (projeto qgdopapai-com-br) e zero mídia pesada',
      description: 'SDK Modular v13.4.0 configurado em core/js/firebase-config.js sincronizando usuários, config, presença, convites, alertas e chat em tempo real.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_pending_approvals_top_autohide',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_usuarios_permissoes',
      subversion: '2.0',
      title: '[2.0] Aprovações Pendentes ocultas quando vazias e exibidas no topo quando houver pedidos',
      description: 'Some por completo sem solicitações e aparece no topo (antes do Google Meet) quando existir cadastro pendente.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_developer_mode_toggle',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_usuarios_permissoes',
      subversion: '2.0',
      title: '[2.0] Botão "Modo Desenvolvedor" no menu da Administração',
      description: 'Permite testar módulos em desenvolvimento na página do usuário; no uso normal só aparecem quando liberados oficialmente.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_rank_permissions_two_saves',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_usuarios_permissoes',
      subversion: '2.0',
      title: '[2.0] Gestão de Patentes com dois botões: "Forçar Salvar" e "Salvar com Exceções"',
      description: 'Permite editar permissões por patente (e criar novas patentes), aplicando padrão geral com limpeza de exceções ou preservando/revisando exceções.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_0_rank_removal_exception_modal',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_usuarios_permissoes',
      subversion: '2.0',
      title: '[2.0] Modal de revisão ao remover permissões da patente (Remover ou Manter exceção)',
      description: 'Lista cada usuário e permissão afetada antes de gravar no Firestore, permitindo remover ou manter exceção por ocorrência.',
      status: 'pending',
      note: '',
    },

    // --- VERSÃO 2.0 (Atualização 2.1) — Ajustes de Layout, Lobby Limpo & Administração de Módulos ---
    {
      id: 'v2_1_meet_uniform_order',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.1',
      title: '[2.1] Botão Google Meet padronizado (1º) e Chat (2º) lado a lado + expansão em cascata',
      description: 'Google Meet no mesmo tamanho compacto do Chat, reordenado para 1º lugar (Chat em 2º) e expandindo em cascata empurrando os blocos abaixo.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_jogos_to_modules_card',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.1',
      title: '[2.1] Botão Jogos movido para Módulos do QG com aviso amigável explicativo',
      description: 'Jogos sai dos atalhos principais para Módulos do QG e exibe card amigável no usuário/lobby explicando a finalidade de módulos sem página final.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_lobby_cleanup',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_layout_estrutura',
      subversion: '2.1',
      title: '[2.1] Limpeza do Lobby mantendo Missão do Dia e essenciais',
      description: 'Remove do Lobby os blocos extras de Salas de chat, Configurar senha Brawl Stars e Enviar convite, preservando-os na página do usuário.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_version_bump_and_links',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_usuarios_permissoes',
      subversion: '2.1',
      title: '[2.1] Versão versao_v2.1, Versão 1.0 congelada e links diretos de validação por módulo',
      description: 'Indicador flutuante/rodapés atualizados para versao_v2.1, numeração sequencial na Versão 2.0 e abertura automática da sanfona pelo link do módulo.',
      status: 'pending',
      note: '',
    },

    // --- VERSÃO 2.0 — Módulo 4.1: Módulos do QG ---
    {
      id: 'v2_1_admin_modules_panel',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_modulos_qg',
      subversion: '2.1',
      title: '[2.1] Painel de Módulos na Administração (Estágio, Ativar/Desativar e Validação)',
      description: 'Clicar em um módulo na Administração abre os controles de estágio, chave de ativação para os usuários e botão direto para sua validação.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_mod_jogos',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_modulos_qg',
      subversion: '2.1',
      title: '[2.1] Módulo Jogos — Estágio, ativação e aviso amigável no usuário',
      description: 'Controlado pelo Admin em Módulos do QG, respeita permissão do usuário e exibe aviso explicativo enquanto a página final não é lançada.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_mod_financeiro',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_modulos_qg',
      subversion: '2.1',
      title: '[2.1] Módulo Financeiro — Estágio, ativação e aviso amigável no usuário',
      description: 'Controlado pelo Admin com estágio editável, ativação/desativação em qg_config e aviso amigável no ambiente do usuário.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_mod_atividades',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_modulos_qg',
      subversion: '2.1',
      title: '[2.1] Módulo Atividades Escolares — Estágio, ativação e aviso amigável no usuário',
      description: 'Controlado pelo Admin com estágio editável, ativação/desativação em qg_config e aviso amigável no ambiente do usuário.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_mod_tarefas',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_modulos_qg',
      subversion: '2.1',
      title: '[2.1] Módulo Tarefas Diárias — Estágio, ativação e aviso amigável no usuário',
      description: 'Controlado pelo Admin com estágio editável, ativação/desativação em qg_config e aviso amigável no ambiente do usuário.',
      status: 'pending',
      note: '',
    },
    {
      id: 'v2_1_mod_rotinas',
      moduleGroup: 'modulo_4',
      versionGroup: 'versao_2_0',
      subGroup: 'v2_modulos_qg',
      subversion: '2.1',
      title: '[2.1] Módulo Rotinas — Estágio, ativação e aviso amigável no usuário',
      description: 'Controlado pelo Admin com estágio editável, ativação/desativação em qg_config e aviso amigável no ambiente do usuário.',
      status: 'pending',
      note: '',
    },

    // --- Plano de Ação para o Próximo Passo (Etapas 1 a 4) ---
    {
      id: 'plano_e1_lobby_perfil',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_1_lobby_notificacoes',
      subversion: 'Etapa 1',
      title: 'Carregar o Lobby/perfil do usuário logado',
      description: 'Carregar o Lobby/perfil do usuário logado (nome, avatar, recado/bio, atalhos conforme permissão).',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e1_sininho_notificacoes',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_1_lobby_notificacoes',
      subversion: 'Etapa 1',
      title: 'Sininho de notificações abrindo camada/modal na própria tela',
      description: 'Sininho de notificações abrindo camada/modal na própria tela (limite de 10 notificações, destacando lidas e não lidas, com botão "Exibir todas").',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e1_convites_popup_som',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_1_lobby_notificacoes',
      subversion: 'Etapa 1',
      title: 'Convites de amizade, chat e sala de jogo (online com som / offline ao logar)',
      description: 'Exibir popup/camadinha com som discreto se o usuário estiver online no momento, ou exibir como uma das primeiras camadas ao logar caso estivesse offline (permitindo clicar no nome para abrir a camadinha de perfil público antes de aceitar/recusar).',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e1_amigos_perfil_publico',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_1_lobby_notificacoes',
      subversion: 'Etapa 1',
      title: 'Lista de amigos e camadinha de perfil público com exigência de amizade',
      description: 'Lista de amigos e camadinha de perfil público com dados leves do Hub (nome de usuário, jogos que curte, pontuação futura, mensagem/"quem sou eu"), exigindo amizade antes de convidar para sala/jogo.',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e2_lista_criacao_salas',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_2_salas_chat',
      subversion: 'Etapa 2',
      title: 'Lista de chats/salas do usuário e criação conforme permissão',
      description: 'Lista de chats/salas do usuário e criação de novas salas conforme permissão.',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e2_salas_fixas_temporarias',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_2_salas_chat',
      subversion: 'Etapa 2',
      title: 'Diferenciação entre salas fixas e salas temporárias com expiração',
      description: 'Diferenciação entre salas fixas e salas temporárias (que expiram/somem quando encerradas ou após tempo sem atividade).',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e2_convite_sala_chat',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_2_salas_chat',
      subversion: 'Etapa 2',
      title: 'Convite para salas de chat via fluxo de notificação/aceite',
      description: 'Convite para salas de chat usando o fluxo de notificação/aceite.',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e3_config_partida_convite',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_3_partida_placeholder',
      subversion: 'Etapa 3',
      title: 'Camada/modal de configuração da partida e convite aos amigos',
      description: 'Camada/modal de configuração da partida (ex.: Quem Sou Eu) e convite aos amigos da lista.',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e3_espaco_temporario_placeholder',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_3_partida_placeholder',
      subversion: 'Etapa 3',
      title: 'Página/espaço temporário "em construção" com limpeza automática',
      description: 'Ao iniciar e com confirmação dos convidados, abrir página/espaço temporário exibindo aviso de "em construção" (com remoção/limpeza automática quando todos saírem ou encerrarem), deixando a mecânica completa do jogo para depois.',
      status: 'ok',
      note: '',
    },
    {
      id: 'plano_e4_jogos_moderacao_escalonamento',
      moduleGroup: 'plano_acao',
      versionGroup: 'plano_acao',
      subGroup: 'etapa_4_integracao_jogos',
      subversion: 'Etapa 4',
      title: 'Conectar Quem Sou Eu e jogos prontos, evoluir moderação e escalonamento',
      description: 'Conectar o jogo Quem Sou Eu (e demais jogos já criados) no lugar do aviso de "em construção", evoluir moderação de chat e revisar escalonamento.',
      status: 'pending',
      note: '',
    },

    // --- dev 4.0 — Evolução de Design, Layout e UI/UX (Estrutura por Área/Página) ---
    {
      id: 'dev4_0_2_perfil_carregamento_botoes',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_perfil_usuario',
      subversion: '4.0.2',
      title: '[dev 4.0.2] Carregamento imediato da perfil.html (?u= / ?id= / sessão) e botão Voltar + ações funcionando',
      description: 'Abre perfil.html instantaneamente com dados locais/Firestore (Papai, Miguel, Sophia e membros), exibe cabeçalho, Sobre Mim, Jogos Favoritos, amizade e Mural de Recados mesmo sem campos opcionais.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_2_perfil_mural_assinaturas',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_perfil_usuario',
      subversion: '4.0.2',
      title: '[dev 4.0.2] Envio de recado privado, visibilidade do autor e resposta cruzada (perfil.html e papai.html)',
      description: 'Corrige envio de recado privado no mural, exibição dos próprios recados privados para o autor e ação Responder enviando recado privado direto ao perfil do remetente.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_1_perfil_padronizado',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_perfil_usuario',
      subversion: '4.0.1',
      title: '[dev 4.0.1] Página padronizada perfil.html (?u=<id>) integrada ao Lobby, amigos, chats e convites',
      description: 'Carrega dinamicamente próprio perfil ou de outro membro (cabeçalho, status, Sobre Mim, Jogos Favoritos editáveis pelo dono e pedido de amizade/status para visitantes).',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_1_perfil_mural_privacidade',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_perfil_usuario',
      subversion: '4.0.1',
      title: '[dev 4.0.1] Mural de recados (hub_perfil_recados) com padrão privado e visibilidade estrita',
      description: 'Qualquer usuário logado envia recado (nascendo privado); visitante terceiro vê apenas públicos; autor vê públicos + seus próprios privados (selo Privado); dono vê todos.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_1_perfil_botoes_resposta',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_perfil_usuario',
      subversion: '4.0.1',
      title: '[dev 4.0.1] 4 botões do dono (Tornar público, Manter privado, Excluir, Responder) + Sininho + Master',
      description: 'Resposta publicada como novo recado privado direto no perfil do remetente original com os mesmos 4 botões, notificação discreta no Sininho e moderação total em papai.html.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_lobby_principal_placeholder',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_lobby_principal',
      subversion: '4.0',
      title: 'Aguardando implementação / atualização futura',
      description: 'Frente reservada para evolução de layout, cartões de acesso e navegação do Lobby Principal.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_admin_papai_placeholder',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_admin_papai',
      subversion: '4.0',
      title: 'Aguardando implementação / atualização futura',
      description: 'Frente reservada para ajustes de layout e UI/UX da Página de Administração (papai.html).',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_salas_chat_placeholder',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_salas_chat',
      subversion: '4.0',
      title: 'Aguardando implementação / atualização futura',
      description: 'Frente reservada para evolução visual e usabilidade da Página de Salas de Chat.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_jogos_partidas_placeholder',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_jogos_partidas',
      subversion: '4.0',
      title: 'Aguardando implementação / atualização futura',
      description: 'Frente reservada para evolução visual e layout da Página de Jogos e Partidas Temporárias.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev4_0_uiux_mobile_placeholder',
      moduleGroup: 'modulo_6',
      versionGroup: 'dev_4_0',
      subGroup: 'dev4_0_uiux_mobile',
      subversion: '4.0',
      title: 'Aguardando implementação / atualização futura',
      description: 'Frente reservada para ajustes gerais de UI/UX, espaçamentos, tipografia e responsividade Mobile-First.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.6.5 — Etapa 3: Configuração de Partida, Convites a Amigos & Página Temporária ---
    {
      id: 'dev3_6_5_etapa3_config_amigos',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_5_etapa3',
      subversion: '3.6.5',
      title: '[dev 3.6.5] Modal de configuração da partida em Jogos e bloqueio de convite para não-amigos',
      description: 'Confere abertura da camada/modal ao clicar em Jogos no Lobby, escolha do jogo (Quem Sou Eu), categoria/rodadas e restrição exclusiva a amigos confirmados.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_5_etapa3_convites_espera',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_5_etapa3',
      subversion: '3.6.5',
      title: '[dev 3.6.5] Convite de partida (popup com som online / login offline, Sininho) e sala de espera',
      description: 'Confere notificação tipo convite_partida no Sininho e popup estilo Brawl Stars, perfil público clicável, confirmação em tempo real e botão Iniciar partida.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_5_etapa3_pagina_limpeza_admin',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_5_etapa3',
      subversion: '3.6.5',
      title: '[dev 3.6.5] Página temporária "em construção", remoção automática ao sair e gestão em papai.html',
      description: 'Confere abertura de partida-temporaria.html com participantes ao vivo, aviso em desenvolvimento, exclusão do doc no Firestore quando todos saem/encerram e bloqueio de reentrada.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.6.4 — Etapa 2: Sistema de Salas de Chat (Fixas e Temporárias) e Convites ---
    {
      id: 'dev3_6_4_etapa2_lista_salas',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_4_etapa2',
      subversion: '3.6.4',
      title: '[dev 3.6.4] Visão "Meus Chats / Salas" no Lobby e chat em tempo real via onSnapshot',
      description: 'Confere a abertura de Meus Chats / Salas ao clicar em Chats / Salas no Lobby, cards com tipo (Fixa/Temporária), participantes, atividade recente e conversa em tempo real via Firestore.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_4_etapa2_fixas_temporarias',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_4_etapa2',
      subversion: '3.6.4',
      title: '[dev 3.6.4] Criação de Salas Fixas e Temporárias com expiração e controle Master no Admin',
      description: 'Confere criação por permissão (criarSalaFixa / criarSalaTemporaria), encerramento automático de temporárias por inatividade/abandono e gestão completa (fixas e temporárias) em papai.html.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_4_etapa2_convites_amigos',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_4_etapa2',
      subversion: '3.6.4',
      title: '[dev 3.6.4] Convite de sala restrito a amigos + popup com som (online) / login (offline) e Sininho',
      description: 'Confere bloqueio de convite para não-amigos com aviso para pedir amizade, notificação tipo convite_sala no Sininho, popup estilo Brawl Stars ao vivo/offline e entrada imediata na sala ao aceitar.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.6.3 — Etapa 1: Lobby do Perfil, Sininho, Amizades & Base de Perfis ---
    {
      id: 'dev3_6_3_etapa1_lobby_hub',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_3_etapa1',
      subversion: '3.6.3',
      title: '[dev 3.6.3] Lobby do Perfil com bio editável, atalhos dinâmicos e base de perfis (hub_usuarios)',
      description: 'Confere o cabeçalho do Lobby com "Quem sou eu" editável, badge de tipo de perfil (master, filho, familia, brawl, comum) e cartões dinâmicos por permissão (Chats, Jogos, Amigos, Atividade de Casa e Financeiro).',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_3_etapa1_sininho_notifs',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_3_etapa1',
      subversion: '3.6.3',
      title: '[dev 3.6.3] Sininho de notificações em modal (limite 10, lidas/não lidas e "Exibir todas")',
      description: 'Confere o sino no topo do Lobby com contador de não lidas, modal na própria tela exibindo até 10 itens recentes, destaque visual e botão "Exibir todas" quando houver mais de 10.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_3_etapa1_amizades_convites',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_3_etapa1',
      subversion: '3.6.3',
      title: '[dev 3.6.3] Lista de Amigos, Perfil Público em camada e convite online (som) / offline ao logar',
      description: 'Confere busca e solicitação de amizade (hub_amizades/hub_notificacoes), modal leve de Perfil Público ao clicar em qualquer nome, popup estilo Brawl Stars com som discreto online e camada imediata ao logar offline.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.6.2 — Plano de Ação na Validação & Versionamento ---
    {
      id: 'dev3_6_2_plano_acao_validacao',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_2_plano_acao',
      subversion: '3.6.2',
      title: '[dev 3.6.2] Camada "Plano de Ação para o Próximo Passo" antes das versões na validação',
      description: 'Confere as 4 sanfonas das Etapas 1 a 4 antes das versões na validacao.html com checkboxes, status e observações no mesmo padrão visual, além da atualização de versão para dev 3.6.2.',
      status: 'pending',
      note: '',
    },

    // --- MVP.1 — Chat Família Portátil (Pasta chat-portatil/) ---
    {
      id: 'mvp1_portatil_estrutura',
      moduleGroup: 'modulo_mvp1',
      versionGroup: 'mvp_1',
      subGroup: 'mvp1_chat_portatil',
      subversion: 'MVP.1',
      title: '[MVP.1] Pasta chat-portatil/ autocontida (caminhos 100% relativos e firebase-config.js)',
      description: 'Pasta chat-portatil/ pronta para subir na public_html sem depender de core/, assets/, modulos/ ou PHP, com área destacada no topo do firebase-config.js para colar as chaves do Firebase.',
      status: 'pending',
      note: '',
    },
    {
      id: 'mvp1_portatil_perfis_salas',
      moduleGroup: 'modulo_mvp1',
      versionGroup: 'mvp_1',
      subGroup: 'mvp1_chat_portatil',
      subversion: 'MVP.1',
      title: '[MVP.1] Identificação instantânea (Papai, Miguel, Sophia) e 3 salas em tempo real',
      description: '3 botões grandes salvos no localStorage com botão Trocar perfil, status ao vivo do Firestore (verde/vermelho) e 3 salas fixas via onSnapshot: Família, Papai e Miguel, e Papai e Sophia.',
      status: 'pending',
      note: '',
    },
    {
      id: 'mvp1_portatil_midia_audio',
      moduleGroup: 'modulo_mvp1',
      versionGroup: 'mvp_1',
      subGroup: 'mvp1_chat_portatil',
      subversion: 'MVP.1',
      title: '[MVP.1] Texto com aviso sonoro/visual, câmera vs galeria comprimida e áudio no PC/Android',
      description: 'Mensagens de texto com som e banner de chegada, opções separadas Abrir câmera e Galeria com compressão client-side e gravação/reprodução de áudio funcionando no PC e no Android.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.6.1 — Navegação da Validação no Admin, Rodapé & Exportação .MD/.TXT ---
    {
      id: 'dev3_6_1_nav_admin_no_float',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_1_nav_export',
      subversion: '3.6.1',
      title: '[dev 3.6.1] Botão flutuante removido e acesso à validação restrito ao menu do Admin (papai.html)',
      description: 'Todas as telas exibem dev 3.6.1 apenas no rodapé sem links públicos; o atalho da validação fica no canto inferior esquerdo do menu do Admin.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_1_ideas_export_md_txt',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_1_nav_export',
      subversion: '3.6.1',
      title: '[dev 3.6.1] Seção "Ideias para o futuro" e download consolidado (.md / .txt) na validação',
      description: 'Confere a camada "Ideias para o futuro / para não esquecer" e o botão final que baixa o panorama completo (marcados, não marcados, observações, auditoria e ideias).',
      status: 'pending',
      note: '',
    },

    // --- dev 3.6 — Conexão Real, Transporte e Diagnóstico do Firestore ---
    {
      id: 'dev3_6_firestore_probe_server',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_firestore_connection',
      subversion: '3.6',
      title: '[dev 3.6] Inicialização Firestore com long-polling automático e diagnóstico real do servidor',
      description: 'Verifica conexão real com getDocsFromServer + diagnóstico REST, exibindo verde quando operacional ou o motivo exato (403 serviço/regras, banco ausente ou rede).',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_6_firestore_persistence_sync',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_6_firestore_connection',
      subversion: '3.6',
      title: '[dev 3.6] Persistência e gravação reais nas coleções (logs_validacao, usuários, config e chat)',
      description: 'Garante gravação confirmada no Firestore sem falso sucesso local e sincronização imediata quando o banco está liberado.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.5 — Destravamento do Login (123) & Verificação Rápida do Firestore ---
    {
      id: 'dev3_5_login_123_fallback',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_5_login_firestore_fix',
      subversion: '3.5',
      title: '[dev 3.5] Login de Membro (incluindo senha 123) destravado com fallback seguro',
      description: 'Entrar com senha 123 e membros cadastrados funciona imediatamente mesmo se o Firestore estiver lento, offline ou sem permissão, preservando o usuário padrão Papai.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_5_firestore_probe_timeout',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_5_login_firestore_fix',
      subversion: '3.5',
      title: '[dev 3.5] Verificação do Firestore na validacao.html e Admin sem travar no carregamento',
      description: 'Probe usa timeout curto (3,5s), reconhece resposta real (ok/online) sem falso offline e exibe erro exato quando desconectado, mantendo cache local ativo.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.4 — Conexão Real Firestore, Indicador Chat Admin & Correções do Chat ---
    {
      id: 'dev3_4_firestore_real',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_4_firestore_real',
      subversion: '3.4',
      title: '[dev 3.4] Gravação real e confirmatória no Firestore (Usuários, Validação e firestore.rules)',
      description: 'Criar/editar usuário, aprovar cadastros e marcar validacao.html aguardam o Firestore sem falso positivo; falha ou permission-denied exibe erro real na tela.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_4_chat_status_admin',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_4_firestore_real',
      subversion: '3.4',
      title: '[dev 3.4] Indicador real "Chat Online / Chat Offline" na Administração do Papai',
      description: 'Na aba Chats de papai.html, testa conexão real com o banco do chat exibindo bolinha verde (Chat Online) ou vermelha (Chat Offline) com motivo.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_4_chat_session_media',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_4_firestore_real',
      subversion: '3.4',
      title: '[dev 3.4] Sessão persistente no Chat, usuários extras na sala Família e áudio/mídia via upload.php',
      description: 'Sessão preservada entre abas/dispositivos, usuários com perfil "outro" participam da sala Família e áudio/foto/vídeo gravados funcionam com o Firestore ativo.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.3 — Indicador de Subversão Global & Auditoria Técnica ---
    {
      id: 'dev3_3_version_badge',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_versao_auditoria',
      subversion: '3.3',
      title: '[dev 3.3] Botão flutuante e rodapé exibindo sempre a última subversão (dev 3.3)',
      description: 'Confirmar que o botão flutuante global e os rodapés em todas as telas exibem exatamente dev 3.3 (e acompanham automaticamente próximas subversões).',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_3_auditoria_programador',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_versao_auditoria',
      subversion: '3.3',
      title: '[dev 3.3] Camada sanfonada "Auditoria do Programador (AI Studio)" no final da validacao.html',
      description: 'Conferir a nova seção sanfonada no fim de validacao.html com diagnóstico real do código (funcionando, falhando e pendente), independente dos checkboxes.',
      status: 'pending',
      note: '',
    },

    // --- dev 3.0 — Estabilização Deploy FTP, Firestore, Chat & Validação ---
    {
      id: 'dev3_ftp_complete_upload',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_deploy_ftp',
      subversion: '3.0',
      title: '[dev 3.0] Deploy FTP completo e estável no dev.qgdopapai.com.br sem erro ECONNRESET',
      description: 'Workflow .github/workflows/deploy-ftp.yml usando protocol: ftps, security: loose, timeout 300s, retentativas automáticas e envio limpo sem node_modules/dist/.git.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_all_folders_pages',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_deploy_ftp',
      subversion: '3.0',
      title: '[dev 3.0] Todas as páginas e pastas carregando no dev.qgdopapai.com.br (caminhos relativos)',
      description: 'Verificar abertura de index.html, lobby.html, papai.html, usuario.html, validacao.html, assets/, core/ e modulos/ sem arquivos ausentes.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_version_badge',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_deploy_ftp',
      subversion: '3.0',
      title: '[dev 3.0] Indicador de versão e botão flutuante global abrindo a validação no topo',
      description: 'Confirmar o link de versão nos rodapés e no botão flutuante em todas as telas do Hub e do Chat, abrindo a seção dev mais recente no topo da validação.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_firestore_sync',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_firestore_chat',
      subversion: '3.0',
      title: '[dev 3.0] Persistência em tempo real no Firestore sem cookies locais nem mídia pesada no banco',
      description: 'Usuários, permissões, configurações, módulos, presença e mensagens sincronizando normalmente no projeto qgdopapai-com-br.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_chat_camera_audio',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_firestore_chat',
      subversion: '3.0',
      title: '[dev 3.0] Chat isolado em ./modulos/chat/ com câmera e áudio funcionando',
      description: 'Validar entrada nas salas, envio de texto, figurinhas/emojis, foto pela câmera/galeria e gravação/envio de áudio.',
      status: 'pending',
      note: '',
    },
    {
      id: 'dev3_validation_logs',
      moduleGroup: 'modulo_5',
      versionGroup: 'dev_3_0',
      subGroup: 'dev3_firestore_chat',
      subversion: '3.0',
      title: '[dev 3.0] Salvamento das marcações no Firestore e geração do log/prompt em texto (.txt)',
      description: 'Marcar Funcionando / Com Problema, conferir persistência em logs_validacao, copiar log para IA e salvar/baixar arquivo .txt.',
      status: 'pending',
      note: '',
    },
  ];

  const listeners = new Map();

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function safeRead(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (!raw) return clone(fallback);
      return JSON.parse(raw);
    } catch (err) {
      console.warn('[QGDataService] Erro ao ler localStorage:', err);
      return clone(fallback);
    }
  }

  function safeWrite(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      console.warn('[QGDataService] Erro ao gravar localStorage:', err);
      return false;
    }
  }

  function notify(channel, payload) {
    const subs = listeners.get(channel);
    if (!subs) return;
    subs.forEach(function (cb) {
      try {
        cb(clone(payload));
      } catch (err) {
        console.error('[QGDataService] Erro em listener:', err);
      }
    });
  }

  function resolveKey(collectionName) {
    if (collectionName === FIRESTORE_COLLECTIONS.CONFIG) return STORAGE_KEYS.CONFIG;
    if (collectionName === FIRESTORE_COLLECTIONS.USERS) return STORAGE_KEYS.USERS;
    if (collectionName === FIRESTORE_COLLECTIONS.HUB_USERS) return STORAGE_KEYS.HUB_USERS;
    if (collectionName === FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS) return STORAGE_KEYS.HUB_FRIENDSHIPS;
    if (collectionName === FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS) return STORAGE_KEYS.HUB_NOTIFICATIONS;
    if (collectionName === FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES) return STORAGE_KEYS.HUB_TEMP_MATCHES;
    if (collectionName === FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES) return STORAGE_KEYS.HUB_PROFILE_NOTES;
    if (collectionName === FIRESTORE_COLLECTIONS.RANKS) return STORAGE_KEYS.RANKS;
    if (collectionName === FIRESTORE_COLLECTIONS.DEFAULT_GALLERY) return STORAGE_KEYS.DEFAULT_GALLERY;
    if (collectionName === FIRESTORE_COLLECTIONS.ALERTS) return STORAGE_KEYS.ALERTS;
    if (collectionName === FIRESTORE_COLLECTIONS.PRESENCE) return STORAGE_KEYS.PRESENCE;
    if (collectionName === FIRESTORE_COLLECTIONS.INVITES) return STORAGE_KEYS.INVITES;
    if (collectionName === FIRESTORE_COLLECTIONS.CHAT_ROOMS) return STORAGE_KEYS.CHAT_ROOMS;
    if (collectionName === FIRESTORE_COLLECTIONS.CHAT_MESSAGES) return STORAGE_KEYS.CHAT_MESSAGES;
    if (collectionName === FIRESTORE_COLLECTIONS.STICKERS) return STORAGE_KEYS.STICKERS;
    if (collectionName === FIRESTORE_COLLECTIONS.MEDIA_LIBRARY) return STORAGE_KEYS.MEDIA_LIBRARY;
    if (collectionName === FIRESTORE_COLLECTIONS.VALIDATION_LOGS) return STORAGE_KEYS.VALIDATION;
    return STORAGE_KEYS.CUSTOM_COLLECTION_PREFIX + collectionName;
  }

  function normalizeUser(user) {
    const rank = user && user.rank ? user.rank : 'Recruta';
    const basePerms = getDefaultPermissionsForRank(rank);
    const mergedPerms = Object.assign({}, basePerms, user && user.permissions ? user.permissions : {});
    if (user && user.isResponsible) {
      mergedPerms.approvePending = true;
    }
    const isResp = Boolean((user && user.isResponsible) || mergedPerms.approvePending);
    const computedExceptions = computePermissionExceptions(basePerms, mergedPerms);

    return Object.assign(
      {
        profileKind: 'outro',
        sex: 'Masculino',
        rank: rank,
        brawlPassword: user && user.profileKind === 'papai' ? '2026' : '',
        avatarUrl: '',
        isResponsible: isResp && rank !== 'General',
        responsibleFor: isResp && rank !== 'General' ? (user && user.responsibleFor) || 'miguel' : '',
        approvalStatus: 'approved',
        invitedBy: '',
        brawlInviterName: '',
        signupOrigin: 'admin',
        inviteId: '',
        personalPhotos: [],
      },
      user,
      {
        permissions: mergedPerms,
        permissionExceptions: computedExceptions,
        isResponsible: isResp && rank !== 'General',
        responsibleFor:
          isResp && rank !== 'General' ? (user && user.responsibleFor) || 'miguel' : '',
      }
    );
  }

  function mergeUsersWithSystemDefaults(rawList) {
    const normalized = Array.isArray(rawList) ? rawList.filter(Boolean).map(normalizeUser) : [];
    const hasPapai = normalized.some(function (u) {
      return u && (u.profileKind === 'papai' || u.id === 'papai');
    });
    if (!hasPapai) {
      return [normalizeUser(DEFAULT_USERS[0])].concat(normalized);
    }
    return normalized.map(function (u) {
      if ((u.profileKind === 'papai' || u.id === 'papai') && !String(u.password || '').trim()) {
        return Object.assign({}, u, { password: DEFAULT_USERS[0].password });
      }
      return u;
    });
  }

  function ensureSeedData() {
    if (!global.localStorage.getItem(STORAGE_KEYS.CONFIG)) {
      safeWrite(STORAGE_KEYS.CONFIG, DEFAULT_CONFIG);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.RANKS)) {
      safeWrite(STORAGE_KEYS.RANKS, mergeRanksWithDefaults([]));
    }
    const existingUsers = safeRead(STORAGE_KEYS.USERS, null);
    if (!Array.isArray(existingUsers) || existingUsers.length === 0) {
      safeWrite(STORAGE_KEYS.USERS, DEFAULT_USERS.map(normalizeUser));
    } else {
      const hasPapai = existingUsers.some(function (u) {
        return u && (u.profileKind === 'papai' || u.id === 'papai') && String(u.password || '').trim();
      });
      if (!hasPapai) {
        safeWrite(STORAGE_KEYS.USERS, mergeUsersWithSystemDefaults(existingUsers));
      }
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.USERS)) {
      safeWrite(STORAGE_KEYS.USERS, DEFAULT_USERS.map(normalizeUser));
    }
    const existingHubUsers = safeRead(STORAGE_KEYS.HUB_USERS, null);
    const seedLegacyUsers = safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS);
    if (!Array.isArray(existingHubUsers) || existingHubUsers.length === 0) {
      safeWrite(STORAGE_KEYS.HUB_USERS, mergeHubUsersWithDefaults([], seedLegacyUsers));
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.HUB_FRIENDSHIPS)) {
      safeWrite(STORAGE_KEYS.HUB_FRIENDSHIPS, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.HUB_NOTIFICATIONS)) {
      safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.HUB_TEMP_MATCHES)) {
      safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.HUB_PROFILE_NOTES)) {
      safeWrite(STORAGE_KEYS.HUB_PROFILE_NOTES, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.DEFAULT_GALLERY)) {
      safeWrite(STORAGE_KEYS.DEFAULT_GALLERY, DEFAULT_GALLERY);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.ALERTS)) {
      safeWrite(STORAGE_KEYS.ALERTS, DEFAULT_ALERTS);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.PRESENCE)) {
      safeWrite(STORAGE_KEYS.PRESENCE, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.INVITES)) {
      safeWrite(STORAGE_KEYS.INVITES, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.CHAT_ROOMS)) {
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, DEFAULT_CHAT_ROOMS);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.CHAT_MESSAGES)) {
      safeWrite(STORAGE_KEYS.CHAT_MESSAGES, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.STICKERS)) {
      safeWrite(STORAGE_KEYS.STICKERS, DEFAULT_STICKERS);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.MEDIA_LIBRARY)) {
      safeWrite(STORAGE_KEYS.MEDIA_LIBRARY, []);
    }
    if (!global.localStorage.getItem(STORAGE_KEYS.VALIDATION)) {
      safeWrite(STORAGE_KEYS.VALIDATION, DEFAULT_VALIDATION_ITEMS);
    }
  }

  function generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
  }

  function slugifyUsername(name) {
    return String(name || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 28);
  }

  function prunePresence(list) {
    const now = Date.now();
    return (Array.isArray(list) ? list : []).filter(function (entry) {
      const ts = Number(entry && entry.lastSeenTs ? entry.lastSeenTs : 0);
      return now - ts <= PRESENCE_TTL_MS;
    });
  }

  function getFirestoreBridge() {
    return global.QGFirestoreBridge || null;
  }

  function withFirestoreTimeout(promise, timeoutMs, message) {
    const ms = typeof timeoutMs === 'number' ? timeoutMs : 3500;
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        setTimeout(function () {
          const err = new Error(message || 'Tempo limite excedido ao comunicar com o Firestore.');
          err.code = 'timeout';
          reject(err);
        }, ms);
      }),
    ]);
  }

  function ensureFirestoreBridgeReady(timeoutMs) {
    const existing = getFirestoreBridge();
    if (existing) return Promise.resolve(existing);
    if (global.QGFirestoreBridgeError) return Promise.resolve(null);
    if (typeof global.addEventListener !== 'function') {
      return Promise.resolve(null);
    }
    const waitMs = typeof timeoutMs === 'number' ? timeoutMs : 4500;
    return new Promise(function (resolve) {
      let settled = false;
      const configScript =
        typeof document !== 'undefined'
          ? document.querySelector('script[src*="firebase-config.js"]')
          : null;
      function finish(val) {
        if (settled) return;
        settled = true;
        global.removeEventListener('qg:firebase-ready', onReady);
        global.removeEventListener('qg:firebase-error', onErr);
        if (configScript) configScript.removeEventListener('error', onScriptErr);
        resolve(val || getFirestoreBridge());
      }
      function onReady() {
        finish(getFirestoreBridge());
      }
      function onErr() {
        finish(null);
      }
      function onScriptErr() {
        if (!global.QGFirestoreBridgeError) {
          const loadErr = new Error('Falha ao carregar o módulo Firebase (core/js/firebase-config.js).');
          loadErr.code = 'sdk-load-failed';
          global.QGFirestoreBridgeError = loadErr;
        }
        finish(null);
      }
      global.addEventListener('qg:firebase-ready', onReady);
      global.addEventListener('qg:firebase-error', onErr);
      if (configScript) configScript.addEventListener('error', onScriptErr);
      setTimeout(function () {
        finish(getFirestoreBridge());
      }, waitMs);
    });
  }

  function formatFirestoreError(err) {
    if (!err) return 'Erro desconhecido no Firestore.';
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
      return 'Permissão negada pelo Firestore (verifique e publique o firestore.rules no Console do Firebase).';
    }
    if (code.indexOf('failed-precondition') !== -1) {
      return 'Pré-condição do Firestore não atendida: ' + msg;
    }
    if (code === 'timeout' || code.indexOf('deadline-exceeded') !== -1) {
      return msg || 'Tempo limite excedido ao consultar o Firestore.';
    }
    if (code.indexOf('unavailable') !== -1 || code.indexOf('network') !== -1 || lower.indexOf('offline') !== -1) {
      return 'Sem comunicação com o servidor do Firebase Firestore (offline ou bloqueio de rede).';
    }
    if (code === 'firebase-unavailable' || code === 'sdk-load-failed') {
      return msg || 'Bridge do Firebase Firestore não inicializada.';
    }
    if (code.indexOf('unauthenticated') !== -1) {
      return 'Sessão não autenticada pelas regras do Firestore.';
    }
    return msg || 'Falha ao comunicar com o Firestore.';
  }

  function createCloudContingencyError(prefix, err, savedLocally) {
    const wrapped = new Error(prefix + ': ' + formatFirestoreError(err));
    wrapped.savedLocally = Boolean(savedLocally);
    wrapped.firestoreCode = err && err.code ? err.code : '';
    wrapped.originalError = err;
    return wrapped;
  }

  function sanitizeForFirestore(value) {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') {
      if (value.indexOf('data:') === 0 && value.length > 256) {
        return '';
      }
      return value;
    }
    if (Array.isArray(value)) {
      return value.map(sanitizeForFirestore);
    }
    if (typeof value === 'object') {
      const out = {};
      Object.keys(value).forEach(function (k) {
        const v = value[k];
        if (v !== undefined) {
          out[k] = sanitizeForFirestore(v);
        }
      });
      return out;
    }
    return value;
  }

  async function syncDocToFirestoreStrict(collectionName, docId, data) {
    const db = await ensureFirestoreBridgeReady(4500);
    if (!db) {
      const noDbErr = new Error('Firebase Firestore não está ativo ou não carregou nesta página.');
      noDbErr.code = 'firebase-unavailable';
      throw noDbErr;
    }
    if (!docId) {
      throw new Error('Identificador do documento ausente para ' + collectionName + '.');
    }
    const clean = sanitizeForFirestore(data);
    await withFirestoreTimeout(
      db.collection(collectionName).doc(String(docId)).set(clean, { merge: true }),
      5000,
      'Tempo limite excedido (5s) ao gravar ' + collectionName + ' no Firestore.'
    );
    lastFirestoreHealth = {
      ok: true,
      online: true,
      detail: 'Conectado ao Firestore',
      errorCode: '',
      checkedAt: new Date().toISOString(),
    };
    return true;
  }

  async function deleteDocFromFirestoreStrict(collectionName, docId) {
    const db = await ensureFirestoreBridgeReady(4500);
    if (!db) {
      const noDbErr = new Error('Firebase Firestore não está ativo ou não carregou nesta página.');
      noDbErr.code = 'firebase-unavailable';
      throw noDbErr;
    }
    if (!docId) return false;
    await withFirestoreTimeout(
      db.collection(collectionName).doc(String(docId)).delete(),
      5000,
      'Tempo limite excedido (5s) ao excluir em ' + collectionName + ' no Firestore.'
    );
    lastFirestoreHealth = {
      ok: true,
      online: true,
      detail: 'Conectado ao Firestore',
      errorCode: '',
      checkedAt: new Date().toISOString(),
    };
    return true;
  }

  function syncDocToFirestore(collectionName, docId, data) {
    syncDocToFirestoreStrict(collectionName, docId, data).catch(function (err) {
      lastFirestoreHealth = {
        ok: false,
        online: false,
        detail: formatFirestoreError(err),
        errorCode: (err && err.code) || '',
        checkedAt: new Date().toISOString(),
      };
      console.warn('[QGDataService] Aviso Firestore (' + collectionName + '/' + docId + '):', err);
    });
  }

  function deleteDocFromFirestore(collectionName, docId) {
    deleteDocFromFirestoreStrict(collectionName, docId).catch(function (err) {
      lastFirestoreHealth = {
        ok: false,
        online: false,
        detail: formatFirestoreError(err),
        errorCode: (err && err.code) || '',
        checkedAt: new Date().toISOString(),
      };
      console.warn('[QGDataService] Aviso ao excluir no Firestore (' + collectionName + '/' + docId + '):', err);
    });
  }

  let hubFirestoreStarted = false;
  let lastFirestoreHealth = {
    ok: false,
    online: false,
    detail: 'Aguardando verificação...',
    errorCode: '',
    checkedAt: '',
  };
  const hydratedCollections = {};
  const pendingHydrations = {};

  function docSnapshotExists(snap) {
    if (!snap) return false;
    return typeof snap.exists === 'function' ? Boolean(snap.exists()) : Boolean(snap.exists);
  }

  async function hydrateCollectionFromFirestoreOnce(collectionName, timeoutOverrideMs) {
    if (hydratedCollections[collectionName]) return;
    if (pendingHydrations[collectionName]) {
      return pendingHydrations[collectionName];
    }
    const readTimeout = typeof timeoutOverrideMs === 'number' ? timeoutOverrideMs : 2500;
    const task = (async function () {
      const db = await ensureFirestoreBridgeReady(Math.min(readTimeout, 2000));
      if (!db) return;
      bindHubFirestoreSnapshots();
      try {
        if (collectionName === FIRESTORE_COLLECTIONS.CONFIG) {
          const docSnap = await withFirestoreTimeout(
            db.collection(FIRESTORE_COLLECTIONS.CONFIG).doc('global').get(),
            readTimeout,
            'Tempo limite excedido ao ler configuração global.'
          );
          if (docSnapshotExists(docSnap)) {
            const raw = docSnap.data() || {};
            const data = Object.assign({}, DEFAULT_CONFIG, raw, {
              version: BUILD_VERSION,
              developerMode: Boolean(raw.developerMode),
              officialModules: Object.assign({}, DEFAULT_CONFIG.officialModules, raw.officialModules || {}),
              moduleStages: Object.assign({}, DEFAULT_CONFIG.moduleStages, raw.moduleStages || {}),
            });
            safeWrite(STORAGE_KEYS.CONFIG, data);
          }
        } else {
          const snap = await withFirestoreTimeout(
            db.collection(collectionName).get(),
            readTimeout,
            'Tempo limite excedido ao carregar ' + collectionName + '.'
          );
          const remoteList = [];
          snap.forEach(function (d) {
            remoteList.push(Object.assign({ id: d.id }, d.data()));
          });
          if (collectionName === FIRESTORE_COLLECTIONS.USERS && remoteList.length > 0) {
            safeWrite(STORAGE_KEYS.USERS, mergeUsersWithSystemDefaults(remoteList));
          } else if (collectionName === FIRESTORE_COLLECTIONS.HUB_USERS) {
            const legacyUsers = safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS);
            const localHub = safeRead(STORAGE_KEYS.HUB_USERS, []);
            safeWrite(
              STORAGE_KEYS.HUB_USERS,
              mergeHubUsersWithDefaults(remoteList.length ? remoteList : localHub, legacyUsers)
            );
          } else if (collectionName === FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS) {
            safeWrite(STORAGE_KEYS.HUB_FRIENDSHIPS, remoteList);
          } else if (collectionName === FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS) {
            safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, remoteList);
          } else if (collectionName === FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES) {
            safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, remoteList.map(normalizeTempMatch));
          } else if (collectionName === FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES) {
            safeWrite(STORAGE_KEYS.HUB_PROFILE_NOTES, remoteList.map(normalizeProfileNote));
          } else if (collectionName === FIRESTORE_COLLECTIONS.RANKS && remoteList.length > 0) {
            safeWrite(STORAGE_KEYS.RANKS, mergeRanksWithDefaults(remoteList));
          } else if (collectionName === FIRESTORE_COLLECTIONS.VALIDATION_LOGS && remoteList.length > 0) {
            safeWrite(STORAGE_KEYS.VALIDATION, mergeValidationWithDefaults(remoteList));
          } else if (collectionName === FIRESTORE_COLLECTIONS.INVITES) {
            safeWrite(STORAGE_KEYS.INVITES, remoteList);
          } else if (collectionName === FIRESTORE_COLLECTIONS.DEFAULT_GALLERY) {
            safeWrite(STORAGE_KEYS.DEFAULT_GALLERY, remoteList);
          } else if (collectionName === FIRESTORE_COLLECTIONS.ALERTS && remoteList.length > 0) {
            safeWrite(STORAGE_KEYS.ALERTS, remoteList);
          }
        }
        hydratedCollections[collectionName] = true;
        lastFirestoreHealth = {
          ok: true,
          online: true,
          detail: 'Conectado ao Firestore',
          errorCode: '',
          checkedAt: new Date().toISOString(),
        };
      } catch (err) {
        lastFirestoreHealth = {
          ok: false,
          online: false,
          detail: formatFirestoreError(err),
          errorCode: (err && err.code) || '',
          checkedAt: new Date().toISOString(),
        };
        console.warn('[QGDataService] Falha ao hidratar coleção ' + collectionName + ':', err);
      } finally {
        delete pendingHydrations[collectionName];
      }
    })();
    pendingHydrations[collectionName] = task;
    return task;
  }

  function mergeValidationWithDefaults(savedList) {
    const saved = Array.isArray(savedList) ? savedList : [];
    const byId = new Map(saved.map(function (item) { return [item.id, item]; }));
    return DEFAULT_VALIDATION_ITEMS.map(function (def) {
      const existing = byId.get(def.id);
      if (!existing) return clone(def);
      if (
        def.versionGroup === 'dev_4_0' &&
        def.status === 'pending' &&
        existing.status &&
        existing.status !== 'pending' &&
        existing.manualValidationByUser !== true
      ) {
        return Object.assign({}, def, {
          status: 'pending',
          note: typeof existing.note === 'string' ? existing.note : def.note,
          updatedAt: existing.updatedAt,
        });
      }
      const useDefaultDone =
        def.status === 'ok' &&
        (!existing.status || existing.status === 'pending') &&
        !existing.updatedAt;
      return Object.assign({}, def, {
        status: useDefaultDone ? def.status : existing.status || def.status,
        note: typeof existing.note === 'string' ? existing.note : def.note,
        updatedAt: existing.updatedAt,
        manualValidationByUser: Boolean(existing.manualValidationByUser),
      });
    });
  }

  async function seedHubFirestoreIfEmpty(db) {
    try {
      const papaiDoc = await withFirestoreTimeout(
        db.collection(FIRESTORE_COLLECTIONS.USERS).doc('papai').get(),
        2500,
        'Timeout ao verificar usuario papai.'
      );
      if (!docSnapshotExists(papaiDoc)) {
        const localUsers = mergeUsersWithSystemDefaults(safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
        await Promise.all(
          localUsers.map(function (u) {
            return db.collection(FIRESTORE_COLLECTIONS.USERS).doc(u.id).set(sanitizeForFirestore(u), { merge: true });
          })
        );
      }

      const configDoc = await withFirestoreTimeout(
        db.collection(FIRESTORE_COLLECTIONS.CONFIG).doc('global').get(),
        2500,
        'Timeout ao verificar qg_config.'
      );
      if (!docSnapshotExists(configDoc)) {
        const localCfg = safeRead(STORAGE_KEYS.CONFIG, DEFAULT_CONFIG);
        await db.collection(FIRESTORE_COLLECTIONS.CONFIG).doc('global').set(
          sanitizeForFirestore(Object.assign({}, DEFAULT_CONFIG, localCfg, { version: BUILD_VERSION })),
          { merge: true }
        );
      }

      const ranksSnap = await withFirestoreTimeout(
        db.collection(FIRESTORE_COLLECTIONS.RANKS).limit(1).get(),
        2500,
        'Timeout ao verificar patentes.'
      );
      if (ranksSnap.empty) {
        const localRanks = mergeRanksWithDefaults(safeRead(STORAGE_KEYS.RANKS, []));
        await Promise.all(
          localRanks.map(function (r) {
            return db.collection(FIRESTORE_COLLECTIONS.RANKS).doc(r.id).set(sanitizeForFirestore(r), { merge: true });
          })
        );
      }

      const hubSnap = await withFirestoreTimeout(
        db.collection(FIRESTORE_COLLECTIONS.HUB_USERS).limit(1).get(),
        2500,
        'Timeout ao verificar hub_usuarios.'
      );
      if (hubSnap.empty) {
        const legacyUsers = safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS);
        const seedHub = mergeHubUsersWithDefaults(safeRead(STORAGE_KEYS.HUB_USERS, []), legacyUsers);
        await Promise.all(
          seedHub.map(function (hu) {
            return db.collection(FIRESTORE_COLLECTIONS.HUB_USERS).doc(hu.id).set(sanitizeForFirestore(hu), { merge: true });
          })
        );
      }

      const roomsSnap = await withFirestoreTimeout(
        db.collection(FIRESTORE_COLLECTIONS.CHAT_ROOMS).limit(1).get(),
        2500,
        'Timeout ao verificar salas_chat.'
      );
      if (roomsSnap.empty) {
        const seedRooms = mergeChatRoomsWithDefaults(safeRead(STORAGE_KEYS.CHAT_ROOMS, DEFAULT_CHAT_ROOMS));
        await Promise.all(
          seedRooms.map(function (rm) {
            return db.collection(FIRESTORE_COLLECTIONS.CHAT_ROOMS).doc(rm.id).set(sanitizeForFirestore(rm), { merge: true });
          })
        );
      }
    } catch (err) {
      console.warn('[QGDataService] Aviso ao inicializar coleções do Hub no Firestore:', err);
    }
  }

  function bindHubFirestoreSnapshots() {
    if (hubFirestoreStarted) return;
    const db = getFirestoreBridge();
    if (!db) return;
    hubFirestoreStarted = true;
    QGDataService.mode = 'firestore+localStorage';

    seedHubFirestoreIfEmpty(db);

    db.collection(FIRESTORE_COLLECTIONS.CONFIG).doc('global').onSnapshot(
      function (docSnap) {
        if (!docSnapshotExists(docSnap)) return;
        const raw = docSnap.data() || {};
        const data = Object.assign({}, DEFAULT_CONFIG, raw, {
          version: BUILD_VERSION,
          developerMode: Boolean(raw.developerMode),
          officialModules: Object.assign({}, DEFAULT_CONFIG.officialModules, raw.officialModules || {}),
          moduleStages: Object.assign({}, DEFAULT_CONFIG.moduleStages, raw.moduleStages || {}),
        });
        safeWrite(STORAGE_KEYS.CONFIG, data);
        notify(FIRESTORE_COLLECTIONS.CONFIG, data);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot qg_config:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.RANKS).onSnapshot(
      function (snap) {
        const rawList = [];
        snap.forEach(function (d) {
          rawList.push(Object.assign({ id: d.id }, d.data()));
        });
        if (rawList.length > 0) {
          const mergedRanks = mergeRanksWithDefaults(rawList);
          safeWrite(STORAGE_KEYS.RANKS, mergedRanks);
          notify(FIRESTORE_COLLECTIONS.RANKS, mergedRanks);
        }
      },
      function (err) {
        console.warn('[QGDataService] Snapshot patentes:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.USERS).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (d) {
          list.push(Object.assign({ id: d.id }, d.data()));
        });
        if (list.length > 0) {
          const mergedUsers = mergeUsersWithSystemDefaults(list);
          safeWrite(STORAGE_KEYS.USERS, mergedUsers);
          notify(FIRESTORE_COLLECTIONS.USERS, mergedUsers);
        }
      },
      function (err) {
        console.warn('[QGDataService] Snapshot usuarios:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.DEFAULT_GALLERY).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (d) {
          list.push(Object.assign({ id: d.id }, d.data()));
        });
        safeWrite(STORAGE_KEYS.DEFAULT_GALLERY, list);
        notify(FIRESTORE_COLLECTIONS.DEFAULT_GALLERY, list);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot galeria_padrao:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.ALERTS).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (d) {
          list.push(Object.assign({ id: d.id }, d.data()));
        });
        if (list.length > 0) {
          safeWrite(STORAGE_KEYS.ALERTS, list);
          notify(FIRESTORE_COLLECTIONS.ALERTS, list);
        }
      },
      function (err) {
        console.warn('[QGDataService] Snapshot alertas_qg:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.PRESENCE).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (d) {
          list.push(Object.assign({ userId: d.id }, d.data()));
        });
        const pruned = prunePresence(list);
        safeWrite(STORAGE_KEYS.PRESENCE, pruned);
        notify(FIRESTORE_COLLECTIONS.PRESENCE, pruned);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot presenca_online:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.INVITES).onSnapshot(
      function (snap) {
        const list = [];
        snap.forEach(function (d) {
          list.push(Object.assign({ id: d.id }, d.data()));
        });
        safeWrite(STORAGE_KEYS.INVITES, list);
        notify(FIRESTORE_COLLECTIONS.INVITES, list);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot convites:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.VALIDATION_LOGS).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(Object.assign({ id: d.id }, d.data()));
        });
        if (remoteList.length > 0) {
          const merged = mergeValidationWithDefaults(remoteList);
          safeWrite(STORAGE_KEYS.VALIDATION, merged);
          notify(FIRESTORE_COLLECTIONS.VALIDATION_LOGS, merged);
        }
      },
      function (err) {
        console.warn('[QGDataService] Snapshot logs_validacao:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.HUB_USERS).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(Object.assign({ id: d.id }, d.data()));
        });
        const legacyUsers = safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS);
        const merged = mergeHubUsersWithDefaults(remoteList, legacyUsers);
        safeWrite(STORAGE_KEYS.HUB_USERS, merged);
        notify(FIRESTORE_COLLECTIONS.HUB_USERS, merged);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot hub_usuarios:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(Object.assign({ id: d.id }, d.data()));
        });
        safeWrite(STORAGE_KEYS.HUB_FRIENDSHIPS, remoteList);
        notify(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS, remoteList);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot hub_amizades:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(Object.assign({ id: d.id }, d.data()));
        });
        safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, remoteList);
        notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, remoteList);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot hub_notificacoes:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.CHAT_ROOMS).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(Object.assign({ id: d.id }, d.data()));
        });
        const merged = mergeChatRoomsWithDefaults(remoteList);
        safeWrite(STORAGE_KEYS.CHAT_ROOMS, merged);
        notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, merged);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot salas_chat:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.CHAT_MESSAGES).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(Object.assign({ id: d.id }, d.data()));
        });
        remoteList.sort(function (a, b) {
          const tA = Number(a && a.createdAtMs) || Date.parse((a && a.createdAt) || '') || 0;
          const tB = Number(b && b.createdAtMs) || Date.parse((b && b.createdAt) || '') || 0;
          return tA - tB;
        });
        safeWrite(STORAGE_KEYS.CHAT_MESSAGES, remoteList);
        notify(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, remoteList);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot mensagens_chat:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(normalizeTempMatch(Object.assign({ id: d.id }, d.data())));
        });
        remoteList.sort(function (a, b) {
          return (Number(b && b.createdAtMs) || 0) - (Number(a && a.createdAtMs) || 0);
        });
        safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, remoteList);
        notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, remoteList);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot hub_partidas_temp:', err);
      }
    );

    db.collection(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES).onSnapshot(
      function (snap) {
        const remoteList = [];
        snap.forEach(function (d) {
          remoteList.push(normalizeProfileNote(Object.assign({ id: d.id }, d.data())));
        });
        remoteList.sort(function (a, b) {
          return (Number(b && b.criadoEmMs) || 0) - (Number(a && a.criadoEmMs) || 0);
        });
        safeWrite(STORAGE_KEYS.HUB_PROFILE_NOTES, remoteList);
        notify(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, remoteList);
      },
      function (err) {
        console.warn('[QGDataService] Snapshot hub_perfil_recados:', err);
      }
    );
  }

  ensureSeedData();

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('qg:firebase-ready', function () {
      QGDataService.mode = 'firestore+localStorage';
      bindHubFirestoreSnapshots();
    });
    global.addEventListener('storage', function (event) {
      if (event.key === STORAGE_KEYS.CONFIG) {
        notify(FIRESTORE_COLLECTIONS.CONFIG, safeRead(STORAGE_KEYS.CONFIG, DEFAULT_CONFIG));
      } else if (event.key === STORAGE_KEYS.RANKS) {
        notify(FIRESTORE_COLLECTIONS.RANKS, mergeRanksWithDefaults(safeRead(STORAGE_KEYS.RANKS, [])));
      } else if (event.key === STORAGE_KEYS.USERS) {
        notify(FIRESTORE_COLLECTIONS.USERS, safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS).map(normalizeUser));
      } else if (event.key === STORAGE_KEYS.HUB_USERS) {
        notify(
          FIRESTORE_COLLECTIONS.HUB_USERS,
          mergeHubUsersWithDefaults(safeRead(STORAGE_KEYS.HUB_USERS, []), safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS))
        );
      } else if (event.key === STORAGE_KEYS.HUB_FRIENDSHIPS) {
        notify(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS, safeRead(STORAGE_KEYS.HUB_FRIENDSHIPS, []));
      } else if (event.key === STORAGE_KEYS.HUB_NOTIFICATIONS) {
        notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []));
      } else if (event.key === STORAGE_KEYS.HUB_TEMP_MATCHES) {
        notify(
          FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES,
          safeRead(STORAGE_KEYS.HUB_TEMP_MATCHES, []).map(normalizeTempMatch)
        );
      } else if (event.key === STORAGE_KEYS.HUB_PROFILE_NOTES) {
        notify(
          FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES,
          safeRead(STORAGE_KEYS.HUB_PROFILE_NOTES, []).map(normalizeProfileNote)
        );
      } else if (event.key === STORAGE_KEYS.DEFAULT_GALLERY) {
        notify(FIRESTORE_COLLECTIONS.DEFAULT_GALLERY, safeRead(STORAGE_KEYS.DEFAULT_GALLERY, DEFAULT_GALLERY));
      } else if (event.key === STORAGE_KEYS.ALERTS) {
        notify(FIRESTORE_COLLECTIONS.ALERTS, safeRead(STORAGE_KEYS.ALERTS, DEFAULT_ALERTS));
      } else if (event.key === STORAGE_KEYS.PRESENCE) {
        notify(FIRESTORE_COLLECTIONS.PRESENCE, prunePresence(safeRead(STORAGE_KEYS.PRESENCE, [])));
      } else if (event.key === STORAGE_KEYS.INVITES) {
        notify(FIRESTORE_COLLECTIONS.INVITES, safeRead(STORAGE_KEYS.INVITES, []));
      } else if (event.key === STORAGE_KEYS.CHAT_ROOMS) {
        notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, safeRead(STORAGE_KEYS.CHAT_ROOMS, DEFAULT_CHAT_ROOMS));
      } else if (event.key === STORAGE_KEYS.CHAT_MESSAGES) {
        notify(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, safeRead(STORAGE_KEYS.CHAT_MESSAGES, []));
      } else if (event.key === STORAGE_KEYS.STICKERS) {
        notify(FIRESTORE_COLLECTIONS.STICKERS, safeRead(STORAGE_KEYS.STICKERS, DEFAULT_STICKERS));
      } else if (event.key === STORAGE_KEYS.MEDIA_LIBRARY) {
        notify(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY, safeRead(STORAGE_KEYS.MEDIA_LIBRARY, []));
      } else if (event.key === STORAGE_KEYS.VALIDATION) {
        notify(FIRESTORE_COLLECTIONS.VALIDATION_LOGS, safeRead(STORAGE_KEYS.VALIDATION, DEFAULT_VALIDATION_ITEMS));
      }
    });
  }

  const QGDataService = {
    mode: getFirestoreBridge() ? 'firestore+localStorage' : 'localStorage',
    buildVersion: resolveLatestDevVersionLabel(),
    getLatestVersionLabel: resolveLatestDevVersionLabel,
    collections: FIRESTORE_COLLECTIONS,
    ranks: RANKS,
    permissionsCatalog: PERMISSIONS_CATALOG,
    devModulesCatalog: DEV_MODULES_CATALOG,
    moduleStageOptions: MODULE_STAGE_OPTIONS,
    getDefaultPermissionsForRank: getDefaultPermissionsForRank,
    computePermissionExceptions: computePermissionExceptions,
    isFirestoreActive: function () {
      return Boolean(getFirestoreBridge());
    },
    formatFirestoreError: formatFirestoreError,
    getLastFirestoreHealth: function () {
      return clone(lastFirestoreHealth);
    },
    async checkFirestoreHealth(collectionName) {
      const targetCol = collectionName || FIRESTORE_COLLECTIONS.USERS;
      const db = await ensureFirestoreBridgeReady(4500);
      if (!db) {
        const reason = global.QGFirestoreBridgeError
          ? formatFirestoreError(global.QGFirestoreBridgeError)
          : 'Bridge do Firebase não carregada nesta página.';
        lastFirestoreHealth = {
          ok: false,
          online: false,
          detail: reason,
          reason: reason,
          errorCode: (global.QGFirestoreBridgeError && global.QGFirestoreBridgeError.code) || 'firebase-unavailable',
          checkedAt: new Date().toISOString(),
        };
        return clone(lastFirestoreHealth);
      }
      try {
        if (typeof db.probeServer === 'function') {
          const probeRes = await db.probeServer(targetCol, 3500);
          lastFirestoreHealth = Object.assign({}, probeRes, {
            ok: Boolean(probeRes && probeRes.ok),
            online: Boolean(probeRes && (probeRes.online || probeRes.ok)),
            detail: (probeRes && probeRes.detail) || '',
            reason: (probeRes && probeRes.reason) || (probeRes && !probeRes.ok ? probeRes.detail : '') || '',
            errorCode: (probeRes && probeRes.errorCode) || '',
            checkedAt: (probeRes && probeRes.checkedAt) || new Date().toISOString(),
          });
          if (lastFirestoreHealth.ok) {
            QGDataService.mode = 'firestore+localStorage';
            bindHubFirestoreSnapshots();
          }
          return clone(lastFirestoreHealth);
        }

        const colRef = db.collection(targetCol).limit(1);
        await withFirestoreTimeout(
          typeof colRef.getFromServer === 'function' ? colRef.getFromServer() : colRef.get(),
          3500,
          'Tempo esgotado (3,5s) ao testar leitura em ' + targetCol + ' no Firestore.'
        );
        lastFirestoreHealth = {
          ok: true,
          online: true,
          detail: 'Conectado ao Firestore (' + targetCol + ')',
          reason: '',
          errorCode: '',
          checkedAt: new Date().toISOString(),
        };
      } catch (err) {
        const formatted = formatFirestoreError(err);
        lastFirestoreHealth = {
          ok: false,
          online: false,
          detail: formatted,
          reason: formatted,
          errorCode: (err && err.code) || '',
          checkedAt: new Date().toISOString(),
        };
      }
      return clone(lastFirestoreHealth);
    },

    // =========================================================================
    // Repositório Unificado (Firestore em tempo real + cache localStorage)
    // =========================================================================

    async getItems(collectionName) {
      ensureSeedData();
      bindHubFirestoreSnapshots();
      if (
        collectionName === FIRESTORE_COLLECTIONS.USERS ||
        collectionName === FIRESTORE_COLLECTIONS.HUB_USERS ||
        collectionName === FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS ||
        collectionName === FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS ||
        collectionName === FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES ||
        collectionName === FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES ||
        collectionName === FIRESTORE_COLLECTIONS.RANKS ||
        collectionName === FIRESTORE_COLLECTIONS.DEFAULT_GALLERY ||
        collectionName === FIRESTORE_COLLECTIONS.ALERTS ||
        collectionName === FIRESTORE_COLLECTIONS.INVITES
      ) {
        try {
          await hydrateCollectionFromFirestoreOnce(collectionName, 2200);
        } catch (err) {
          console.warn('[QGDataService] Fallback local em getItems(' + collectionName + '):', err);
        }
      }
      const key = resolveKey(collectionName);
      if (collectionName === FIRESTORE_COLLECTIONS.USERS) {
        return mergeUsersWithSystemDefaults(safeRead(key, DEFAULT_USERS));
      }
      if (collectionName === FIRESTORE_COLLECTIONS.HUB_USERS) {
        return mergeHubUsersWithDefaults(safeRead(key, []), safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
      }
      if (collectionName === FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS) {
        return safeRead(key, []);
      }
      if (collectionName === FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS) {
        return safeRead(key, []);
      }
      if (collectionName === FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES) {
        return (safeRead(key, []) || []).map(normalizeTempMatch).sort(function (a, b) {
          return (Number(b && b.createdAtMs) || 0) - (Number(a && a.createdAtMs) || 0);
        });
      }
      if (collectionName === FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES) {
        return (safeRead(key, []) || []).map(normalizeProfileNote).sort(function (a, b) {
          return (Number(b && b.criadoEmMs) || 0) - (Number(a && a.criadoEmMs) || 0);
        });
      }
      if (collectionName === FIRESTORE_COLLECTIONS.RANKS) {
        return mergeRanksWithDefaults(safeRead(key, []));
      }
      if (collectionName === FIRESTORE_COLLECTIONS.DEFAULT_GALLERY) return safeRead(key, DEFAULT_GALLERY);
      if (collectionName === FIRESTORE_COLLECTIONS.ALERTS) return safeRead(key, DEFAULT_ALERTS);
      if (collectionName === FIRESTORE_COLLECTIONS.PRESENCE) return prunePresence(safeRead(key, []));
      if (collectionName === FIRESTORE_COLLECTIONS.INVITES) return safeRead(key, []);
      if (collectionName === FIRESTORE_COLLECTIONS.CHAT_ROOMS) {
        return mergeChatRoomsWithDefaults(safeRead(key, DEFAULT_CHAT_ROOMS));
      }
      if (collectionName === FIRESTORE_COLLECTIONS.CHAT_MESSAGES) {
        const msgs = safeRead(key, []);
        return (Array.isArray(msgs) ? msgs : []).slice().sort(function (a, b) {
          const tA = Number(a && a.createdAtMs) || Date.parse((a && a.createdAt) || '') || 0;
          const tB = Number(b && b.createdAtMs) || Date.parse((b && b.createdAt) || '') || 0;
          return tA - tB;
        });
      }
      if (collectionName === FIRESTORE_COLLECTIONS.STICKERS) return safeRead(key, DEFAULT_STICKERS);
      if (collectionName === FIRESTORE_COLLECTIONS.MEDIA_LIBRARY) return safeRead(key, []);
      if (collectionName === FIRESTORE_COLLECTIONS.VALIDATION_LOGS) return mergeValidationWithDefaults(safeRead(key, DEFAULT_VALIDATION_ITEMS));
      const data = safeRead(key, []);
      return Array.isArray(data) ? data : [data];
    },

    async addItem(collectionName, item, options) {
      const strict = !options || options.strict !== false;
      const items = await this.getItems(collectionName);
      const now = new Date().toISOString();
      const created = Object.assign({}, item, {
        id: item.id || generateId(collectionName.slice(0, 3)),
        createdAt: item.createdAt || now,
        updatedAt: now,
      });
      items.push(created);
      safeWrite(resolveKey(collectionName), items);
      notify(collectionName, items);
      if (strict) {
        try {
          await syncDocToFirestoreStrict(collectionName, created.id, created);
        } catch (err) {
          throw createCloudContingencyError('Salvo apenas no cache local (falha ao gravar no Firestore)', err, true);
        }
      } else {
        syncDocToFirestore(collectionName, created.id, created);
      }
      return clone(created);
    },

    async updateItem(collectionName, id, partial, options) {
      const strict = !options || options.strict !== false;
      const items = await this.getItems(collectionName);
      const idx = items.findIndex(function (entry) { return entry.id === id; });
      if (idx === -1) {
        throw new Error('Registro não encontrado em ' + collectionName + ': ' + id);
      }
      items[idx] = Object.assign({}, items[idx], partial, {
        id: items[idx].id,
        updatedAt: new Date().toISOString(),
      });
      safeWrite(resolveKey(collectionName), items);
      notify(collectionName, items);
      if (strict) {
        try {
          await syncDocToFirestoreStrict(collectionName, items[idx].id, items[idx]);
        } catch (err) {
          throw createCloudContingencyError('Alteração salva apenas no cache local (falha no Firestore)', err, true);
        }
      } else {
        syncDocToFirestore(collectionName, items[idx].id, items[idx]);
      }
      return clone(items[idx]);
    },

    async deleteItem(collectionName, id, options) {
      const strict = !options || options.strict !== false;
      const items = await this.getItems(collectionName);
      const filtered = items.filter(function (entry) { return entry.id !== id; });
      safeWrite(resolveKey(collectionName), filtered);
      notify(collectionName, filtered);
      if (strict) {
        try {
          await deleteDocFromFirestoreStrict(collectionName, id);
        } catch (err) {
          throw createCloudContingencyError('Removido apenas no cache local (falha ao excluir no Firestore)', err, true);
        }
      } else {
        deleteDocFromFirestore(collectionName, id);
      }
      return true;
    },

    subscribe(collectionName, callback) {
      if (!listeners.has(collectionName)) {
        listeners.set(collectionName, new Set());
      }
      listeners.get(collectionName).add(callback);

      if (collectionName === FIRESTORE_COLLECTIONS.CONFIG) {
        this.getGlobalConfig().then(callback);
      } else if (collectionName === FIRESTORE_COLLECTIONS.VALIDATION_LOGS) {
        this.getValidationLogs().then(callback);
      } else {
        this.getItems(collectionName).then(callback);
      }

      return function unsubscribe() {
        const set = listeners.get(collectionName);
        if (set) set.delete(callback);
      };
    },

    // =========================================================================
    // Sessão Ativa e Presença Online
    // =========================================================================

    setSessionUserId(userId) {
      try {
        if (userId) {
          global.sessionStorage.setItem(SESSION_UID_KEY, userId);
        } else {
          global.sessionStorage.removeItem(SESSION_UID_KEY);
        }
      } catch (err) {
        console.warn('[QGDataService] sessionStorage indisponível:', err);
      }
      try {
        if (userId) {
          global.localStorage.setItem(SESSION_UID_KEY, userId);
        } else {
          global.localStorage.removeItem(SESSION_UID_KEY);
        }
      } catch (err) {
        console.warn('[QGDataService] localStorage de sessão indisponível:', err);
      }
    },

    getSessionUserId() {
      let uid = '';
      try {
        uid = global.sessionStorage.getItem(SESSION_UID_KEY) || '';
      } catch (err) {
        uid = '';
      }
      if (!uid) {
        try {
          uid = global.localStorage.getItem(SESSION_UID_KEY) || '';
          if (uid) {
            try {
              global.sessionStorage.setItem(SESSION_UID_KEY, uid);
            } catch (e) {}
          }
        } catch (err) {
          uid = '';
        }
      }
      return uid;
    },

    async getSessionUser() {
      const uid = this.getSessionUserId();
      if (!uid) return null;
      return this.fetchUserByIdWithFallback(uid);
    },

    async getActivePresence() {
      const active = prunePresence(safeRead(STORAGE_KEYS.PRESENCE, []));
      safeWrite(STORAGE_KEYS.PRESENCE, active);
      return active;
    },

    async setUserOnline(user) {
      if (!user || !user.id) return [];
      try {
        const nowMs = Date.now();
        const active = prunePresence(safeRead(STORAGE_KEYS.PRESENCE, [])).filter(function (p) {
          return p.userId !== user.id;
        });
        const entry = {
          userId: user.id,
          profileKind: user.profileKind || 'outro',
          displayName: user.displayName || user.username,
          rank: user.rank || 'Recruta',
          sex: user.sex || 'Masculino',
          avatarUrl: user.avatarUrl || '',
          lastSeenTs: nowMs,
        };
        active.push(entry);
        safeWrite(STORAGE_KEYS.PRESENCE, active);
        notify(FIRESTORE_COLLECTIONS.PRESENCE, active);
        syncDocToFirestore(FIRESTORE_COLLECTIONS.PRESENCE, user.id, entry);

        // Espelha presença online/último acesso também no perfil do Hub (hub_usuarios)
        this.syncHubUserFromLegacyUser(user, { online: true, ultimoAcessoMs: nowMs }, false);
        return clone(active);
      } catch (err) {
        console.warn('[QGDataService] Aviso ao registrar presença online:', err);
        return [];
      }
    },

    async setUserOffline(userId) {
      if (!userId) return [];
      const active = prunePresence(safeRead(STORAGE_KEYS.PRESENCE, [])).filter(function (p) {
        return p.userId !== userId;
      });
      safeWrite(STORAGE_KEYS.PRESENCE, active);
      notify(FIRESTORE_COLLECTIONS.PRESENCE, active);
      deleteDocFromFirestore(FIRESTORE_COLLECTIONS.PRESENCE, userId);

      try {
        const hubUsers = mergeHubUsersWithDefaults(
          safeRead(STORAGE_KEYS.HUB_USERS, []),
          safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS)
        );
        const idx = hubUsers.findIndex(function (hu) { return hu.id === userId; });
        if (idx !== -1) {
          hubUsers[idx] = normalizeHubUser(
            Object.assign({}, hubUsers[idx], { online: false, ultimoAcessoMs: Date.now() })
          );
          safeWrite(STORAGE_KEYS.HUB_USERS, hubUsers);
          notify(FIRESTORE_COLLECTIONS.HUB_USERS, hubUsers);
          syncDocToFirestore(FIRESTORE_COLLECTIONS.HUB_USERS, userId, hubUsers[idx]);
        }
      } catch (err) {
        console.warn('[QGDataService] Aviso ao atualizar offline em hub_usuarios:', err);
      }
      return clone(active);
    },

    subscribeToPresence(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.PRESENCE, callback);
    },

    // =========================================================================
    // Configuração Global do QG + Jogadores Brawl Stars
    // =========================================================================

    async getGlobalConfig() {
      ensureSeedData();
      bindHubFirestoreSnapshots();
      await hydrateCollectionFromFirestoreOnce(FIRESTORE_COLLECTIONS.CONFIG);
      const saved = safeRead(STORAGE_KEYS.CONFIG, DEFAULT_CONFIG);
      const merged = Object.assign({}, DEFAULT_CONFIG, saved, {
        version: BUILD_VERSION,
        developerMode: Boolean(saved && saved.developerMode),
        officialModules: Object.assign({}, DEFAULT_CONFIG.officialModules, (saved && saved.officialModules) || {}),
        moduleStages: Object.assign({}, DEFAULT_CONFIG.moduleStages, (saved && saved.moduleStages) || {}),
      });
      if (!Array.isArray(merged.brawlInviters) || merged.brawlInviters.length !== 3) {
        merged.brawlInviters = DEFAULT_CONFIG.brawlInviters.slice();
      }
      return merged;
    },

    async saveGlobalConfig(partial) {
      const current = await this.getGlobalConfig();
      const next = Object.assign({}, current, partial, {
        version: BUILD_VERSION,
        updatedAt: new Date().toISOString(),
      });
      safeWrite(STORAGE_KEYS.CONFIG, next);
      notify(FIRESTORE_COLLECTIONS.CONFIG, next);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CONFIG, 'global', next);
      } catch (err) {
        throw createCloudContingencyError('Configuração salva apenas no cache local (falha no Firestore)', err, true);
      }
      return clone(next);
    },

    subscribeToConfig(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.CONFIG, callback);
    },

    // =========================================================================
    // Usuários, Patentes, Permissões e Senha Brawl Stars
    // =========================================================================

    async getUsers() {
      return this.getItems(FIRESTORE_COLLECTIONS.USERS);
    },

    async getUserById(id) {
      const users = await this.getUsers();
      return users.find(function (u) { return u.id === id; }) || null;
    },

    getLocalUsersFallback() {
      ensureSeedData();
      return mergeUsersWithSystemDefaults(safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
    },

    async fetchUserByIdWithFallback(id) {
      const targetId = String(id || '').trim();
      if (!targetId) return null;
      const db = await ensureFirestoreBridgeReady(1800);
      if (db) {
        try {
          const docSnap = await withFirestoreTimeout(
            db.collection(FIRESTORE_COLLECTIONS.USERS).doc(targetId).get(),
            2200,
            'Timeout ao buscar usuário no Firestore.'
          );
          if (docSnapshotExists(docSnap)) {
            const remoteUser = normalizeUser(Object.assign({ id: docSnap.id }, docSnap.data()));
            const localUsers = mergeUsersWithSystemDefaults(safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
            const idx = localUsers.findIndex(function (u) { return u.id === remoteUser.id; });
            if (idx === -1) localUsers.push(remoteUser);
            else localUsers[idx] = remoteUser;
            safeWrite(STORAGE_KEYS.USERS, localUsers);
            return remoteUser;
          }
        } catch (err) {
          console.warn('[QGDataService] Fallback local ao buscar usuário no Firestore:', err);
        }
      }
      const localMatch = this.getLocalUsersFallback().find(function (u) { return u.id === targetId; });
      if (localMatch) return localMatch;
      return this.getUserById(targetId);
    },

    async getUserByProfileKind(kind) {
      const users = await this.getUsers();
      return users.find(function (u) { return u.profileKind === kind; }) || null;
    },

    async findUsersByPassword(password) {
      const clean = String(password || '').trim();
      if (!clean) return [];
      ensureSeedData();
      const localUsers = this.getLocalUsersFallback();
      let users = localUsers;
      try {
        await withFirestoreTimeout(
          hydrateCollectionFromFirestoreOnce(FIRESTORE_COLLECTIONS.USERS, 1500),
          1600,
          'Timeout curto na consulta de login.'
        );
        users = mergeUsersWithSystemDefaults(safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
      } catch (err) {
        console.warn('[QGDataService] Login validado com base local/padrão:', err);
        users = localUsers;
      }
      return users.filter(function (u) {
        return String(u.password || '').trim() === clean;
      });
    },

    async findUserByBrawlPassword(code) {
      const clean = String(code || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{4}$/.test(clean)) return null;
      ensureSeedData();
      let users = this.getLocalUsersFallback();
      try {
        await withFirestoreTimeout(
          hydrateCollectionFromFirestoreOnce(FIRESTORE_COLLECTIONS.USERS, 1500),
          1600,
          'Timeout curto na consulta Brawl Stars.'
        );
        users = mergeUsersWithSystemDefaults(safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
      } catch (err) {
        console.warn('[QGDataService] Brawl Stars validado com base local/padrão:', err);
      }
      return (
        users.find(function (u) {
          const canUseBrawl =
            u.approvalStatus === 'approved' &&
            (u.rank === 'General' || (u.permissions && u.permissions.configBrawlPassword));
          if (!canUseBrawl) return false;
          const userCode = String(u.brawlPassword || '').trim().toUpperCase();
          return /^[A-Z0-9]{4}$/.test(userCode) && userCode === clean;
        }) || null
      );
    },

    async addUser(userInput) {
      const existingUsers = await this.getUsers();
      const kind = userInput.profileKind || 'outro';
      if (kind === 'miguel' || kind === 'sophia') {
        const existingSpecial = existingUsers.find(function (u) {
          return u.profileKind === kind || u.id === kind;
        });
        if (existingSpecial) {
          const labelSpecial = kind === 'miguel' ? 'Miguel' : 'Sophia';
          throw new Error(
            'Já existe um cadastro para ' +
              labelSpecial +
              '. Clique em "Editar" na lista de integrantes para alterá-lo.'
          );
        }
      }

      const safeUsername = slugifyUsername(userInput.username || userInput.displayName || 'usuario') || generateId('usr');
      const duplicateUsername = existingUsers.find(function (u) {
        return String(u.username || '').toLowerCase() === safeUsername.toLowerCase();
      });
      if (duplicateUsername) {
        throw new Error('Já existe um usuário com o login "' + safeUsername + '". Escolha outro nome de usuário.');
      }

      const payload = normalizeUser(
        Object.assign({}, userInput, {
          id:
            userInput.id ||
            (kind === 'miguel' || kind === 'sophia' ? kind : generateId('usr')),
          username: safeUsername,
          displayName: (userInput.displayName || userInput.username || 'Integrante').trim(),
          brawlPassword: String(userInput.brawlPassword || '').trim().toUpperCase().slice(0, 4),
          personalPhotos: Array.isArray(userInput.personalPhotos) ? userInput.personalPhotos : [],
        })
      );
      const created = await this.addItem(FIRESTORE_COLLECTIONS.USERS, payload, { strict: true });
      this.syncHubUserFromLegacyUser(created, null, false);
      return created;
    },

    async updateUser(id, partial) {
      const users = await this.getItems(FIRESTORE_COLLECTIONS.USERS);
      const idx = users.findIndex(function (entry) { return entry.id === id; });
      if (idx === -1) {
        throw new Error('Registro não encontrado em ' + FIRESTORE_COLLECTIONS.USERS + ': ' + id);
      }

      const nextPartial = Object.assign({}, partial);
      if (Object.prototype.hasOwnProperty.call(nextPartial, 'username') && nextPartial.username) {
        const safeUsername = slugifyUsername(nextPartial.username);
        if (safeUsername) {
          const dup = users.find(function (u) {
            return u.id !== id && String(u.username || '').toLowerCase() === safeUsername.toLowerCase();
          });
          if (dup) {
            throw new Error('Já existe outro integrante com o login "' + safeUsername + '".');
          }
          nextPartial.username = safeUsername;
        }
      }
      if (Object.prototype.hasOwnProperty.call(nextPartial, 'brawlPassword')) {
        nextPartial.brawlPassword = String(nextPartial.brawlPassword || '')
          .trim()
          .toUpperCase()
          .slice(0, 4);
      }

      const mergedRaw = Object.assign({}, users[idx], nextPartial, {
        id: users[idx].id,
        updatedAt: new Date().toISOString(),
      });
      if (nextPartial.permissions) {
        const approve = Boolean(nextPartial.permissions.approvePending);
        mergedRaw.isResponsible = approve;
        if (!approve) {
          mergedRaw.responsibleFor = '';
        }
      }

      const normalized = normalizeUser(mergedRaw);
      users[idx] = normalized;
      safeWrite(resolveKey(FIRESTORE_COLLECTIONS.USERS), users);
      notify(FIRESTORE_COLLECTIONS.USERS, users);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.USERS, normalized.id, normalized);
      } catch (err) {
        throw createCloudContingencyError('Usuário salvo apenas no cache local (falha ao gravar no Firestore)', err, true);
      }
      this.syncHubUserFromLegacyUser(normalized, null, false);
      return clone(normalized);
    },

    async deleteUser(id) {
      await this.setUserOffline(id);
      return this.deleteItem(FIRESTORE_COLLECTIONS.USERS, id, { strict: true });
    },

    subscribeToUsers(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.USERS, callback);
    },

    getLocalUsersSnapshot() {
      ensureSeedData();
      return mergeUsersWithSystemDefaults(safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
    },

    getLocalHubUsersSnapshot() {
      ensureSeedData();
      const legacyUsers = mergeUsersWithSystemDefaults(safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS));
      return mergeHubUsersWithDefaults(safeRead(STORAGE_KEYS.HUB_USERS, []), legacyUsers);
    },

    getLocalProfileNotesSnapshot() {
      ensureSeedData();
      return (safeRead(STORAGE_KEYS.HUB_PROFILE_NOTES, []) || []).map(normalizeProfileNote).sort(function (a, b) {
        return (Number(b && b.criadoEmMs) || 0) - (Number(a && a.criadoEmMs) || 0);
      });
    },

    // =========================================================================
    // Hub Central: Base de Perfis (hub_usuarios), Amizades & Notificações (Etapa 1)
    // =========================================================================

    inferHubUserType: inferHubUserType,
    buildDefaultHubPermissions: buildDefaultHubPermissions,

    syncHubUserFromLegacyUser(legacyUser, extraPartial, strictWrite) {
      if (!legacyUser || !legacyUser.id) return null;
      const legacyUsers = safeRead(STORAGE_KEYS.USERS, DEFAULT_USERS);
      const list = mergeHubUsersWithDefaults(safeRead(STORAGE_KEYS.HUB_USERS, []), legacyUsers);
      const idx = list.findIndex(function (hu) { return hu.id === legacyUser.id; });
      const existing = idx !== -1 ? list[idx] : {};
      const nextHub = normalizeHubUser(
        Object.assign(
          {},
          existing,
          {
            id: legacyUser.id,
            nome: legacyUser.displayName || legacyUser.username || existing.nome,
            username: legacyUser.username || existing.username,
            sex: legacyUser.sex,
            rank: legacyUser.rank,
            profileKind: legacyUser.profileKind,
            signupOrigin: legacyUser.signupOrigin,
            brawlInviterName: legacyUser.brawlInviterName,
            isResponsible: legacyUser.isResponsible,
            avatarEmoji: legacyUser.avatarEmoji || existing.avatar,
            avatarUrl: legacyUser.avatarUrl !== undefined ? legacyUser.avatarUrl : existing.avatarUrl,
            permissions: legacyUser.permissions,
          },
          extraPartial || {}
        ),
        existing
      );
      if (idx === -1) list.push(nextHub);
      else list[idx] = nextHub;
      safeWrite(STORAGE_KEYS.HUB_USERS, list);
      notify(FIRESTORE_COLLECTIONS.HUB_USERS, list);
      if (strictWrite) {
        return syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_USERS, nextHub.id, nextHub).then(function () {
          return clone(nextHub);
        });
      }
      syncDocToFirestore(FIRESTORE_COLLECTIONS.HUB_USERS, nextHub.id, nextHub);
      return clone(nextHub);
    },

    async getHubUsers() {
      return this.getItems(FIRESTORE_COLLECTIONS.HUB_USERS);
    },

    async getHubUserById(userId) {
      const list = await this.getHubUsers();
      return list.find(function (hu) { return hu.id === userId; }) || null;
    },

    subscribeToHubUsers(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.HUB_USERS, callback);
    },

    async updateHubUserProfile(userId, partial) {
      const list = await this.getHubUsers();
      const idx = list.findIndex(function (hu) { return hu.id === userId; });
      const existing = idx !== -1 ? list[idx] : { id: userId };
      const updated = normalizeHubUser(
        Object.assign({}, existing, partial || {}, {
          id: userId,
          updatedAt: new Date().toISOString(),
        }),
        existing
      );
      if (idx === -1) list.push(updated);
      else list[idx] = updated;
      safeWrite(STORAGE_KEYS.HUB_USERS, list);
      notify(FIRESTORE_COLLECTIONS.HUB_USERS, list);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_USERS, updated.id, updated);
      } catch (err) {
        console.warn('[QGDataService] updateHubUserProfile salvo localmente:', err);
      }
      return clone(updated);
    },

    async getHubFriendships() {
      return this.getItems(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS);
    },

    subscribeToHubFriendships(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS, callback);
    },

    getConfirmedFriendsFromList(friendships, userId) {
      if (!userId) return [];
      return (Array.isArray(friendships) ? friendships : []).filter(function (fr) {
        const users = Array.isArray(fr && fr.usuarios) ? fr.usuarios : [];
        return fr && fr.status === 'aceito' && users.indexOf(userId) !== -1;
      });
    },

    getFriendshipRelation(friendships, uidA, uidB) {
      if (!uidA || !uidB || uidA === uidB) return null;
      const docId = getFriendshipDocId(uidA, uidB);
      return (
        (Array.isArray(friendships) ? friendships : []).find(function (fr) {
          if (!fr) return false;
          if (fr.id === docId) return true;
          const users = Array.isArray(fr.usuarios) ? fr.usuarios : [];
          return users.indexOf(uidA) !== -1 && users.indexOf(uidB) !== -1;
        }) || null
      );
    },

    async areUsersFriends(uidA, uidB) {
      const friendships = await this.getHubFriendships();
      const rel = this.getFriendshipRelation(friendships, uidA, uidB);
      return Boolean(rel && rel.status === 'aceito');
    },

    async getHubNotifications(userId) {
      const all = await this.getItems(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS);
      const sorted = (Array.isArray(all) ? all : []).slice().sort(function (a, b) {
        return (Number(b && b.createdAtMs) || 0) - (Number(a && a.createdAtMs) || 0);
      });
      if (!userId) return sorted;
      return sorted.filter(function (n) {
        return n && n.destinatarioId === userId;
      });
    },

    subscribeToHubNotifications(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, callback);
    },

    async sendFriendRequest(fromUser, toUser) {
      if (!fromUser || !fromUser.id || !toUser || !toUser.id) {
        throw new Error('Usuários inválidos para pedido de amizade.');
      }
      if (fromUser.id === toUser.id) {
        throw new Error('Você não pode enviar convite para si mesmo.');
      }

      const friendships = await this.getHubFriendships();
      const existing = this.getFriendshipRelation(friendships, fromUser.id, toUser.id);
      if (existing && existing.status === 'aceito') {
        throw new Error((toUser.nome || toUser.displayName) + ' já está na sua lista de amigos!');
      }
      if (existing && existing.status === 'pendente') {
        throw new Error('Já existe um pedido de amizade pendente com ' + (toUser.nome || toUser.displayName) + '.');
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const friendshipId = getFriendshipDocId(fromUser.id, toUser.id);
      const fromName = fromUser.nome || fromUser.displayName || fromUser.username || 'Integrante';
      const toName = toUser.nome || toUser.displayName || toUser.username || 'Integrante';

      const friendshipDoc = {
        id: friendshipId,
        usuarios: [fromUser.id, toUser.id].sort(),
        solicitanteId: fromUser.id,
        solicitanteNome: fromName,
        destinatarioId: toUser.id,
        destinatarioNome: toName,
        status: 'pendente',
        createdAtMs: nowMs,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const nextFriendships = friendships.filter(function (f) { return f.id !== friendshipId; });
      nextFriendships.push(friendshipDoc);
      safeWrite(STORAGE_KEYS.HUB_FRIENDSHIPS, nextFriendships);
      notify(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS, nextFriendships);

      const notifDoc = {
        id: generateId('ntf'),
        tipo: 'amizade',
        friendshipId: friendshipId,
        remetenteId: fromUser.id,
        remetenteNome: fromName,
        remetenteAvatar: fromUser.avatar || fromUser.avatarEmoji || '👤',
        remetenteAvatarUrl: fromUser.avatarUrl || '',
        destinatarioId: toUser.id,
        destinatarioNome: toName,
        titulo: 'Convite de Amizade',
        mensagem: fromName + ' quer ser seu amigo no QG do Papai!',
        status: 'pendente',
        lida: false,
        createdAtMs: nowMs,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const notifications = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      notifications.push(notifDoc);
      safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, notifications);
      notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifications);

      try {
        await Promise.all([
          syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS, friendshipDoc.id, friendshipDoc),
          syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifDoc.id, notifDoc),
        ]);
      } catch (err) {
        console.warn('[QGDataService] Pedido de amizade salvo localmente (Firestore pendente):', err);
      }

      return { friendship: clone(friendshipDoc), notification: clone(notifDoc) };
    },

    async respondToHubInvite(notif, accept, actingUser) {
      if (!notif) throw new Error('Convite não encontrado.');
      const nextStatus = accept ? 'aceito' : 'recusado';
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const actorId = (actingUser && actingUser.id) || notif.destinatarioId || '';
      const actorName =
        (actingUser && (actingUser.nome || actingUser.displayName || actingUser.username)) ||
        notif.destinatarioNome ||
        'Integrante';

      const friendships = await this.getHubFriendships();
      const friendshipId =
        notif.friendshipId ||
        getFriendshipDocId(notif.remetenteId, notif.destinatarioId);
      let updatedFriendship = null;
      const nextFriendships = friendships.slice();
      const fIdx = nextFriendships.findIndex(function (f) { return f.id === friendshipId; });
      if (notif.tipo === 'amizade') {
        if (fIdx !== -1) {
          updatedFriendship = Object.assign({}, nextFriendships[fIdx], {
            status: nextStatus,
            updatedAt: nowIso,
            respondedAtMs: nowMs,
          });
          nextFriendships[fIdx] = updatedFriendship;
        } else if (notif.remetenteId && notif.destinatarioId) {
          updatedFriendship = {
            id: friendshipId,
            usuarios: [notif.remetenteId, notif.destinatarioId].sort(),
            solicitanteId: notif.remetenteId,
            solicitanteNome: notif.remetenteNome || 'Integrante',
            destinatarioId: notif.destinatarioId,
            destinatarioNome: actorName,
            status: nextStatus,
            createdAtMs: notif.createdAtMs || nowMs,
            respondedAtMs: nowMs,
            createdAt: notif.createdAt || nowIso,
            updatedAt: nowIso,
          };
          nextFriendships.push(updatedFriendship);
        }
        safeWrite(STORAGE_KEYS.HUB_FRIENDSHIPS, nextFriendships);
        notify(FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS, nextFriendships);
      }

      let updatedRoom = null;
      if ((notif.tipo === 'convite_sala' || notif.tipo === 'chat') && notif.salaId && actorId) {
        const rooms = await this.getChatRooms();
        const rIdx = rooms.findIndex(function (r) { return r.id === notif.salaId; });
        if (rIdx !== -1) {
          const targetRoom = normalizeChatRoom(rooms[rIdx]);
          if (accept && (targetRoom.status === 'expired' || targetRoom.status === 'ended')) {
            throw new Error('Esta sala temporária já foi encerrada ou expirou.');
          }
          const pendingInviteUserIds = targetRoom.pendingInviteUserIds.filter(function (uid) {
            return uid !== actorId;
          });
          const participants = targetRoom.participants.slice();
          const invitedUserIds = targetRoom.invitedUserIds.slice();
          const approvedVisitorIds = targetRoom.approvedVisitorIds.slice();

          if (accept) {
            if (participants.indexOf(actorId) === -1) participants.push(actorId);
            if (approvedVisitorIds.indexOf(actorId) === -1) approvedVisitorIds.push(actorId);
            if (targetRoom.isPrivate && invitedUserIds.indexOf(actorId) === -1) {
              invitedUserIds.push(actorId);
            }
          }

          updatedRoom = Object.assign({}, targetRoom, {
            pendingInviteUserIds: pendingInviteUserIds,
            participants: participants,
            invitedUserIds: invitedUserIds,
            approvedVisitorIds: approvedVisitorIds,
            isActive: accept ? true : targetRoom.isActive,
            lastActivityAtMs: accept ? nowMs : targetRoom.lastActivityAtMs,
            expiresAtMs:
              accept && !targetRoom.isFixed
                ? nowMs + (targetRoom.tempInactivityMs || DEFAULT_TEMP_ROOM_INACTIVITY_MS)
                : targetRoom.expiresAtMs,
            updatedAt: nowIso,
          });
          rooms[rIdx] = updatedRoom;
          safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
          notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
        }
      }

      let updatedTempMatch = null;
      if ((notif.tipo === 'convite_partida' || notif.tipo === 'jogo') && notif.partidaId && actorId) {
        const matches = await this.getTempMatches();
        const mIdx = matches.findIndex(function (m) { return m.id === notif.partidaId; });
        if (mIdx === -1) {
          if (accept) {
            throw new Error('Esta partida temporária já foi encerrada ou removida.');
          }
        } else {
          const targetMatch = normalizeTempMatch(matches[mIdx]);
          if (accept && targetMatch.status === 'encerrada') {
            throw new Error('Esta partida temporária já foi encerrada.');
          }
          const nextPendentes = targetMatch.pendentesIds.filter(function (uid) { return uid !== actorId; });
          const nextConfirmados = targetMatch.confirmadosIds.slice();
          const nextRecusados = targetMatch.recusadosIds.filter(function (uid) { return uid !== actorId; });

          if (accept) {
            if (nextConfirmados.indexOf(actorId) === -1) nextConfirmados.push(actorId);
          } else {
            if (nextRecusados.indexOf(actorId) === -1) nextRecusados.push(actorId);
          }

          updatedTempMatch = normalizeTempMatch(
            Object.assign({}, targetMatch, {
              pendentesIds: nextPendentes,
              confirmadosIds: nextConfirmados,
              recusadosIds: nextRecusados,
              ultimaAtividadeMs: nowMs,
              updatedAt: nowIso,
            })
          );
          matches[mIdx] = updatedTempMatch;
          safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, matches);
          notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches);
        }
      }

      const notifications = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      let updatedNotif = null;
      const nextNotifications = notifications.map(function (n) {
        if (n.id === notif.id) {
          updatedNotif = Object.assign({}, n, {
            status: nextStatus,
            lida: true,
            updatedAt: nowIso,
            respondedAtMs: nowMs,
          });
          return updatedNotif;
        }
        return n;
      });

      let feedbackNotif = null;
      if (notif.tipo === 'amizade' && accept && notif.remetenteId) {
        feedbackNotif = {
          id: generateId('ntf'),
          tipo: 'sistema',
          friendshipId: friendshipId,
          remetenteId: notif.destinatarioId,
          remetenteNome: actorName,
          remetenteAvatar: (actingUser && (actingUser.avatar || actingUser.avatarEmoji)) || '🤝',
          remetenteAvatarUrl: (actingUser && actingUser.avatarUrl) || '',
          destinatarioId: notif.remetenteId,
          destinatarioNome: notif.remetenteNome || '',
          titulo: 'Amizade confirmada!',
          mensagem: actorName + ' aceitou seu pedido de amizade no QG!',
          status: 'aceito',
          lida: false,
          createdAtMs: nowMs,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextNotifications.push(feedbackNotif);
      } else if ((notif.tipo === 'convite_sala' || notif.tipo === 'chat') && notif.remetenteId) {
        const roomLabel = (updatedRoom && updatedRoom.defaultName) || notif.salaNome || 'Sala de Chat';
        feedbackNotif = {
          id: generateId('ntf'),
          tipo: 'sistema',
          salaId: notif.salaId || '',
          salaNome: roomLabel,
          remetenteId: actorId,
          remetenteNome: actorName,
          remetenteAvatar: (actingUser && (actingUser.avatar || actingUser.avatarEmoji)) || '💬',
          remetenteAvatarUrl: (actingUser && actingUser.avatarUrl) || '',
          destinatarioId: notif.remetenteId,
          destinatarioNome: notif.remetenteNome || '',
          titulo: accept ? 'Convite de sala aceito!' : 'Convite de sala recusado',
          mensagem: accept
            ? actorName + ' aceitou seu convite e entrou na sala "' + roomLabel + '"!'
            : actorName + ' recusou o convite para a sala "' + roomLabel + '".',
          status: nextStatus,
          lida: false,
          createdAtMs: nowMs,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextNotifications.push(feedbackNotif);
      } else if ((notif.tipo === 'convite_partida' || notif.tipo === 'jogo') && notif.remetenteId) {
        const matchLabel =
          (updatedTempMatch && (updatedTempMatch.titulo || updatedTempMatch.jogoLabel)) ||
          notif.tituloPartida ||
          notif.jogoLabel ||
          'Partida';
        feedbackNotif = {
          id: generateId('ntf'),
          tipo: 'sistema',
          partidaId: notif.partidaId || '',
          remetenteId: actorId,
          remetenteNome: actorName,
          remetenteAvatar: (actingUser && (actingUser.avatar || actingUser.avatarEmoji)) || '🎮',
          remetenteAvatarUrl: (actingUser && actingUser.avatarUrl) || '',
          destinatarioId: notif.remetenteId,
          destinatarioNome: notif.remetenteNome || '',
          titulo: accept ? 'Presença confirmada na partida!' : 'Convite de partida recusado',
          mensagem: accept
            ? actorName + ' confirmou presença na partida "' + matchLabel + '"!'
            : actorName + ' recusou o convite para a partida "' + matchLabel + '".',
          status: nextStatus,
          lida: false,
          createdAtMs: nowMs,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        nextNotifications.push(feedbackNotif);
      }

      safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, nextNotifications);
      notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, nextNotifications);

      try {
        const ops = [];
        if (updatedFriendship) {
          ops.push(
            syncDocToFirestoreStrict(
              FIRESTORE_COLLECTIONS.HUB_FRIENDSHIPS,
              updatedFriendship.id,
              updatedFriendship
            )
          );
        }
        if (updatedRoom) {
          ops.push(
            syncDocToFirestoreStrict(
              FIRESTORE_COLLECTIONS.CHAT_ROOMS,
              updatedRoom.id,
              updatedRoom
            )
          );
        }
        if (updatedTempMatch) {
          ops.push(
            syncDocToFirestoreStrict(
              FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES,
              updatedTempMatch.id,
              updatedTempMatch
            )
          );
        }
        if (updatedNotif) {
          ops.push(
            syncDocToFirestoreStrict(
              FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS,
              updatedNotif.id,
              updatedNotif
            )
          );
        }
        if (feedbackNotif) {
          ops.push(
            syncDocToFirestoreStrict(
              FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS,
              feedbackNotif.id,
              feedbackNotif
            )
          );
        }
        await Promise.all(ops);
      } catch (err) {
        console.warn('[QGDataService] Resposta de convite salva localmente (Firestore pendente):', err);
      }

      return {
        friendship: updatedFriendship,
        notification: updatedNotif,
        room: updatedRoom,
        tempMatch: updatedTempMatch,
      };
    },

    async markHubNotificationRead(notifId) {
      if (!notifId) return false;
      const notifications = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      let target = null;
      const next = notifications.map(function (n) {
        if (n.id !== notifId) return n;
        target = Object.assign({}, n, { lida: true, updatedAt: new Date().toISOString() });
        return target;
      });
      if (!target) return false;
      safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, next);
      notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, next);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, target.id, target);
      return true;
    },

    async markAllHubNotificationsRead(userId) {
      if (!userId) return 0;
      const notifications = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      const nowIso = new Date().toISOString();
      const changed = [];
      const next = notifications.map(function (n) {
        if (n && n.destinatarioId === userId && !n.lida) {
          const upd = Object.assign({}, n, { lida: true, updatedAt: nowIso });
          changed.push(upd);
          return upd;
        }
        return n;
      });
      if (changed.length > 0) {
        safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, next);
        notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, next);
        changed.forEach(function (upd) {
          syncDocToFirestore(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, upd.id, upd);
        });
      }
      return changed.length;
    },

    // =========================================================================
    // Mural de Recados do Perfil (dev 4.0.1 — Privacidade Estrita & Resposta Cruzada)
    // =========================================================================

    async getProfileNotes() {
      return this.getItems(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES);
    },

    subscribeToProfileNotes(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, callback);
    },

    filterVisibleProfileNotes(allNotes, targetProfileId, viewerUser, isMasterOverride) {
      const list = Array.isArray(allNotes) ? allNotes : [];
      const targetId = String(targetProfileId || '').trim();
      const viewerId =
        typeof viewerUser === 'string'
          ? String(viewerUser).trim()
          : viewerUser && viewerUser.id
          ? String(viewerUser.id)
          : '';
      const isMaster = Boolean(
        isMasterOverride ||
          (viewerUser &&
            typeof viewerUser === 'object' &&
            (viewerUser.rank === 'General' ||
              viewerUser.profileKind === 'papai' ||
              viewerUser.tipoUsuario === 'master' ||
              (viewerUser.permissions && viewerUser.permissions.adminMaster) ||
              (viewerUser.permissoes && viewerUser.permissoes.acessoTotalMaster)))
      );

      return list
        .filter(function (note) {
          if (!note) return false;
          if (targetId && note.perfilDestinoId !== targetId) return false;
          if (isMaster) return true;
          if (viewerId && note.perfilDestinoId === viewerId) return true;
          if (note.visibilidade === 'publico') return true;
          if (viewerId && note.autorId === viewerId) return true;
          return false;
        })
        .sort(function (a, b) {
          return (Number(b && b.criadoEmMs) || 0) - (Number(a && a.criadoEmMs) || 0);
        });
    },

    async createProfileNote(payload) {
      const data = payload || {};
      const targetId = String(data.perfilDestinoId || '').trim();
      const autorUser = data.autorUser || null;
      const texto = String(data.texto || '').trim().slice(0, 500);
      if (!targetId) throw new Error('Perfil de destino inválido para o recado.');
      if (!autorUser || !autorUser.id) throw new Error('Faça login para enviar um recado.');
      if (!texto) throw new Error('Escreva um recado antes de enviar.');

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const autorNome = autorUser.nome || autorUser.displayName || autorUser.username || 'Integrante';
      const autorAvatar = autorUser.avatar || autorUser.avatarEmoji || '👤';
      const autorAvatarUrl = autorUser.avatarUrl || '';
      const isReply = Boolean(data.respostaParaRecadoId);

      const noteDoc = normalizeProfileNote({
        id: generateId('rec'),
        perfilDestinoId: targetId,
        autorId: autorUser.id,
        autorNome: autorNome,
        autorAvatar: autorAvatar,
        autorAvatarUrl: autorAvatarUrl,
        texto: texto,
        visibilidade: 'privado',
        criadoEmMs: nowMs,
        createdAt: nowIso,
        updatedAt: nowIso,
        respostaParaRecadoId: data.respostaParaRecadoId || '',
        respostaParaAutorId: data.respostaParaAutorId || '',
        respostaParaTextoResumo: data.respostaParaTextoResumo || '',
      });

      const currentNotes = await this.getProfileNotes();
      const nextNotes = [noteDoc].concat(currentNotes.filter(function (n) { return n.id !== noteDoc.id; }));
      safeWrite(STORAGE_KEYS.HUB_PROFILE_NOTES, nextNotes);
      notify(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, nextNotes);

      let notifDoc = null;
      if (autorUser.id !== targetId) {
        notifDoc = {
          id: generateId('ntf'),
          tipo: 'recado_perfil',
          perfilDestinoId: targetId,
          recadoId: noteDoc.id,
          remetenteId: autorUser.id,
          remetenteNome: autorNome,
          remetenteAvatar: autorAvatar,
          remetenteAvatarUrl: autorAvatarUrl,
          destinatarioId: targetId,
          destinatarioNome: String(data.perfilDestinoNome || ''),
          titulo: isReply ? 'Resposta recebida no seu perfil' : 'Novo recado no seu perfil',
          mensagem: isReply
            ? autorNome + ' respondeu ao seu recado diretamente no seu perfil (privado).'
            : autorNome + ' deixou um novo recado privado no seu perfil.',
          status: 'info',
          lida: false,
          createdAtMs: nowMs,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        const notifications = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
        notifications.push(notifDoc);
        safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, notifications);
        notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifications);
      }

      try {
        const ops = [
          syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, noteDoc.id, noteDoc),
        ];
        if (notifDoc) {
          ops.push(syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifDoc.id, notifDoc));
        }
        await Promise.all(ops);
      } catch (err) {
        console.warn('[QGDataService] Recado salvo localmente (Firestore pendente):', err);
      }

      return clone(noteDoc);
    },

    async setProfileNoteVisibility(noteId, visibility, actingUser) {
      if (!noteId) throw new Error('Recado não encontrado.');
      const nextVis = visibility === 'publico' ? 'publico' : 'privado';
      const notes = await this.getProfileNotes();
      const target = notes.find(function (n) { return n.id === noteId; });
      if (!target) throw new Error('Recado não encontrado.');

      const isMaster = Boolean(
        actingUser &&
          (actingUser.rank === 'General' ||
            actingUser.profileKind === 'papai' ||
            actingUser.tipoUsuario === 'master' ||
            (actingUser.permissions && actingUser.permissions.adminMaster) ||
            (actingUser.permissoes && actingUser.permissoes.acessoTotalMaster))
      );
      const isOwner = Boolean(actingUser && actingUser.id === target.perfilDestinoId);
      if (!isMaster && !isOwner) {
        throw new Error('Somente o dono do perfil ou o Papai (Master) pode alterar a privacidade deste recado.');
      }

      const updated = normalizeProfileNote(
        Object.assign({}, target, {
          visibilidade: nextVis,
          updatedAt: new Date().toISOString(),
        })
      );
      const nextNotes = notes.map(function (n) { return n.id === noteId ? updated : n; });
      safeWrite(STORAGE_KEYS.HUB_PROFILE_NOTES, nextNotes);
      notify(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, nextNotes);

      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, updated.id, updated);
      } catch (err) {
        console.warn('[QGDataService] Alteração de privacidade salva localmente:', err);
      }

      return clone(updated);
    },

    async deleteProfileNote(noteId, actingUser) {
      if (!noteId) throw new Error('Recado não encontrado.');
      const notes = await this.getProfileNotes();
      const target = notes.find(function (n) { return n.id === noteId; });
      if (!target) return false;

      const isMaster = Boolean(
        actingUser &&
          (actingUser.rank === 'General' ||
            actingUser.profileKind === 'papai' ||
            actingUser.tipoUsuario === 'master' ||
            (actingUser.permissions && actingUser.permissions.adminMaster) ||
            (actingUser.permissoes && actingUser.permissoes.acessoTotalMaster))
      );
      const isOwner = Boolean(actingUser && actingUser.id === target.perfilDestinoId);
      if (!isMaster && !isOwner) {
        throw new Error('Somente o dono do perfil ou o Papai (Master) pode excluir este recado.');
      }

      const nextNotes = notes.filter(function (n) { return n.id !== noteId; });
      safeWrite(STORAGE_KEYS.HUB_PROFILE_NOTES, nextNotes);
      notify(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, nextNotes);

      try {
        await deleteDocFromFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_PROFILE_NOTES, noteId);
      } catch (err) {
        console.warn('[QGDataService] Exclusão de recado aplicada localmente:', err);
      }

      return true;
    },

    async replyToProfileNote(originalNoteOrId, actingUserOrReplyText, replyTextOrActingUser) {
      let originalNoteId = '';
      let actingUser = null;
      let replyText = '';

      if (originalNoteOrId && typeof originalNoteOrId === 'object') {
        originalNoteId = String(originalNoteOrId.id || '').trim();
        if (typeof actingUserOrReplyText === 'string') {
          replyText = actingUserOrReplyText;
          actingUser = replyTextOrActingUser || null;
        } else {
          actingUser = actingUserOrReplyText || null;
          replyText = String(replyTextOrActingUser || '');
        }
      } else {
        originalNoteId = String(originalNoteOrId || '').trim();
        if (typeof actingUserOrReplyText === 'string') {
          replyText = actingUserOrReplyText;
          actingUser = replyTextOrActingUser || null;
        } else {
          actingUser = actingUserOrReplyText || null;
          replyText = String(replyTextOrActingUser || '');
        }
      }

      if (!originalNoteId) throw new Error('Recado original não encontrado.');
      const notes = await this.getProfileNotes();
      const original = notes.find(function (n) { return n.id === originalNoteId; });
      if (!original) throw new Error('Recado original não encontrado.');

      const isMaster = Boolean(
        actingUser &&
          (actingUser.rank === 'General' ||
            actingUser.profileKind === 'papai' ||
            actingUser.tipoUsuario === 'master' ||
            (actingUser.permissions && actingUser.permissions.adminMaster) ||
            (actingUser.permissoes && actingUser.permissoes.acessoTotalMaster))
      );
      const isOwner = Boolean(actingUser && actingUser.id === original.perfilDestinoId);
      if (!isMaster && !isOwner) {
        throw new Error('Somente o dono do perfil ou o Papai (Master) pode responder a este recado.');
      }
      if (!original.autorId) {
        throw new Error('Autor do recado original não identificado.');
      }

      const cleanReply = String(replyText || '').trim();
      if (!cleanReply) {
        throw new Error('Escreva sua resposta antes de enviar.');
      }

      return this.createProfileNote({
        perfilDestinoId: original.autorId,
        perfilDestinoNome: original.autorNome || '',
        autorUser: actingUser,
        texto: cleanReply,
        respostaParaRecadoId: original.id,
        respostaParaAutorId: original.autorId,
        respostaParaTextoResumo: String(original.texto || '').slice(0, 90),
      });
    },

    async getRanks() {
      const items = await this.getItems(FIRESTORE_COLLECTIONS.RANKS);
      return mergeRanksWithDefaults(items);
    },

    subscribeToRanks(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.RANKS, callback);
    },

    async createRank(input) {
      const rawName = String((input && (input.name || input.label)) || '').trim();
      if (!rawName) {
        throw new Error('Informe o nome da nova patente.');
      }
      const cleanLabel = rawName.replace(/[\/\\#?]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!cleanLabel) {
        throw new Error('Nome de patente inválido.');
      }

      const ranks = await this.getRanks();
      const duplicate = ranks.find(function (r) {
        return (
          String(r.id).toLowerCase() === cleanLabel.toLowerCase() ||
          String(r.label).toLowerCase() === cleanLabel.toLowerCase()
        );
      });
      if (duplicate) {
        throw new Error('Já existe uma patente chamada "' + duplicate.label + '".');
      }

      const copyFrom = (input && input.copyFromRank) || 'Soldado';
      const basePermissions = getDefaultPermissionsForRank(copyFrom);
      const maxOrder = ranks.reduce(function (acc, r) {
        return Math.max(acc, Number(r.order) || 0);
      }, 5);

      const created = normalizeRankDefinition(
        {
          id: cleanLabel,
          label: cleanLabel,
          order: maxOrder + 1,
          scope: 'outros',
          isSystem: false,
          permissions: basePermissions,
          updatedAt: new Date().toISOString(),
        },
        maxOrder + 1
      );

      ranks.push(created);
      const merged = mergeRanksWithDefaults(ranks);
      safeWrite(STORAGE_KEYS.RANKS, merged);
      notify(FIRESTORE_COLLECTIONS.RANKS, merged);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.RANKS, created.id, created);
      } catch (err) {
        throw createCloudContingencyError('Patente salva apenas no cache local (falha no Firestore)', err, true);
      }
      return clone(created);
    },

    async previewRankPermissionChanges(rankId, nextPermissionsRaw) {
      const ranks = await this.getRanks();
      const rankObj = ranks.find(function (r) {
        return r.id === rankId || r.label === rankId;
      });
      if (!rankObj) {
        throw new Error('Patente não encontrada: ' + rankId);
      }

      const prevPerms = normalizeRankPermissions(rankObj.id, rankObj.permissions);
      const nextPerms = normalizeRankPermissions(rankObj.id, nextPermissionsRaw);
      const addedKeys = [];
      const removedKeys = [];

      PERMISSIONS_CATALOG.forEach(function (perm) {
        const had = Boolean(prevPerms[perm.key]);
        const hasNext = Boolean(nextPerms[perm.key]);
        if (!had && hasNext) addedKeys.push(perm.key);
        else if (had && !hasNext) removedKeys.push(perm.key);
      });

      const users = await this.getUsers();
      const affectedUsers = users.filter(function (u) {
        return u.rank === rankObj.id;
      });

      const affectedRemovals = [];
      affectedUsers.forEach(function (user) {
        removedKeys.forEach(function (permKey) {
          const permMeta = PERMISSIONS_CATALOG.find(function (p) { return p.key === permKey; });
          const userHasPerm = Boolean(user.permissions && user.permissions[permKey]);
          const hadExceptionTrue = Boolean(
            user.permissionExceptions && user.permissionExceptions[permKey] === true
          );
          if (userHasPerm || hadExceptionTrue) {
            affectedRemovals.push({
              occurrenceKey: user.id + '::' + permKey,
              userId: user.id,
              displayName: user.displayName || user.username,
              username: user.username,
              profileKind: user.profileKind || 'outro',
              permKey: permKey,
              permLabel: permMeta ? permMeta.label : permKey,
              isPreviousException: hadExceptionTrue,
            });
          }
        });
      });

      return {
        rank: clone(rankObj),
        prevPermissions: prevPerms,
        nextPermissions: nextPerms,
        addedKeys: addedKeys,
        removedKeys: removedKeys,
        affectedUsersCount: affectedUsers.length,
        affectedRemovals: affectedRemovals,
      };
    },

    async saveRankPermissions(rankId, nextPermissionsRaw, options) {
      const opts = options || {};
      const mode = opts.mode === 'force' ? 'force' : 'with_exceptions';
      const decisions = opts.decisions && typeof opts.decisions === 'object' ? opts.decisions : {};

      const preview = await this.previewRankPermissionChanges(rankId, nextPermissionsRaw);
      const targetRank = preview.rank;
      const nextPerms = preview.nextPermissions;
      const addedKeys = preview.addedKeys;
      const removedKeys = preview.removedKeys;

      const ranks = await this.getRanks();
      const nowIso = new Date().toISOString();
      const updatedRank = normalizeRankDefinition(
        Object.assign({}, targetRank, {
          permissions: nextPerms,
          updatedAt: nowIso,
        }),
        targetRank.order
      );

      const nextRanks = ranks.map(function (r) {
        return r.id === updatedRank.id ? updatedRank : r;
      });
      safeWrite(STORAGE_KEYS.RANKS, nextRanks);
      notify(FIRESTORE_COLLECTIONS.RANKS, nextRanks);

      const users = await this.getUsers();
      let updatedUsersCount = 0;
      let clearedExceptionsCount = 0;
      let keptExceptionsCount = 0;
      let removedPermsCount = 0;
      const usersToSync = [];

      const nextUsers = users.map(function (user) {
        if (user.rank !== updatedRank.id) return user;

        updatedUsersCount += 1;
        const previousExceptionsCount = user.permissionExceptions
          ? Object.keys(user.permissionExceptions).length
          : 0;

        let nextUserPerms;
        if (mode === 'force') {
          clearedExceptionsCount += previousExceptionsCount;
          nextUserPerms = Object.assign({}, nextPerms, {
            meet: true,
            adminMaster: updatedRank.id === 'General' || user.profileKind === 'papai',
          });
        } else {
          nextUserPerms = Object.assign({}, nextPerms, user.permissions || {});
          addedKeys.forEach(function (k) {
            nextUserPerms[k] = true;
          });
          removedKeys.forEach(function (k) {
            const decisionKey = user.id + '::' + k;
            const decision = decisions[decisionKey];
            if (decision === 'keep') {
              nextUserPerms[k] = true;
              keptExceptionsCount += 1;
            } else {
              if (user.permissions && user.permissions[k]) {
                removedPermsCount += 1;
              }
              nextUserPerms[k] = false;
            }
          });
          nextUserPerms.meet = true;
          nextUserPerms.adminMaster = updatedRank.id === 'General' || user.profileKind === 'papai';
        }

        const nextExceptions =
          mode === 'force' ? {} : computePermissionExceptions(nextPerms, nextUserPerms);
        const canApprove = Boolean(nextUserPerms.approvePending) && updatedRank.id !== 'General';

        const updatedUser = Object.assign({}, user, {
          permissions: nextUserPerms,
          permissionExceptions: nextExceptions,
          isResponsible: canApprove,
          responsibleFor: canApprove ? user.responsibleFor || 'miguel' : '',
          updatedAt: nowIso,
        });

        usersToSync.push(updatedUser);
        return updatedUser;
      });

      safeWrite(STORAGE_KEYS.USERS, nextUsers);
      notify(FIRESTORE_COLLECTIONS.USERS, nextUsers);

      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.RANKS, updatedRank.id, updatedRank);
        await Promise.all(
          usersToSync.map(function (u) {
            return syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.USERS, u.id, u);
          })
        );
      } catch (err) {
        throw createCloudContingencyError('Patente e usuários salvos apenas no cache local (falha no Firestore)', err, true);
      }

      return {
        mode: mode,
        rank: clone(updatedRank),
        updatedUsersCount: updatedUsersCount,
        clearedExceptionsCount: clearedExceptionsCount,
        keptExceptionsCount: keptExceptionsCount,
        removedPermsCount: removedPermsCount,
      };
    },

    // =========================================================================
    // Convites (Padrão & Brawl Stars) e Aprovações
    // =========================================================================

    async getInvites() {
      return this.getItems(FIRESTORE_COLLECTIONS.INVITES);
    },

    subscribeToInvites(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.INVITES, callback);
    },

    async createInvite(params) {
      const creatorKind =
        params.createdByKind === 'sophia'
          ? 'sophia'
          : params.createdByKind === 'miguel'
          ? 'miguel'
          : params.createdByKind === 'papai'
          ? 'papai'
          : 'outro';
      const rawPrefix =
        creatorKind === 'miguel'
          ? 'MIG'
          : creatorKind === 'sophia'
          ? 'SOP'
          : creatorKind === 'papai'
          ? 'QGP'
          : slugifyUsername(params.createdByName || 'QGU').toUpperCase().slice(0, 3) || 'QGU';
      const prefix = rawPrefix.padEnd(3, 'G');
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const code = prefix + '-' + randomNum;

      return this.addItem(FIRESTORE_COLLECTIONS.INVITES, {
        code: code,
        createdByUserId: params.createdByUserId || '',
        createdByKind: creatorKind,
        createdByName: params.createdByName || 'Integrante',
        guestHintName: (params.guestHintName || '').trim(),
        status: 'open',
        registeredUserId: '',
        approvedByName: '',
      });
    },

    async getInviteByCode(code) {
      const clean = String(code || '').trim().toUpperCase();
      if (!clean) return null;
      const invites = await this.getInvites();
      return invites.find(function (inv) { return String(inv.code || '').toUpperCase() === clean; }) || null;
    },

    async submitInviteRegistration(code, formInput) {
      const invite = await this.getInviteByCode(code);
      if (!invite) throw new Error('Código de convite não encontrado.');
      if (invite.status !== 'open') throw new Error('Este convite já foi utilizado.');

      const newUser = await this.addUser({
        profileKind: 'outro',
        username: formInput.username,
        displayName: formInput.displayName,
        sex: formInput.sex || 'Masculino',
        rank: 'Recruta',
        password: formInput.password,
        avatarUrl: '',
        approvalStatus: 'pending',
        invitedBy: invite.createdByKind,
        signupOrigin: 'invite_code',
        inviteId: invite.id,
        permissions: getDefaultPermissionsForRank('Recruta'),
      });

      await this.updateItem(FIRESTORE_COLLECTIONS.INVITES, invite.id, {
        status: 'pending_approval',
        registeredUserId: newUser.id,
        registeredDisplayName: newUser.displayName,
      });

      return { user: newUser, invite: invite };
    },

    async submitBrawlStarsRegistration(brawlCode, formInput) {
      const owner = await this.findUserByBrawlPassword(brawlCode);
      if (!owner) {
        throw new Error('Senha Brawl Stars inválida ou expirada.');
      }

      const inviterName = String(formInput.inviterName || '').trim();
      const inviterLower = inviterName.toLowerCase();
      let invitedByKind = owner.profileKind || 'papai';
      if (inviterLower.indexOf('miguel') !== -1) invitedByKind = 'miguel';
      else if (inviterLower.indexOf('sophia') !== -1) invitedByKind = 'sophia';

      const newUser = await this.addUser({
        profileKind: 'outro',
        username: formInput.username,
        displayName: formInput.displayName,
        sex: formInput.sex || 'Masculino',
        rank: 'Recruta',
        password: formInput.password,
        avatarUrl: '',
        approvalStatus: 'pending',
        invitedBy: invitedByKind,
        brawlInviterName: inviterName || owner.displayName,
        signupOrigin: 'brawl_stars',
        permissions: getDefaultPermissionsForRank('Recruta'),
      });

      await this.addAlert(
        '⭐ Brawl Stars (' + (inviterName || owner.displayName) + ')',
        newUser.displayName + ' solicitou entrada no QG via Brawl Stars.',
        'brawl_signup'
      );

      return { user: newUser, owner: owner };
    },

    canUserApprovePending(approver, pendingUser) {
      if (!approver || !pendingUser) return false;
      if (approver.rank === 'General' || approver.profileKind === 'papai') return true;
      const hasApprovePerm =
        Boolean(approver.isResponsible) ||
        Boolean(approver.permissions && approver.permissions.approvePending);
      if (
        approver.approvalStatus === 'approved' &&
        hasApprovePerm &&
        approver.responsibleFor &&
        pendingUser.invitedBy === approver.responsibleFor
      ) {
        return true;
      }
      return false;
    },

    async approvePendingUser(pendingUserId, approverUser) {
      const target = await this.getUserById(pendingUserId);
      if (!target) throw new Error('Usuário pendente não encontrado.');
      if (!this.canUserApprovePending(approverUser, target)) {
        throw new Error('Você não tem permissão para aprovar este cadastro.');
      }

      const updatedUser = await this.updateUser(target.id, {
        approvalStatus: 'approved',
        approvedByName: approverUser.displayName || approverUser.username,
      });

      if (target.inviteId) {
        try {
          await this.updateItem(FIRESTORE_COLLECTIONS.INVITES, target.inviteId, {
            status: 'approved',
            approvedByName: approverUser.displayName || approverUser.username,
          });
        } catch (err) {
          console.warn('[QGDataService] Convite associado não encontrado:', err);
        }
      }

      return updatedUser;
    },

    async rejectPendingUser(pendingUserId, approverUser) {
      const target = await this.getUserById(pendingUserId);
      if (!target) throw new Error('Usuário pendente não encontrado.');
      if (!this.canUserApprovePending(approverUser, target)) {
        throw new Error('Você não tem permissão para recusar este cadastro.');
      }

      if (target.inviteId) {
        try {
          await this.updateItem(FIRESTORE_COLLECTIONS.INVITES, target.inviteId, {
            status: 'rejected',
            approvedByName: approverUser.displayName || approverUser.username,
          });
        } catch (err) {
          console.warn('[QGDataService] Convite associado não encontrado:', err);
        }
      }

      await this.deleteUser(target.id);
      return true;
    },

    // =========================================================================
    // Galeria de Fotos Padrão & Upload
    // =========================================================================

    async getDefaultGallery() {
      return this.getItems(FIRESTORE_COLLECTIONS.DEFAULT_GALLERY);
    },

    async addDefaultPhoto(photoMeta) {
      return this.addItem(FIRESTORE_COLLECTIONS.DEFAULT_GALLERY, {
        url: photoMeta.url,
        label: photoMeta.label || 'Foto Padrão',
        forBoy: Boolean(photoMeta.forBoy),
        forGirl: Boolean(photoMeta.forGirl),
        simulated: Boolean(photoMeta.simulated),
      });
    },

    async deleteDefaultPhoto(photoId) {
      return this.deleteItem(FIRESTORE_COLLECTIONS.DEFAULT_GALLERY, photoId);
    },

    subscribeToDefaultGallery(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.DEFAULT_GALLERY, callback);
    },

    async uploadPhotoFile(file, scope, userId) {
      if (!file) throw new Error('Selecione um arquivo de imagem.');
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
      if (allowedTypes.indexOf(file.type) === -1) {
        throw new Error('Formato inválido. Use apenas JPG, PNG ou WEBP.');
      }

      const safeUser = slugifyUsername(userId || 'usuario') || 'usuario';
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scope', scope === 'padrao' ? 'padrao' : 'usuarios');
      if (scope !== 'padrao') formData.append('userId', safeUser);

      try {
        const res = await fetch('upload.php', {
          method: 'POST',
          body: formData,
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.indexOf('application/json') !== -1) {
          const data = await res.json();
          if (data && data.ok && data.url) {
            return { url: data.url, simulated: false };
          }
          if (data && data.error) throw new Error(data.error);
        }
      } catch (networkErr) {
        if (networkErr && networkErr.message && networkErr.message.indexOf('Formato') !== -1) {
          throw networkErr;
        }
      }

      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const fileSlug = 'foto_' + Date.now().toString(36) + '.' + ext;
      const simulatedUrl =
        scope === 'padrao'
          ? './uploads/padrao/' + fileSlug
          : './uploads/usuarios/' + safeUser + '/' + fileSlug;

      const microThumb = await createMicroPreviewThumbnail(file);
      if (microThumb) savePreviewCache(simulatedUrl, microThumb);

      return { url: simulatedUrl, simulated: true };
    },

    resolvePhotoDisplaySrc(url) {
      if (!url) return '';
      const cache = safeRead(STORAGE_KEYS.PREVIEW_CACHE, {});
      if (cache && typeof cache[url] === 'string' && cache[url]) return cache[url];
      if (typeof url === 'string' && (url.indexOf('/uploads/') === 0 || url.indexOf('uploads/') === 0)) {
        const rel = url.indexOf('/') === 0 ? '.' + url : './' + url;
        if (cache && typeof cache[rel] === 'string' && cache[rel]) return cache[rel];
        return rel;
      }
      return url;
    },

    // =========================================================================
    // Alertas / Chamadas no QG
    // =========================================================================

    async getAlerts() {
      return this.getItems(FIRESTORE_COLLECTIONS.ALERTS);
    },

    async addAlert(fromUser, message, type) {
      return this.addItem(FIRESTORE_COLLECTIONS.ALERTS, {
        fromUser: fromUser || 'Família',
        message: message,
        type: type || 'call',
        read: false,
      });
    },

    async deleteAlert(alertId) {
      return this.deleteItem(FIRESTORE_COLLECTIONS.ALERTS, alertId);
    },

    subscribeToAlerts(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.ALERTS, callback);
    },

    // =========================================================================
    // Salas de Chat, Mensagens, Regra Temporária & Convites de Sala (Etapa 2)
    // =========================================================================

    canUserCreateRoomType(hubUser, tipoSala) {
      if (!hubUser) return false;
      const perms = hubUser.permissoes || {};
      if (perms.acessoTotalMaster || hubUser.tipoUsuario === 'master') return true;
      if (tipoSala === 'fixa') return Boolean(perms.criarSalaFixa);
      return Boolean(perms.criarSalaTemporaria);
    },

    async expireStaleChatRooms() {
      const rooms = mergeChatRoomsWithDefaults(safeRead(STORAGE_KEYS.CHAT_ROOMS, DEFAULT_CHAT_ROOMS));
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      const expiredDocs = [];
      let changed = false;

      const updated = rooms.map(function (room) {
        if (room.isFixed || room.tipoSala === 'fixa' || room.status === 'expired' || room.status === 'ended') {
          return room;
        }
        const emptySince = room.emptySince ? Number(room.emptySince) : 0;
        const activeMembers = Array.isArray(room.activeMembers) ? room.activeMembers : [];
        const participants = Array.isArray(room.participants) ? room.participants : [];
        const lastActivity = Number(room.lastActivityAtMs) || Number(room.lastMessageAtMs) || 0;
        const inactivityLimit = Number(room.tempInactivityMs) || DEFAULT_TEMP_ROOM_INACTIVITY_MS;
        const expiresAt = Number(room.expiresAtMs) || (lastActivity ? lastActivity + inactivityLimit : 0);

        const expiredByTime = Boolean(expiresAt && now >= expiresAt);
        const expiredByLegacyEmpty = Boolean(activeMembers.length === 0 && emptySince && now - emptySince >= SIX_HOURS_MS);
        const abandonedByAll = participants.length === 0 && !room.isSystemDefault;

        if (expiredByTime || expiredByLegacyEmpty || abandonedByAll) {
          changed = true;
          const nextRoom = Object.assign({}, room, {
            status: 'expired',
            isActive: false,
            expiredAt: nowIso,
            endedAt: nowIso,
            endedReason: abandonedByAll ? 'abandonada' : 'inatividade',
            updatedAt: nowIso,
          });
          expiredDocs.push(nextRoom);
          return nextRoom;
        }
        return room;
      });

      if (changed) {
        safeWrite(STORAGE_KEYS.CHAT_ROOMS, updated);
        notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, updated);
        expiredDocs.forEach(function (expRoom) {
          syncDocToFirestore(FIRESTORE_COLLECTIONS.CHAT_ROOMS, expRoom.id, expRoom);
        });
      }
      return updated;
    },

    async getChatRooms() {
      const saved = await this.expireStaleChatRooms();
      return mergeChatRoomsWithDefaults(saved);
    },

    canUserSeeRoomInLobby(room, user) {
      if (!room || !user) return false;
      if (room.status === 'expired' || room.status === 'ended') return false;
      if (user.approvalStatus === 'pending') return false;
      const kind = user.profileKind || '';
      const isPapai = user.rank === 'General' || kind === 'papai';
      if (isPapai) return true;
      const participants = Array.isArray(room.participants) ? room.participants : [];
      const invited = Array.isArray(room.invitedUserIds) ? room.invitedUserIds : [];
      if (room.isFixed) {
        if (room.id === 'sala_familia' || room.slug === 'familia') {
          return true;
        }
        if (room.isPrivate) {
          return room.createdById === user.id || participants.indexOf(user.id) !== -1 || invited.indexOf(user.id) !== -1;
        }
        if (!Array.isArray(room.visibleTo) || room.visibleTo.length === 0) return true;
        return Boolean((kind && room.visibleTo.indexOf(kind) !== -1) || participants.indexOf(user.id) !== -1);
      }
      if (!room.isPrivate) return true;
      if (room.createdById === user.id) return true;
      return invited.indexOf(user.id) !== -1 || participants.indexOf(user.id) !== -1;
    },

    canUserAccessRoomDirectly(room, user) {
      if (!room || !user) return false;
      const kind = user.profileKind || '';
      const isPapai = user.rank === 'General' || kind === 'papai';
      if (isPapai) return true;
      if (room.status === 'expired' || room.status === 'ended') return false;
      if (room.isFixed) {
        return this.canUserSeeRoomInLobby(room, user);
      }
      if (room.createdById === user.id) return true;
      const participants = Array.isArray(room.participants) ? room.participants : [];
      const invited = Array.isArray(room.invitedUserIds) ? room.invitedUserIds : [];
      const approved = Array.isArray(room.approvedVisitorIds) ? room.approvedVisitorIds : [];
      return (
        participants.indexOf(user.id) !== -1 ||
        invited.indexOf(user.id) !== -1 ||
        approved.indexOf(user.id) !== -1
      );
    },

    filterChatRoomsForUser(rooms, user) {
      const self = this;
      const kind = user && user.profileKind ? user.profileKind : '';
      const all = mergeChatRoomsWithDefaults(Array.isArray(rooms) && rooms.length ? rooms : DEFAULT_CHAT_ROOMS);

      const withTitle = all.map(function (room) {
        const displayTitle =
          (room.nameByProfile && kind && room.nameByProfile[kind]) || room.defaultName || 'Sala';
        return Object.assign({}, room, { displayTitle: displayTitle });
      });

      const fixedRooms = withTitle.filter(function (room) {
        return Boolean(room.isFixed) && room.status !== 'ended' && room.status !== 'expired' && self.canUserSeeRoomInLobby(room, user);
      });

      const activeRooms = withTitle.filter(function (room) {
        if (room.status === 'expired' || room.status === 'ended') return false;
        if (room.isFixed) return Boolean(room.isActive) && self.canUserSeeRoomInLobby(room, user);
        return self.canUserSeeRoomInLobby(room, user);
      });

      const expiredRooms = withTitle.filter(function (room) {
        return !room.isFixed && (room.status === 'expired' || room.status === 'ended');
      });

      return {
        fixedRooms: fixedRooms,
        activeRooms: activeRooms,
        expiredRooms: expiredRooms,
      };
    },

    async createChatRoom(input) {
      const creator = input.createdByUser || input.creatorHubUser;
      if (!creator) throw new Error('Usuário não identificado.');
      const name = String(input.name || '').trim();
      if (!name) throw new Error('Informe o nome da sala.');

      const tipoSala =
        input.tipoSala === 'fixa' || input.isFixed === true ? 'fixa' : 'temporaria';
      const isFixed = tipoSala === 'fixa';
      const isPrivate = Boolean(input.isPrivate);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const tempInactivityMs = isFixed
        ? 0
        : Number(input.tempInactivityMs) || DEFAULT_TEMP_ROOM_INACTIVITY_MS;

      const invitedIds = Array.isArray(input.invitedUserIds) ? input.invitedUserIds.slice() : [];
      if (invitedIds.indexOf(creator.id) === -1) invitedIds.push(creator.id);

      const allUsers = await this.getUsers();
      const creatorName = creator.nome || creator.displayName || creator.username || 'Integrante';
      const participantNames = [];
      invitedIds.forEach(function (uid) {
        const found = allUsers.find(function (u) { return u.id === uid; });
        const label = found ? found.displayName || found.username : '';
        if (label && participantNames.indexOf(label) === -1) {
          participantNames.push(label);
        }
      });

      const newRoom = normalizeChatRoom({
        id: generateId('sala'),
        slug: slugifyUsername(name) || generateId('sl'),
        tipoSala: tipoSala,
        isFixed: isFixed,
        isSystemDefault: false,
        isPrivate: isPrivate,
        isActive: true,
        status: 'active',
        defaultName: name,
        participants: invitedIds,
        participantsLabel: isPrivate
          ? 'Privada · ' + (participantNames.join(', ') || creatorName)
          : (isFixed ? 'Fixa · Criada por ' : 'Temporária · Criada por ') + creatorName,
        visibleTo: [],
        invitedUserIds: isPrivate ? invitedIds : [],
        pendingInviteUserIds: Array.isArray(input.pendingInviteUserIds) ? input.pendingInviteUserIds.slice() : [],
        approvedVisitorIds: [creator.id],
        joinRequests: [],
        activeMembers: [],
        emptySince: isFixed ? null : nowMs,
        tempInactivityMs: tempInactivityMs,
        lastActivityAtMs: nowMs,
        lastMessageAtMs: 0,
        lastMessageText: '',
        lastMessageSenderName: '',
        expiresAtMs: isFixed ? null : nowMs + tempInactivityMs,
        expiredAt: null,
        endedAt: null,
        endedReason: '',
        createdById: creator.id,
        createdByName: creatorName,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const rooms = await this.getChatRooms();
      rooms.push(newRoom);
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_ROOMS, newRoom.id, newRoom);
      } catch (err) {
        console.warn('[QGDataService] Sala criada localmente (Firestore pendente):', err);
      }
      return clone(newRoom);
    },

    async createHubChatRoomWithInvites(input) {
      const creatorHub = input && input.creatorHubUser;
      if (!creatorHub || !creatorHub.id) {
        throw new Error('Usuário do Hub não identificado.');
      }
      const tipoSala = input.tipoSala === 'fixa' ? 'fixa' : 'temporaria';
      if (!this.canUserCreateRoomType(creatorHub, tipoSala)) {
        throw new Error(
          tipoSala === 'fixa'
            ? 'Seu perfil não tem permissão para criar salas fixas.'
            : 'Seu perfil não tem permissão para criar salas temporárias.'
        );
      }

      const friendIds = Array.isArray(input.invitedFriendIds)
        ? input.invitedFriendIds.filter(function (fid) { return fid && fid !== creatorHub.id; })
        : [];
      const friendships = await this.getHubFriendships();
      const hubUsers = await this.getHubUsers();

      for (let i = 0; i < friendIds.length; i += 1) {
        const fid = friendIds[i];
        const rel = this.getFriendshipRelation(friendships, creatorHub.id, fid);
        if (!rel || rel.status !== 'aceito') {
          const target = hubUsers.find(function (u) { return u.id === fid; });
          const targetName = (target && target.nome) || 'este integrante';
          throw new Error(
            'Você só pode convidar quem já está na sua lista de amigos. Envie primeiro um pedido de amizade para ' +
              targetName +
              '.'
          );
        }
      }

      const room = await this.createChatRoom({
        name: input.name,
        tipoSala: tipoSala,
        isFixed: tipoSala === 'fixa',
        isPrivate: Boolean(input.isPrivate),
        tempInactivityMs: input.tempInactivityMs || DEFAULT_TEMP_ROOM_INACTIVITY_MS,
        invitedUserIds: [creatorHub.id],
        pendingInviteUserIds: friendIds,
        createdByUser: {
          id: creatorHub.id,
          username: creatorHub.username,
          displayName: creatorHub.nome,
        },
      });

      const invitesSent = [];
      for (let j = 0; j < friendIds.length; j += 1) {
        const targetUser = hubUsers.find(function (u) { return u.id === friendIds[j]; });
        if (targetUser) {
          const notif = await this.sendRoomInvite(room.id, creatorHub, targetUser, { skipRoomPendingPush: true });
          invitesSent.push(notif);
        }
      }

      return { room: room, invitesSent: invitesSent };
    },

    async sendRoomInvite(roomId, fromHubUser, toHubUser, options) {
      if (!roomId || !fromHubUser || !fromHubUser.id || !toHubUser || !toHubUser.id) {
        throw new Error('Dados inválidos para enviar convite de sala.');
      }
      if (fromHubUser.id === toHubUser.id) {
        throw new Error('Você já faz parte desta sala.');
      }
      const isFriend = await this.areUsersFriends(fromHubUser.id, toHubUser.id);
      if (!isFriend) {
        throw new Error(
          'Somente amigos da sua lista podem ser convidados. Envie primeiro um pedido de amizade para ' +
            (toHubUser.nome || 'este integrante') +
            '.'
        );
      }

      const rooms = await this.getChatRooms();
      const rIdx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (rIdx === -1) throw new Error('Sala de chat não encontrada.');
      const room = normalizeChatRoom(rooms[rIdx]);
      if (room.status === 'expired' || room.status === 'ended') {
        throw new Error('Esta sala já foi encerrada.');
      }
      if (room.participants.indexOf(toHubUser.id) !== -1) {
        throw new Error((toHubUser.nome || 'Este amigo') + ' já participa desta sala.');
      }

      const existingNotifs = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      const alreadyPending = existingNotifs.some(function (n) {
        return (
          n &&
          (n.tipo === 'convite_sala' || n.tipo === 'chat') &&
          n.salaId === room.id &&
          n.destinatarioId === toHubUser.id &&
          n.status === 'pendente'
        );
      });
      if (alreadyPending) {
        throw new Error('Já existe um convite pendente para ' + (toHubUser.nome || 'este amigo') + ' nesta sala.');
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const fromName = fromHubUser.nome || fromHubUser.displayName || fromHubUser.username || 'Integrante';
      const toName = toHubUser.nome || toHubUser.displayName || toHubUser.username || 'Integrante';
      const roomTypeLabel = room.isFixed ? 'Fixa' : 'Temporária';

      if (!options || !options.skipRoomPendingPush) {
        const pendingIds = room.pendingInviteUserIds.slice();
        if (pendingIds.indexOf(toHubUser.id) === -1) pendingIds.push(toHubUser.id);
        rooms[rIdx] = Object.assign({}, room, {
          pendingInviteUserIds: pendingIds,
          lastActivityAtMs: nowMs,
          updatedAt: nowIso,
        });
        safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
        notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      }

      const notifDoc = {
        id: generateId('ntf'),
        tipo: 'convite_sala',
        salaId: room.id,
        salaNome: room.defaultName,
        tipoSala: room.tipoSala,
        remetenteId: fromHubUser.id,
        remetenteNome: fromName,
        remetenteAvatar: fromHubUser.avatar || fromHubUser.avatarEmoji || '💬',
        remetenteAvatarUrl: fromHubUser.avatarUrl || '',
        destinatarioId: toHubUser.id,
        destinatarioNome: toName,
        titulo: 'Convite para Sala: ' + room.defaultName,
        mensagem:
          fromName +
          ' convidou você para a sala "' +
          room.defaultName +
          '" (' +
          roomTypeLabel +
          ')!',
        status: 'pendente',
        lida: false,
        createdAtMs: nowMs,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const notifications = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      notifications.push(notifDoc);
      safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, notifications);
      notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifications);

      try {
        const ops = [
          syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifDoc.id, notifDoc),
        ];
        if (!options || !options.skipRoomPendingPush) {
          ops.push(syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[rIdx].id, rooms[rIdx]));
        }
        await Promise.all(ops);
      } catch (err) {
        console.warn('[QGDataService] Convite de sala salvo localmente (Firestore pendente):', err);
      }

      return clone(notifDoc);
    },

    async leaveHubChatRoom(roomId, userId) {
      if (!roomId || !userId) return null;
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) return null;
      const room = normalizeChatRoom(rooms[idx]);
      if (room.isSystemDefault) {
        return this.leaveChatRoom(roomId, userId);
      }
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const nextParticipants = room.participants.filter(function (id) { return id !== userId; });
      const nextActive = room.activeMembers.filter(function (id) { return id !== userId; });
      const nextInvited = room.invitedUserIds.filter(function (id) { return id !== userId; });
      const shouldExpire = !room.isFixed && nextParticipants.length === 0;

      rooms[idx] = Object.assign({}, room, {
        participants: nextParticipants,
        activeMembers: nextActive,
        invitedUserIds: nextInvited,
        status: shouldExpire ? 'expired' : room.status,
        isActive: shouldExpire ? false : room.isActive,
        expiredAt: shouldExpire ? nowIso : room.expiredAt,
        endedAt: shouldExpire ? nowIso : room.endedAt,
        endedReason: shouldExpire ? 'abandonada' : room.endedReason,
        updatedAt: nowIso,
      });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      return clone(rooms[idx]);
    },

    async closeHubChatRoom(roomId, actingUser) {
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) throw new Error('Sala não encontrada.');
      const room = normalizeChatRoom(rooms[idx]);
      const isMaster = Boolean(
        actingUser &&
          ((actingUser.permissoes && actingUser.permissoes.acessoTotalMaster) ||
            actingUser.tipoUsuario === 'master' ||
            actingUser.rank === 'General' ||
            actingUser.profileKind === 'papai')
      );
      if (!isMaster && room.isFixed) {
        throw new Error('Somente o Administrador Master pode encerrar uma sala fixa.');
      }
      if (!isMaster && room.createdById !== (actingUser && actingUser.id)) {
        throw new Error('Somente quem criou a sala ou o Papai pode encerrá-la.');
      }

      const nowIso = new Date().toISOString();
      rooms[idx] = Object.assign({}, room, {
        status: 'ended',
        isActive: false,
        activeMembers: [],
        endedAt: nowIso,
        endedByName: (actingUser && (actingUser.nome || actingUser.displayName)) || 'Admin',
        endedReason: 'encerrada',
        updatedAt: nowIso,
      });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      } catch (err) {
        console.warn('[QGDataService] Encerramento de sala salvo localmente:', err);
      }
      return clone(rooms[idx]);
    },

    async reopenHubChatRoom(roomId, actingUser) {
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) throw new Error('Sala não encontrada.');
      const room = normalizeChatRoom(rooms[idx]);
      const isMaster = Boolean(
        actingUser &&
          ((actingUser.permissoes && actingUser.permissoes.acessoTotalMaster) ||
            actingUser.tipoUsuario === 'master' ||
            actingUser.rank === 'General' ||
            actingUser.profileKind === 'papai')
      );
      if (!isMaster) throw new Error('Somente o Administrador Master pode reativar salas.');
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      rooms[idx] = Object.assign({}, room, {
        status: 'active',
        isActive: true,
        lastActivityAtMs: nowMs,
        expiresAtMs: room.isFixed
          ? null
          : nowMs + (room.tempInactivityMs || DEFAULT_TEMP_ROOM_INACTIVITY_MS),
        expiredAt: null,
        endedAt: null,
        endedReason: '',
        updatedAt: nowIso,
      });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      } catch (err) {
        console.warn('[QGDataService] Reabertura de sala salva localmente:', err);
      }
      return clone(rooms[idx]);
    },

    async updateChatRoom(roomId, partial) {
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) throw new Error('Sala não encontrada.');
      rooms[idx] = normalizeChatRoom(
        Object.assign({}, rooms[idx], partial, {
          id: rooms[idx].id,
          updatedAt: new Date().toISOString(),
        })
      );
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      return clone(rooms[idx]);
    },

    async deleteChatRoom(roomId) {
      const rooms = await this.getChatRooms();
      const target = rooms.find(function (r) { return r.id === roomId; });
      if (target && target.isSystemDefault) {
        throw new Error('As 3 salas fixas padrão não podem ser excluídas (use Encerrar/Reativar se quiser).');
      }
      const next = rooms.filter(function (r) { return r.id !== roomId; });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, next);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, next);
      try {
        await deleteDocFromFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_ROOMS, roomId);
      } catch (err) {
        console.warn('[QGDataService] Sala removida localmente (Firestore pendente):', err);
      }
      return true;
    },

    async requestJoinPublicRoom(roomId, user) {
      if (!user) return null;
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) return null;
      const room = rooms[idx];
      if (this.canUserAccessRoomDirectly(room, user)) return clone(room);

      const reqs = Array.isArray(room.joinRequests) ? room.joinRequests.slice() : [];
      const existing = reqs.find(function (rq) { return rq.userId === user.id; });
      if (!existing) {
        reqs.push({
          userId: user.id,
          displayName: user.displayName || user.username,
          rank: user.rank || 'Recruta',
          status: 'pending',
          requestedAt: new Date().toISOString(),
        });
      } else if (existing.status === 'rejected') {
        return clone(room);
      }
      rooms[idx] = Object.assign({}, room, { joinRequests: reqs });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      return clone(rooms[idx]);
    },

    async respondJoinRequest(roomId, requesterId, accept) {
      const rooms = await this.getChatRooms();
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
      rooms[idx] = Object.assign({}, room, {
        joinRequests: reqs,
        approvedVisitorIds: approved,
        participants: participants,
      });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      return clone(rooms[idx]);
    },

    async enterChatRoom(roomId, user) {
      if (!user) return null;
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) return null;
      const room = normalizeChatRoom(rooms[idx]);
      const nowMs = Date.now();
      const activeMembers = room.activeMembers.slice();
      if (activeMembers.indexOf(user.id) === -1) activeMembers.push(user.id);
      rooms[idx] = Object.assign({}, room, {
        activeMembers: activeMembers,
        emptySince: null,
        lastActivityAtMs: nowMs,
        expiresAtMs: room.isFixed
          ? null
          : nowMs + (room.tempInactivityMs || DEFAULT_TEMP_ROOM_INACTIVITY_MS),
      });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      return clone(rooms[idx]);
    },

    async leaveChatRoom(roomId, userId) {
      if (!userId) return null;
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) return null;
      const room = normalizeChatRoom(rooms[idx]);
      const activeMembers = room.activeMembers.filter(function (id) {
        return id !== userId;
      });
      rooms[idx] = Object.assign({}, room, {
        activeMembers: activeMembers,
        emptySince: activeMembers.length === 0 ? room.emptySince || Date.now() : null,
      });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms[idx].id, rooms[idx]);
      return clone(rooms[idx]);
    },

    async simulateRoomEmpty6Hours(roomId) {
      const rooms = await this.getChatRooms();
      const idx = rooms.findIndex(function (r) { return r.id === roomId; });
      if (idx === -1) throw new Error('Sala não encontrada.');
      if (rooms[idx].isFixed) throw new Error('Salas fixas não expiram.');
      rooms[idx] = Object.assign({}, rooms[idx], {
        activeMembers: [],
        emptySince: Date.now() - (SIX_HOURS_MS + 2000),
        expiresAtMs: Date.now() - 2000,
      });
      safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
      return this.expireStaleChatRooms();
    },

    subscribeToChatRooms(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.CHAT_ROOMS, callback);
    },

    async getChatMessages(roomId) {
      const all = await this.getItems(FIRESTORE_COLLECTIONS.CHAT_MESSAGES);
      if (!roomId) return all;
      return (all || []).filter(function (m) { return m.roomId === roomId; });
    },

    subscribeToRoomMessages(roomId, callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, function (allMsgs) {
        const list = (Array.isArray(allMsgs) ? allMsgs : [])
          .filter(function (m) { return m && m.roomId === roomId; })
          .sort(function (a, b) {
            const tA = Number(a && a.createdAtMs) || Date.parse((a && a.createdAt) || '') || 0;
            const tB = Number(b && b.createdAtMs) || Date.parse((b && b.createdAt) || '') || 0;
            return tA - tB;
          });
        callback(list);
      });
    },

    async sendChatMessage(roomId, msgInput) {
      const rooms = await this.getChatRooms();
      const rIdx = rooms.findIndex(function (r) { return r.id === roomId; });
      const room = rIdx !== -1 ? normalizeChatRoom(rooms[rIdx]) : null;
      if (room && (room.status === 'expired' || room.status === 'ended')) {
        throw new Error('Esta sala já foi encerrada ou expirou.');
      }

      const msgId = generateId('msg');
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const payload = {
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
        sticker: msgInput.sticker || null,
        mediaUrl: msgInput.mediaUrl || '',
        mediaMime: msgInput.mediaMime || '',
        mediaLabel: msgInput.mediaLabel || '',
        audioUrl: msgInput.audioUrl || '',
        audioDurationSec: msgInput.audioDurationSec || 0,
        isSimulatedAudio: Boolean(msgInput.isSimulatedAudio),
        isLocalVideoFallback: Boolean(msgInput.isLocalVideoFallback),
        hiddenForUserIds: [],
        createdAtMs: nowMs,
        createdAt: nowIso,
      };

      const messages = safeRead(STORAGE_KEYS.CHAT_MESSAGES, []);
      messages.push(payload);
      safeWrite(STORAGE_KEYS.CHAT_MESSAGES, messages);
      notify(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, messages);

      const previewText =
        payload.text ||
        (payload.sticker && payload.sticker.symbol ? payload.sticker.symbol + ' ' + (payload.sticker.label || 'Figurinha') : '') ||
        payload.mediaLabel ||
        'Mensagem';

      let updatedRoom = null;
      if (room) {
        const nextParticipants = room.participants.slice();
        if (payload.senderId && nextParticipants.indexOf(payload.senderId) === -1 && !room.isSystemDefault) {
          nextParticipants.push(payload.senderId);
        }
        updatedRoom = Object.assign({}, room, {
          isActive: true,
          participants: nextParticipants,
          lastActivityAtMs: nowMs,
          lastMessageAtMs: nowMs,
          lastMessageText: String(previewText).slice(0, 80),
          lastMessageSenderName: payload.senderName,
          expiresAtMs: room.isFixed
            ? null
            : nowMs + (room.tempInactivityMs || DEFAULT_TEMP_ROOM_INACTIVITY_MS),
          updatedAt: nowIso,
        });
        rooms[rIdx] = updatedRoom;
        safeWrite(STORAGE_KEYS.CHAT_ROOMS, rooms);
        notify(FIRESTORE_COLLECTIONS.CHAT_ROOMS, rooms);
      }

      const rawMediaUrl = String(payload.mediaUrl || '');
      const rawAudioUrl = String(payload.audioUrl || '');
      const isHeavyLocalMedia = rawMediaUrl.indexOf('data:') === 0 || rawMediaUrl.indexOf('blob:') === 0;
      const isHeavyLocalAudio = rawAudioUrl.indexOf('data:') === 0 || rawAudioUrl.indexOf('blob:') === 0;
      const cloudPayload = Object.assign({}, payload, {
        mediaUrl: isHeavyLocalMedia ? '' : rawMediaUrl,
        audioUrl: isHeavyLocalAudio ? '' : rawAudioUrl,
      });

      try {
        const ops = [
          syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, cloudPayload.id, cloudPayload),
        ];
        if (updatedRoom) {
          ops.push(syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_ROOMS, updatedRoom.id, updatedRoom));
        }
        await Promise.all(ops);
      } catch (err) {
        console.warn('[QGDataService] Mensagem salva localmente (Firestore pendente):', err);
      }

      if (payload.type === 'image' || payload.type === 'video') {
        const participantIds = room && Array.isArray(room.participants) ? room.participants.slice() : [];
        if (payload.senderId && participantIds.indexOf(payload.senderId) === -1) {
          participantIds.push(payload.senderId);
        }
        await this.addMediaRecord({
          id: 'med_' + msgId,
          messageId: msgId,
          roomId: roomId,
          roomTitle: room ? room.defaultName : 'Chat',
          isFixedRoom: Boolean(room && room.isFixed),
          senderId: payload.senderId,
          senderName: payload.senderName,
          participantIds: participantIds,
          type: payload.type,
          url: payload.mediaUrl,
          label: payload.mediaLabel || (payload.type === 'video' ? 'Vídeo no chat' : 'Foto no chat'),
          isLocalVideoFallback: payload.isLocalVideoFallback,
          hiddenForUserIds: [],
          createdAt: nowIso,
        });
      }

      return clone(payload);
    },

    subscribeToChatMessages(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, callback);
    },

    // =========================================================================
    // Partidas Temporárias (Etapa 3: Configuração, Convites a Amigos & Limpeza)
    // =========================================================================

    async getTempMatches() {
      return this.getItems(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES);
    },

    async getTempMatchById(matchId) {
      if (!matchId) return null;
      const matches = await this.getTempMatches();
      return matches.find(function (m) { return m.id === matchId; }) || null;
    },

    subscribeToTempMatches(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, callback);
    },

    async createTempMatchWithInvites(input) {
      const creatorHub = input && input.creatorHubUser;
      if (!creatorHub || !creatorHub.id) {
        throw new Error('Usuário não identificado para criar a partida.');
      }

      const rawGame = String((input && input.jogo) || 'quem_sou_eu').trim();
      const gameLabels = {
        quem_sou_eu: 'Quem Sou Eu',
        brawl_squad: 'Esquadrão Brawl (Em breve)',
        quiz_qg: 'Quiz do QG (Em breve)',
      };
      const jogoLabel = gameLabels[rawGame] || 'Quem Sou Eu';
      const titulo = String((input && input.titulo) || '').trim() || ('Partida de ' + jogoLabel);
      const categoria = String((input && input.categoria) || 'Misto').trim() || 'Misto';
      const rodadas = Math.max(1, Math.min(20, Number(input && input.rodadas) || 5));
      const tempoSegundos = Math.max(30, Math.min(300, Number(input && input.tempoSegundos) || 90));

      const rawFriendIds = Array.isArray(input && input.invitedFriendIds)
        ? input.invitedFriendIds.filter(function (fid) { return fid && fid !== creatorHub.id; })
        : [];
      const uniqueFriendIds = Array.from(new Set(rawFriendIds));

      const friendships = await this.getHubFriendships();
      const hubUsers = await this.getHubUsers();

      for (let i = 0; i < uniqueFriendIds.length; i += 1) {
        const fid = uniqueFriendIds[i];
        const rel = this.getFriendshipRelation(friendships, creatorHub.id, fid);
        if (!rel || rel.status !== 'aceito') {
          const target = hubUsers.find(function (u) { return u.id === fid; });
          const targetName = (target && (target.nome || target.displayName)) || 'este integrante';
          throw new Error(
            'Você só pode convidar para a partida quem já está na sua lista de amigos. Envie primeiro um pedido de amizade para ' +
              targetName +
              '.'
          );
        }
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const creatorName = creatorHub.nome || creatorHub.displayName || creatorHub.username || 'Integrante';

      const newMatch = normalizeTempMatch({
        id: generateId('match'),
        jogo: rawGame,
        jogoLabel: jogoLabel,
        titulo: titulo,
        categoria: categoria,
        rodadas: rodadas,
        tempoSegundos: tempoSegundos,
        criadorId: creatorHub.id,
        criadorNome: creatorName,
        origemSalaId: (input && input.origemSalaId) || '',
        origemSalaNome: (input && input.origemSalaNome) || '',
        status: 'aguardando',
        convidadosIds: uniqueFriendIds,
        pendentesIds: uniqueFriendIds.slice(),
        confirmadosIds: [creatorHub.id],
        recusadosIds: [],
        jogadoresAtivosIds: [],
        heartbeats: {},
        createdAtMs: nowMs,
        ultimaAtividadeMs: nowMs,
        expiresAtMs: nowMs + TEMP_MATCH_INACTIVITY_MS,
        iniciadaEmMs: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      const matches = await this.getTempMatches();
      matches.unshift(newMatch);
      safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, matches);
      notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches);

      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, newMatch.id, newMatch);
      } catch (err) {
        console.warn('[QGDataService] Partida criada localmente (Firestore pendente):', err);
      }

      const invitesSent = [];
      for (let j = 0; j < uniqueFriendIds.length; j += 1) {
        const targetUser = hubUsers.find(function (u) { return u.id === uniqueFriendIds[j]; });
        if (targetUser) {
          const notif = await this.inviteFriendToTempMatch(newMatch.id, creatorHub, targetUser, {
            skipMatchArrayPush: true,
          });
          invitesSent.push(notif);
        }
      }

      return { match: clone(newMatch), invitesSent: invitesSent };
    },

    async inviteFriendToTempMatch(matchId, fromHubUser, toHubUser, options) {
      if (!matchId || !fromHubUser || !fromHubUser.id || !toHubUser || !toHubUser.id) {
        throw new Error('Dados inválidos para enviar convite de partida.');
      }
      if (fromHubUser.id === toHubUser.id) {
        throw new Error('Você já é o anfitrião desta partida.');
      }
      const isFriend = await this.areUsersFriends(fromHubUser.id, toHubUser.id);
      if (!isFriend) {
        throw new Error(
          'Você só pode convidar para a partida quem já está na sua lista de amigos. Envie primeiro um pedido de amizade para ' +
            (toHubUser.nome || toHubUser.displayName || 'este integrante') +
            '.'
        );
      }

      const matches = await this.getTempMatches();
      const idx = matches.findIndex(function (m) { return m.id === matchId; });
      if (idx === -1) throw new Error('Partida não encontrada ou já encerrada.');
      const match = normalizeTempMatch(matches[idx]);
      if (match.status === 'encerrada') {
        throw new Error('Esta partida já foi encerrada.');
      }

      const existingNotifs = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      const alreadyPending = existingNotifs.some(function (n) {
        return (
          n &&
          (n.tipo === 'convite_partida' || n.tipo === 'jogo') &&
          n.partidaId === match.id &&
          n.destinatarioId === toHubUser.id &&
          n.status === 'pendente'
        );
      });
      if (alreadyPending) {
        throw new Error('Já existe um convite pendente para ' + (toHubUser.nome || 'este amigo') + ' nesta partida.');
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const fromName = fromHubUser.nome || fromHubUser.displayName || fromHubUser.username || 'Integrante';
      const toName = toHubUser.nome || toHubUser.displayName || toHubUser.username || 'Integrante';

      if (!options || !options.skipMatchArrayPush) {
        const convidadosIds = match.convidadosIds.slice();
        const pendentesIds = match.pendentesIds.slice();
        const recusadosIds = match.recusadosIds.filter(function (uid) { return uid !== toHubUser.id; });
        if (convidadosIds.indexOf(toHubUser.id) === -1) convidadosIds.push(toHubUser.id);
        if (match.confirmadosIds.indexOf(toHubUser.id) === -1 && pendentesIds.indexOf(toHubUser.id) === -1) {
          pendentesIds.push(toHubUser.id);
        }
        matches[idx] = normalizeTempMatch(
          Object.assign({}, match, {
            convidadosIds: convidadosIds,
            pendentesIds: pendentesIds,
            recusadosIds: recusadosIds,
            ultimaAtividadeMs: nowMs,
            updatedAt: nowIso,
          })
        );
        safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, matches);
        notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches);
      }

      const notifDoc = {
        id: generateId('ntf'),
        tipo: 'convite_partida',
        partidaId: match.id,
        jogo: match.jogo,
        jogoLabel: match.jogoLabel,
        tituloPartida: match.titulo,
        categoria: match.categoria,
        remetenteId: fromHubUser.id,
        remetenteNome: fromName,
        remetenteAvatar: fromHubUser.avatar || fromHubUser.avatarEmoji || '🎮',
        remetenteAvatarUrl: fromHubUser.avatarUrl || '',
        destinatarioId: toHubUser.id,
        destinatarioNome: toName,
        titulo: 'Convite de Partida: ' + match.jogoLabel,
        mensagem:
          fromName +
          ' convidou você para "' +
          match.titulo +
          '" (' +
          match.jogoLabel +
          ' · ' +
          match.categoria +
          ')!',
        status: 'pendente',
        lida: false,
        createdAtMs: nowMs,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const notifications = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      notifications.push(notifDoc);
      safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, notifications);
      notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifications);

      try {
        const ops = [
          syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, notifDoc.id, notifDoc),
        ];
        if (!options || !options.skipMatchArrayPush) {
          ops.push(syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches[idx].id, matches[idx]));
        }
        await Promise.all(ops);
      } catch (err) {
        console.warn('[QGDataService] Convite de partida salvo localmente (Firestore pendente):', err);
      }

      return clone(notifDoc);
    },

    async startTempMatch(matchId, actingUser) {
      const matches = await this.getTempMatches();
      const idx = matches.findIndex(function (m) { return m.id === matchId; });
      if (idx === -1) throw new Error('Partida não encontrada ou já removida.');
      const match = normalizeTempMatch(matches[idx]);
      if (match.status === 'encerrada') {
        throw new Error('Esta partida já foi encerrada.');
      }
      const isMaster = Boolean(
        actingUser &&
          ((actingUser.permissoes && actingUser.permissoes.acessoTotalMaster) ||
            (actingUser.permissions && actingUser.permissions.adminMaster) ||
            actingUser.tipoUsuario === 'master' ||
            actingUser.rank === 'General' ||
            actingUser.profileKind === 'papai')
      );
      if (!isMaster && actingUser && match.criadorId !== actingUser.id) {
        throw new Error('Somente quem criou a partida ou o Papai pode iniciá-la.');
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const updated = normalizeTempMatch(
        Object.assign({}, match, {
          status: 'em_andamento',
          iniciadaEmMs: match.iniciadaEmMs || nowMs,
          ultimaAtividadeMs: nowMs,
          expiresAtMs: nowMs + TEMP_MATCH_INACTIVITY_MS,
          updatedAt: nowIso,
        })
      );
      matches[idx] = updated;
      safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, matches);
      notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, updated.id, updated);
      } catch (err) {
        console.warn('[QGDataService] Início da partida salvo localmente:', err);
      }
      return clone(updated);
    },

    async enterTempMatchPage(matchId, user) {
      if (!matchId || !user || !user.id) return null;
      const matches = await this.getTempMatches();
      const idx = matches.findIndex(function (m) { return m.id === matchId; });
      if (idx === -1) return null;
      const match = normalizeTempMatch(matches[idx]);
      if (match.status === 'encerrada') return null;

      const isMaster = Boolean(
        (user.permissoes && user.permissoes.acessoTotalMaster) ||
          (user.permissions && user.permissions.adminMaster) ||
          user.tipoUsuario === 'master' ||
          user.rank === 'General' ||
          user.profileKind === 'papai'
      );
      const isAllowedParticipant =
        isMaster ||
        match.criadorId === user.id ||
        match.confirmadosIds.indexOf(user.id) !== -1 ||
        match.convidadosIds.indexOf(user.id) !== -1;
      if (!isAllowedParticipant) return null;

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const ativos = match.jogadoresAtivosIds.slice();
      if (ativos.indexOf(user.id) === -1) ativos.push(user.id);
      const confirmados = match.confirmadosIds.slice();
      if (confirmados.indexOf(user.id) === -1 && !isMaster) confirmados.push(user.id);
      const heartbeats = Object.assign({}, match.heartbeats);
      heartbeats[user.id] = nowMs;

      const updated = normalizeTempMatch(
        Object.assign({}, match, {
          status: match.status === 'aguardando' ? 'em_andamento' : match.status,
          iniciadaEmMs: match.iniciadaEmMs || nowMs,
          jogadoresAtivosIds: ativos,
          confirmadosIds: confirmados,
          heartbeats: heartbeats,
          ultimaAtividadeMs: nowMs,
          expiresAtMs: nowMs + TEMP_MATCH_INACTIVITY_MS,
          updatedAt: nowIso,
        })
      );
      matches[idx] = updated;
      safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, matches);
      notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, updated.id, updated);
      } catch (err) {
        console.warn('[QGDataService] Entrada na partida salva localmente:', err);
      }
      return clone(updated);
    },

    async heartbeatTempMatch(matchId, userId) {
      if (!matchId || !userId) return null;
      const matches = safeRead(STORAGE_KEYS.HUB_TEMP_MATCHES, []).map(normalizeTempMatch);
      const idx = matches.findIndex(function (m) { return m.id === matchId; });
      if (idx === -1) return null;
      const match = matches[idx];
      if (match.status === 'encerrada') return null;

      const nowMs = Date.now();
      const ativos = match.jogadoresAtivosIds.slice();
      if (ativos.indexOf(userId) === -1) ativos.push(userId);
      const heartbeats = Object.assign({}, match.heartbeats);
      heartbeats[userId] = nowMs;

      matches[idx] = normalizeTempMatch(
        Object.assign({}, match, {
          jogadoresAtivosIds: ativos,
          heartbeats: heartbeats,
          ultimaAtividadeMs: nowMs,
          expiresAtMs: nowMs + TEMP_MATCH_INACTIVITY_MS,
          updatedAt: new Date(nowMs).toISOString(),
        })
      );
      safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, matches);
      syncDocToFirestore(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches[idx].id, matches[idx]);
      return clone(matches[idx]);
    },

    async leaveTempMatchPage(matchId, userId) {
      if (!matchId || !userId) return { deleted: false, match: null };
      const matches = safeRead(STORAGE_KEYS.HUB_TEMP_MATCHES, []).map(normalizeTempMatch);
      const idx = matches.findIndex(function (m) { return m.id === matchId; });
      if (idx === -1) return { deleted: true, match: null };

      const match = matches[idx];
      const prevActiveIds = match.jogadoresAtivosIds.slice();
      const nextActiveIds = prevActiveIds.filter(function (uid) { return uid !== userId; });
      const nextHeartbeats = Object.assign({}, match.heartbeats);
      delete nextHeartbeats[userId];

      // Auto-limpeza definitiva: assim que quem estava ativo sair e ninguém permanecer na sessão
      if (prevActiveIds.length > 0 && nextActiveIds.length === 0) {
        await this.removeTempMatchDocuments(match.id);
        return { deleted: true, match: null };
      }

      const nowMs = Date.now();
      const updated = normalizeTempMatch(
        Object.assign({}, match, {
          jogadoresAtivosIds: nextActiveIds,
          heartbeats: nextHeartbeats,
          ultimaAtividadeMs: nowMs,
          updatedAt: new Date(nowMs).toISOString(),
        })
      );
      matches[idx] = updated;
      safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, matches);
      notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matches);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, updated.id, updated);
      } catch (err) {
        console.warn('[QGDataService] Saída da partida salva localmente:', err);
      }
      return { deleted: false, match: clone(updated) };
    },

    async endAndDeleteTempMatch(matchId, actingUser) {
      const matches = await this.getTempMatches();
      const match = matches.find(function (m) { return m.id === matchId; });
      if (!match) return true;
      const isMaster = Boolean(
        actingUser &&
          ((actingUser.permissoes && actingUser.permissoes.acessoTotalMaster) ||
            (actingUser.permissions && actingUser.permissions.adminMaster) ||
            actingUser.tipoUsuario === 'master' ||
            actingUser.rank === 'General' ||
            actingUser.profileKind === 'papai')
      );
      if (!isMaster && actingUser && match.criadorId !== actingUser.id) {
        throw new Error('Somente quem criou a partida ou o Papai pode encerrá-la.');
      }
      await this.removeTempMatchDocuments(match.id);
      return true;
    },

    async removeTempMatchDocuments(matchId) {
      if (!matchId) return true;
      const current = safeRead(STORAGE_KEYS.HUB_TEMP_MATCHES, []).map(normalizeTempMatch);
      const next = current.filter(function (m) { return m.id !== matchId; });
      safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, next);
      notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, next);

      // Marca convites pendentes dessa partida como encerrados para não ficarem órfãos
      const nowIso = new Date().toISOString();
      const notifs = safeRead(STORAGE_KEYS.HUB_NOTIFICATIONS, []);
      const changedNotifs = [];
      const nextNotifs = notifs.map(function (n) {
        if (
          n &&
          (n.tipo === 'convite_partida' || n.tipo === 'jogo') &&
          n.partidaId === matchId &&
          n.status === 'pendente'
        ) {
          const upd = Object.assign({}, n, {
            status: 'encerrada',
            lida: true,
            updatedAt: nowIso,
          });
          changedNotifs.push(upd);
          return upd;
        }
        return n;
      });
      if (changedNotifs.length > 0) {
        safeWrite(STORAGE_KEYS.HUB_NOTIFICATIONS, nextNotifs);
        notify(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, nextNotifs);
      }

      try {
        await deleteDocFromFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, matchId);
        await Promise.all(
          changedNotifs.map(function (upd) {
            return syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.HUB_NOTIFICATIONS, upd.id, upd);
          })
        );
      } catch (err) {
        console.warn('[QGDataService] Limpeza da partida no Firestore pendente:', err);
      }
      return true;
    },

    async cleanupExpiredTempMatches() {
      const matches = await this.getTempMatches();
      const nowMs = Date.now();
      const staleThresholdMs = 90 * 1000;
      const toRemoveIds = [];
      let changed = false;

      const kept = matches.filter(function (raw) {
        const m = normalizeTempMatch(raw);
        if (m.status === 'encerrada') {
          toRemoveIds.push(m.id);
          return false;
        }

        if (m.status === 'em_andamento' && m.iniciadaEmMs && nowMs - m.iniciadaEmMs > 60000) {
          const prevActive = m.jogadoresAtivosIds.slice();
          const freshActive = prevActive.filter(function (uid) {
            const hb = Number(m.heartbeats && m.heartbeats[uid]) || 0;
            return hb > 0 && nowMs - hb <= staleThresholdMs;
          });
          if (prevActive.length > 0 && freshActive.length === 0) {
            toRemoveIds.push(m.id);
            return false;
          }
          if (freshActive.length !== prevActive.length) {
            m.jogadoresAtivosIds = freshActive;
            changed = true;
          }
        }

        if (m.expiresAtMs && nowMs >= m.expiresAtMs && m.jogadoresAtivosIds.length === 0) {
          toRemoveIds.push(m.id);
          return false;
        }
        return true;
      });

      if (toRemoveIds.length > 0 || changed) {
        safeWrite(STORAGE_KEYS.HUB_TEMP_MATCHES, kept);
        notify(FIRESTORE_COLLECTIONS.HUB_TEMP_MATCHES, kept);
      }
      for (let i = 0; i < toRemoveIds.length; i += 1) {
        await this.removeTempMatchDocuments(toRemoveIds[i]);
      }
      return kept;
    },

    // =========================================================================
    // Figurinhas e Emojis (3 Camadas Diretas: Neutro, Menino, Menina)
    // =========================================================================

    async getStickersAndEmojis() {
      return this.getItems(FIRESTORE_COLLECTIONS.STICKERS);
    },

    async addStickerOrEmoji(item) {
      return this.addItem(FIRESTORE_COLLECTIONS.STICKERS, {
        kind: item.kind === 'emoji' ? 'emoji' : 'sticker',
        layer: item.layer === 'menino' || item.layer === 'menina' ? item.layer : 'neutro',
        label: String(item.label || '').trim() || 'Item QG',
        symbol: String(item.symbol || '').trim() || '⭐',
        bgColor: item.bgColor || '#eff6ff',
        accentColor: item.accentColor || '#1d4ed8',
        anim: item.anim || 'pulse',
        imageUrl: item.imageUrl || '',
      });
    },

    async deleteStickerOrEmoji(id) {
      return this.deleteItem(FIRESTORE_COLLECTIONS.STICKERS, id);
    },

    subscribeToStickers(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.STICKERS, callback);
    },

    // =========================================================================
    // Galeria do Usuário (3 Blocos) & Moderação da Galeria no Admin do Papai
    // =========================================================================

    async getMediaLibrary() {
      return this.getItems(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY);
    },

    async addMediaRecord(record) {
      const list = safeRead(STORAGE_KEYS.MEDIA_LIBRARY, []);
      list.push(record);
      safeWrite(STORAGE_KEYS.MEDIA_LIBRARY, list);
      notify(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY, list);
      return clone(record);
    },

    subscribeToMediaLibrary(callback) {
      return this.subscribe(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY, callback);
    },

    async getUserGalleryData(user) {
      if (!user) return { profilePhotos: [], fixedChatsMedia: {}, otherChatsMedia: [] };
      const allMedia = await this.getMediaLibrary();
      const rooms = await this.getChatRooms();
      const uid = user.id;
      const kind = user.profileKind || '';
      const isPapai = user.rank === 'General' || kind === 'papai';

      const profilePhotos = (Array.isArray(user.personalPhotos) ? user.personalPhotos : [])
        .filter(function (photo) {
          const hiddenList = Array.isArray(photo.hiddenForUserIds) ? photo.hiddenForUserIds : [];
          return hiddenList.indexOf(uid) === -1;
        })
        .map(function (photo) {
          return {
            id: photo.id,
            source: 'profile',
            ownerUserId: uid,
            type: 'image',
            url: photo.url,
            label: 'Foto de Perfil',
            createdAt: photo.createdAt || '',
          };
        });

      const fixedChatsMedia = {};
      if (isPapai || kind === 'miguel' || kind === 'sophia' || kind === 'outro') {
        fixedChatsMedia.sala_familia = [];
      }
      if (isPapai || kind === 'miguel') fixedChatsMedia.sala_miguel = [];
      if (isPapai || kind === 'sophia') fixedChatsMedia.sala_sophia = [];

      const otherChatsMedia = [];

      (allMedia || []).forEach(function (item) {
        const hiddenList = Array.isArray(item.hiddenForUserIds) ? item.hiddenForUserIds : [];
        if (hiddenList.indexOf(uid) !== -1) return;

        const room = rooms.find(function (r) { return r.id === item.roomId; });
        const participants = Array.isArray(item.participantIds) ? item.participantIds : [];
        const roomParticipants = room && Array.isArray(room.participants) ? room.participants : [];

        if (item.roomId === 'sala_familia' || item.roomId === 'sala_miguel' || item.roomId === 'sala_sophia') {
          const allowedFixed =
            isPapai ||
            (item.roomId === 'sala_familia' && (kind === 'miguel' || kind === 'sophia' || kind === 'outro')) ||
            (item.roomId === 'sala_miguel' && kind === 'miguel') ||
            (item.roomId === 'sala_sophia' && kind === 'sophia');
          if (allowedFixed && fixedChatsMedia[item.roomId]) {
            fixedChatsMedia[item.roomId].push(Object.assign({}, item, { source: 'media_library' }));
          }
          return;
        }

        const isParticipant =
          isPapai ||
          item.senderId === uid ||
          participants.indexOf(uid) !== -1 ||
          roomParticipants.indexOf(uid) !== -1;
        if (isParticipant) {
          otherChatsMedia.push(Object.assign({}, item, { source: 'media_library' }));
        }
      });

      return {
        profilePhotos: profilePhotos.slice().reverse(),
        fixedChatsMedia: fixedChatsMedia,
        otherChatsMedia: otherChatsMedia.slice().reverse(),
      };
    },

    async getAdminUserGalleryItems(targetUserId) {
      if (!targetUserId) return [];
      const users = await this.getUsers();
      const targetUser = users.find(function (u) { return u.id === targetUserId; });
      const allMedia = await this.getMediaLibrary();
      const rooms = await this.getChatRooms();
      const items = [];

      if (targetUser && Array.isArray(targetUser.personalPhotos)) {
        targetUser.personalPhotos.forEach(function (photo) {
          const hiddenList = Array.isArray(photo.hiddenForUserIds) ? photo.hiddenForUserIds : [];
          items.push({
            id: photo.id,
            source: 'profile',
            ownerUserId: targetUser.id,
            type: 'image',
            url: photo.url,
            label: 'Foto de Perfil',
            roomTitle: 'Perfil de ' + targetUser.displayName,
            isHiddenForTarget: hiddenList.indexOf(targetUserId) !== -1,
            createdAt: photo.createdAt || '',
          });
        });
      }

      (allMedia || []).forEach(function (item) {
        const room = rooms.find(function (r) { return r.id === item.roomId; });
        const participants = Array.isArray(item.participantIds) ? item.participantIds : [];
        const roomParticipants = room && Array.isArray(room.participants) ? room.participants : [];
        const belongs =
          item.senderId === targetUserId ||
          participants.indexOf(targetUserId) !== -1 ||
          roomParticipants.indexOf(targetUserId) !== -1;
        if (!belongs) return;
        const hiddenList = Array.isArray(item.hiddenForUserIds) ? item.hiddenForUserIds : [];
        items.push(
          Object.assign({}, item, {
            source: 'media_library',
            isHiddenForTarget: hiddenList.indexOf(targetUserId) !== -1,
          })
        );
      });

      return items.reverse();
    },

    async toggleHideMediaForUser(item, targetUserId) {
      if (!item || !targetUserId) return false;
      if (item.source === 'profile') {
        const user = await this.getUserById(item.ownerUserId || targetUserId);
        if (!user) return false;
        const nextPhotos = (user.personalPhotos || []).map(function (p) {
          if (p.id !== item.id) return p;
          const hidden = Array.isArray(p.hiddenForUserIds) ? p.hiddenForUserIds.slice() : [];
          const pos = hidden.indexOf(targetUserId);
          if (pos === -1) hidden.push(targetUserId);
          else hidden.splice(pos, 1);
          return Object.assign({}, p, { hiddenForUserIds: hidden });
        });
        await this.updateUser(user.id, { personalPhotos: nextPhotos });
        return true;
      }

      const list = safeRead(STORAGE_KEYS.MEDIA_LIBRARY, []);
      let updatedEntry = null;
      const next = list.map(function (entry) {
        if (entry.id !== item.id) return entry;
        const hidden = Array.isArray(entry.hiddenForUserIds) ? entry.hiddenForUserIds.slice() : [];
        const pos = hidden.indexOf(targetUserId);
        if (pos === -1) hidden.push(targetUserId);
        else hidden.splice(pos, 1);
        updatedEntry = Object.assign({}, entry, { hiddenForUserIds: hidden });
        return updatedEntry;
      });
      safeWrite(STORAGE_KEYS.MEDIA_LIBRARY, next);
      notify(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY, next);

      let updatedMsg = null;
      if (item.messageId) {
        const msgs = safeRead(STORAGE_KEYS.CHAT_MESSAGES, []);
        const nextMsgs = msgs.map(function (m) {
          if (m.id !== item.messageId) return m;
          const hidden = Array.isArray(m.hiddenForUserIds) ? m.hiddenForUserIds.slice() : [];
          const pos = hidden.indexOf(targetUserId);
          if (pos === -1) hidden.push(targetUserId);
          else hidden.splice(pos, 1);
          updatedMsg = Object.assign({}, m, { hiddenForUserIds: hidden });
          return updatedMsg;
        });
        safeWrite(STORAGE_KEYS.CHAT_MESSAGES, nextMsgs);
        notify(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, nextMsgs);
      }

      try {
        if (updatedEntry) {
          await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY, updatedEntry.id, updatedEntry);
        }
        if (updatedMsg) {
          await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, updatedMsg.id, updatedMsg);
        }
      } catch (err) {
        throw createCloudContingencyError('Ocultação aplicada apenas localmente (falha no Firestore)', err, true);
      }
      return true;
    },

    async deleteMediaEverywhere(item) {
      if (!item) return false;
      if (item.source === 'profile') {
        const user = await this.getUserById(item.ownerUserId);
        if (!user) return false;
        const nextPhotos = (user.personalPhotos || []).filter(function (p) { return p.id !== item.id; });
        const nextAvatar = user.avatarUrl === item.url ? '' : user.avatarUrl;
        await this.updateUser(user.id, { personalPhotos: nextPhotos, avatarUrl: nextAvatar });
        return true;
      }

      const list = safeRead(STORAGE_KEYS.MEDIA_LIBRARY, []);
      const next = list.filter(function (entry) { return entry.id !== item.id; });
      safeWrite(STORAGE_KEYS.MEDIA_LIBRARY, next);
      notify(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY, next);

      if (item.messageId) {
        const msgs = safeRead(STORAGE_KEYS.CHAT_MESSAGES, []);
        const nextMsgs = msgs.filter(function (m) { return m.id !== item.messageId; });
        safeWrite(STORAGE_KEYS.CHAT_MESSAGES, nextMsgs);
        notify(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, nextMsgs);
      }

      try {
        await deleteDocFromFirestoreStrict(FIRESTORE_COLLECTIONS.MEDIA_LIBRARY, item.id);
        if (item.messageId) {
          await deleteDocFromFirestoreStrict(FIRESTORE_COLLECTIONS.CHAT_MESSAGES, item.messageId);
        }
      } catch (err) {
        throw createCloudContingencyError('Mídia excluída apenas localmente (falha no Firestore)', err, true);
      }
      return true;
    },

    async saveChatMediaPreview(file) {
      if (!file) throw new Error('Selecione uma mídia.');
      const isVideo = file.type.indexOf('video/') === 0;
      const isImage = file.type.indexOf('image/') === 0;
      if (!isImage && !isVideo) {
        throw new Error('Selecione uma imagem ou vídeo válido.');
      }

      if (isImage) {
        const dataUrl = await compressChatImage(file);
        return { type: 'image', url: dataUrl, isLocalVideoFallback: false, label: file.name || 'Foto' };
      }

      if (file.size <= 420 * 1024) {
        const videoDataUrl = await readBlobAsDataUrl(file);
        return { type: 'video', url: videoDataUrl, isLocalVideoFallback: false, label: file.name || 'Vídeo' };
      }

      const objectUrl = URL.createObjectURL(file);
      return {
        type: 'video',
        url: objectUrl,
        isLocalVideoFallback: true,
        label: file.name || 'Vídeo local',
      };
    },

    async compressStickerImage(file) {
      if (!file) throw new Error('Selecione uma imagem de figurinha.');
      return compressChatImage(file, 220, 0.82);
    },

    // =========================================================================
    // Validação Modular por Área Funcional (Preservando módulos anteriores)
    // =========================================================================

    async getValidationLogs() {
      ensureSeedData();
      bindHubFirestoreSnapshots();
      try {
        await hydrateCollectionFromFirestoreOnce(FIRESTORE_COLLECTIONS.VALIDATION_LOGS, 2000);
      } catch (err) {
        console.warn('[QGDataService] Fallback local em getValidationLogs:', err);
      }
      const saved = safeRead(STORAGE_KEYS.VALIDATION, DEFAULT_VALIDATION_ITEMS);
      return mergeValidationWithDefaults(saved);
    },

    async saveValidationItem(itemId, status, note) {
      const items = await this.getValidationLogs();
      const idx = items.findIndex(function (item) { return item.id === itemId; });
      if (idx === -1) return clone(items);
      items[idx] = Object.assign({}, items[idx], {
        status: status,
        note: typeof note === 'string' ? note : items[idx].note,
        updatedAt: new Date().toISOString(),
        manualValidationByUser: true,
      });
      safeWrite(STORAGE_KEYS.VALIDATION, items);
      notify(FIRESTORE_COLLECTIONS.VALIDATION_LOGS, items);
      try {
        await syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.VALIDATION_LOGS, items[idx].id, items[idx]);
      } catch (err) {
        throw createCloudContingencyError('Marcação salva apenas no cache local (falha ao gravar no Firestore)', err, true);
      }
      return clone(items);
    },

    async resetValidationLogs() {
      const fresh = clone(DEFAULT_VALIDATION_ITEMS);
      safeWrite(STORAGE_KEYS.VALIDATION, fresh);
      notify(FIRESTORE_COLLECTIONS.VALIDATION_LOGS, fresh);
      try {
        await Promise.all(
          fresh.map(function (item) {
            return syncDocToFirestoreStrict(FIRESTORE_COLLECTIONS.VALIDATION_LOGS, item.id, item);
          })
        );
      } catch (err) {
        throw createCloudContingencyError('Checklist limpo apenas no cache local (falha ao gravar no Firestore)', err, true);
      }
      return fresh;
    },
  };

  function savePreviewCache(urlKey, dataUrl) {
    const cache = safeRead(STORAGE_KEYS.PREVIEW_CACHE, {});
    cache[urlKey] = dataUrl;
    safeWrite(STORAGE_KEYS.PREVIEW_CACHE, cache);
  }

  function createMicroPreviewThumbnail(file) {
    return new Promise(function (resolve) {
      const reader = new FileReader();
      reader.onload = function () {
        const img = new Image();
        img.onload = function () {
          try {
            const maxDim = 180;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const w = Math.max(1, Math.round(img.width * scale));
            const h = Math.max(1, Math.round(img.height * scale));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve('');
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.78));
          } catch (err) {
            resolve('');
          }
        };
        img.onerror = function () { resolve(''); };
        img.src = String(reader.result || '');
      };
      reader.onerror = function () { resolve(''); };
      reader.readAsDataURL(file);
    });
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

  function compareSubversionTuple(a, b) {
    const partsA = String(a || '0').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    const partsB = String(b || '0').split('.').map(function (n) { return parseInt(n, 10) || 0; });
    const len = Math.max(partsA.length, partsB.length);
    for (let i = 0; i < len; i += 1) {
      const va = partsA[i] || 0;
      const vb = partsB[i] || 0;
      if (va !== vb) return va - vb;
    }
    return 0;
  }

  function resolveLatestDevVersionLabel() {
    let latest = LATEST_DEV_SUBVERSION;
    if (Array.isArray(DEFAULT_VALIDATION_ITEMS)) {
      DEFAULT_VALIDATION_ITEMS.forEach(function (item) {
        if (item && (item.versionGroup === 'dev_4_0' || item.versionGroup === 'dev_3_0') && item.subversion) {
          if (compareSubversionTuple(item.subversion, latest) > 0) {
            latest = String(item.subversion);
          }
        }
      });
    }
    return 'dev ' + latest;
  }

  function syncGlobalVersionIndicators() {
    if (typeof document === 'undefined') return;
    const versionLabel = resolveLatestDevVersionLabel();
    document.querySelectorAll('.version-link').forEach(function (el) {
      if (el.hasAttribute('data-lock-version')) return;
      el.textContent = versionLabel;
      if (el.tagName === 'A' && el.hasAttribute('title')) {
        el.setAttribute('title', 'Abrir validação ' + versionLabel);
      }
    });
    document.querySelectorAll('.admin-drawer__validation-sub').forEach(function (el) {
      el.textContent = versionLabel;
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', syncGlobalVersionIndicators);
    } else {
      syncGlobalVersionIndicators();
    }
  }

  global.QGDataService = QGDataService;
})(window);
