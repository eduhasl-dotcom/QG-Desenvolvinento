/**
 * QG do Papai — Configuração Centralizada do Firebase Firestore (dev 4.0.1)
 *
 * Projeto: qgdopapai-com-br
 * SDK Modular Web v13.4.0 via ES Modules + Ponte global para o Hub Central e Módulos.
 *
 * IMPORTANTE: Nunca armazene arquivos binários pesados ou Base64 no Firestore.
 * Apenas URLs relativas/externas e metadados leves são gravados nas coleções.
 */

import {
  initializeApp,
  getApps,
  getApp,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  initializeFirestore,
  getFirestore,
  setLogLevel,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

try {
  // Evita que falhas transitórias ou de acesso ao serviço disparem console.error automático do SDK;
  // todos os erros continuam sendo tratados e exibidos via Promise/probeServer nos indicadores do app.
  setLogLevel("silent");
} catch (_) {
  // Ignora caso não suportado
}

const firebaseConfig = {
  apiKey: "AIzaSyAfznsCDVIo-7MZ2SPaPLGCzYWBm5hhYFo",
  authDomain: "qgdopapai-com-br.firebaseapp.com",
  projectId: "qgdopapai-com-br",
  storageBucket: "qgdopapai-com-br.firebasestorage.app",
  messagingSenderId: "949531259929",
  appId: "1:949531259929:web:127aeaa800017ae4642688",
};

let app = null;
let dbInstance = null;
let initError = null;

try {
  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  try {
    dbInstance = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
    });
  } catch (fsInitErr) {
    dbInstance = getFirestore(app);
  }
} catch (err) {
  initError = err || new Error("Falha ao inicializar Firebase App/Firestore.");
  console.warn("[QGFirebaseConfig] Aviso ao inicializar Firebase:", initError);
}

export const db = dbInstance;

const CHAT_COLLECTIONS = {
  rooms: "chat_salas",
  messages: "chat_mensagens",
  history: "chat_historico",
  mediaMeta: "chat_midias_meta",
  stickers: "chat_figurinhas",
};

const HUB_COLLECTIONS = {
  CONFIG: "qg_config",
  USERS: "usuarios",
  RANKS: "patentes",
  DEFAULT_GALLERY: "galeria_padrao",
  ALERTS: "alertas_qg",
  PRESENCE: "presenca_online",
  INVITES: "convites",
  CHAT_ROOMS: "salas_chat",
  CHAT_MESSAGES: "mensagens_chat",
  STICKERS: "figurinhas_emojis",
  MEDIA_LIBRARY: "galeria_midias",
  VALIDATION_LOGS: "logs_validacao",
  VALIDATION: "logs_validacao",
  LOGS: "logs",
  HUB_USERS: "hub_usuarios",
  HUB_FRIENDSHIPS: "hub_amizades",
  HUB_NOTIFICATIONS: "hub_notificacoes",
  HUB_TEMP_MATCHES: "hub_partidas_temp",
  HUB_PROFILE_NOTES: "hub_perfil_recados",
};

function normalizeDocSnapshot(snap) {
  if (!snap) {
    return {
      id: "",
      exists: false,
      data() {
        return undefined;
      },
    };
  }
  const existsBool = typeof snap.exists === "function" ? Boolean(snap.exists()) : Boolean(snap.exists);
  return {
    id: snap.id || "",
    exists: existsBool,
    data() {
      return typeof snap.data === "function" ? snap.data() : undefined;
    },
    _raw: snap,
  };
}

function wrapCollectionRef(collectionName, constraints = []) {
  if (!dbInstance) {
    throw initError || new Error("Firestore não inicializado.");
  }
  const baseCol = collection(dbInstance, collectionName);
  const qRef = constraints.length > 0 ? query(baseCol, ...constraints) : baseCol;

  return {
    doc(id) {
      const docRef = doc(dbInstance, collectionName, String(id));
      return {
        _rawRef: docRef,
        async get() {
          const snap = await getDoc(docRef);
          return normalizeDocSnapshot(snap);
        },
        async getFromServer() {
          const snap = await getDocFromServer(docRef);
          return normalizeDocSnapshot(snap);
        },
        async set(data, options) {
          return options ? setDoc(docRef, data, options) : setDoc(docRef, data);
        },
        async delete() {
          return deleteDoc(docRef);
        },
        onSnapshot(onNext, onError) {
          return onSnapshot(
            docRef,
            function (snap) {
              if (typeof onNext === "function") {
                onNext(normalizeDocSnapshot(snap));
              }
            },
            onError
          );
        },
      };
    },
    limit(n) {
      return wrapCollectionRef(collectionName, [...constraints, limit(n)]);
    },
    orderBy(field, direction = "asc") {
      return wrapCollectionRef(collectionName, [...constraints, orderBy(field, direction)]);
    },
    async get() {
      return getDocs(qRef);
    },
    async getFromServer() {
      return getDocsFromServer(qRef);
    },
    onSnapshot(onNext, onError) {
      return onSnapshot(qRef, onNext, onError);
    },
  };
}

function withPromiseTimeout(promise, timeoutMs, message) {
  const ms = typeof timeoutMs === "number" ? timeoutMs : 3500;
  return Promise.race([
    promise,
    new Promise(function (_, reject) {
      setTimeout(function () {
        const err = new Error(message || "Tempo limite excedido ao consultar o Firestore.");
        err.code = "timeout";
        reject(err);
      }, ms);
    }),
  ]);
}

async function probeFirestoreRest(collectionName, timeoutMs = 2800) {
  const targetCol = String(collectionName || "logs_validacao").trim() || "logs_validacao";
  const url =
    "https://firestore.googleapis.com/v1/projects/" +
    encodeURIComponent(firebaseConfig.projectId) +
    "/databases/(default)/documents/" +
    encodeURIComponent(targetCol) +
    "?pageSize=1&key=" +
    encodeURIComponent(firebaseConfig.apiKey);

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller ? controller.signal : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (_) {
      json = null;
    }

    if (res.ok) {
      return {
        httpStatus: res.status,
        ok: true,
        errorCode: "",
        detail: "API REST do Firestore respondeu (HTTP " + res.status + ").",
      };
    }

    const errObj = json && json.error ? json.error : {};
    const msg = String(errObj.message || text || "Erro HTTP " + res.status);
    const lower = msg.toLowerCase();
    const details = Array.isArray(errObj.details) ? errObj.details : [];
    const reason = details.map((d) => String((d && d.reason) || "")).join(" ");

    if (
      res.status === 403 &&
      (reason.indexOf("ACCESS_DENIED") !== -1 || lower.indexOf("permission denied on the service") !== -1)
    ) {
      return {
        httpStatus: 403,
        ok: false,
        errorCode: "service-access-denied",
        detail:
          "Serviço Cloud Firestore (firestore.googleapis.com) sem acesso em " +
          firebaseConfig.projectId +
          " (HTTP 403: Permission denied on the service). Verifique no Console do Firebase/Google Cloud se o banco Firestore foi criado, se a API firestore.googleapis.com está ativa e se a apiKey não tem restrição.",
      };
    }

    if (
      res.status === 403 ||
      lower.indexOf("missing or insufficient permissions") !== -1 ||
      String(errObj.status || "").toUpperCase() === "PERMISSION_DENIED"
    ) {
      return {
        httpStatus: 403,
        ok: false,
        errorCode: "permission-denied",
        detail:
          "Permissão negada pelas regras do Firestore (firestore.rules). Publique as regras atualizadas no Console do Firebase.",
      };
    }

    if (
      res.status === 404 ||
      lower.indexOf("does not exist") !== -1 ||
      lower.indexOf("not found") !== -1
    ) {
      return {
        httpStatus: 404,
        ok: false,
        errorCode: "database-not-found",
        detail:
          "Banco de dados Cloud Firestore '(default)' ainda não foi criado no projeto " +
          firebaseConfig.projectId +
          ".",
      };
    }

    if (res.status === 400 && (reason.indexOf("API_KEY_INVALID") !== -1 || lower.indexOf("api key") !== -1)) {
      return {
        httpStatus: 400,
        ok: false,
        errorCode: "invalid-api-key",
        detail: "Chave apiKey inválida ou bloqueada para o projeto " + firebaseConfig.projectId + ".",
      };
    }

    return {
      httpStatus: res.status,
      ok: false,
      errorCode: "http-" + res.status,
      detail: "Firestore retornou HTTP " + res.status + ": " + msg,
    };
  } catch (netErr) {
    return {
      httpStatus: 0,
      ok: false,
      errorCode: netErr && netErr.name === "AbortError" ? "timeout" : "unavailable",
      detail: "Sem resposta de rede do servidor do Firestore (offline ou bloqueio).",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function classifySdkError(err) {
  if (!err) return { code: "unknown", detail: "Erro desconhecido no Firestore." };
  const code = String(err.code || "").toLowerCase();
  const msg = String(err.message || err || "");
  const lower = msg.toLowerCase();

  if (lower.indexOf("permission denied on the service") !== -1) {
    return {
      code: "service-access-denied",
      detail:
        "Serviço Cloud Firestore (firestore.googleapis.com) sem acesso em " +
        firebaseConfig.projectId +
        " (Permission denied on the service). Verifique no Console do Firebase/Google Cloud se o Firestore Database foi criado e se a API está ativada.",
    };
  }
  if (code.indexOf("permission-denied") !== -1 || lower.indexOf("missing or insufficient permissions") !== -1) {
    return {
      code: "permission-denied",
      detail:
        "Permissão negada pelo Firestore (publique o firestore.rules no Console do Firebase).",
    };
  }
  if (code.indexOf("not-found") !== -1 || lower.indexOf("does not exist") !== -1) {
    return {
      code: "database-not-found",
      detail: "Banco de dados Cloud Firestore '(default)' não encontrado no projeto " + firebaseConfig.projectId + ".",
    };
  }
  if (code.indexOf("failed-precondition") !== -1) {
    return {
      code: "failed-precondition",
      detail: "Pré-condição do Firestore não atendida: " + msg,
    };
  }
  if (code === "timeout" || code.indexOf("deadline-exceeded") !== -1) {
    return {
      code: "timeout",
      detail: msg || "Tempo limite excedido ao consultar o Firestore.",
    };
  }
  if (code.indexOf("unavailable") !== -1 || lower.indexOf("offline") !== -1 || code.indexOf("network") !== -1) {
    return {
      code: "unavailable",
      detail: "Sem comunicação com o servidor do Firebase Firestore (offline ou bloqueio de rede).",
    };
  }
  return {
    code: code || "firestore-error",
    detail: msg || "Erro ao consultar o Firestore.",
  };
}

async function probeServer(collectionName = "logs_validacao", timeoutMs = 3500) {
  const targetCol = String(collectionName || "logs_validacao").trim() || "logs_validacao";
  if (!dbInstance) {
    const info = classifySdkError(initError);
    return {
      ok: false,
      online: false,
      detail: initError ? info.detail : "Firestore não inicializado.",
      reason: initError ? info.detail : "Firestore não inicializado.",
      errorCode: (initError && initError.code) || "firebase-unavailable",
      checkedAt: new Date().toISOString(),
    };
  }

  const restPromise = probeFirestoreRest(targetCol, Math.min(timeoutMs, 2800));
  const sdkPromise = withPromiseTimeout(
    wrapCollectionRef(targetCol).limit(1).getFromServer(),
    timeoutMs,
    "Tempo esgotado (" + (timeoutMs / 1000).toFixed(1).replace(".", ",") + "s) ao testar leitura em " + targetCol + " no Firestore."
  );

  try {
    const fastCheck = await Promise.race([
      sdkPromise.then((snap) => ({ kind: "sdk-ok", snap })),
      restPromise.then((diag) => ({ kind: "rest", diag })),
    ]);

    if (
      fastCheck &&
      fastCheck.kind === "rest" &&
      fastCheck.diag &&
      !fastCheck.diag.ok &&
      (fastCheck.diag.errorCode === "service-access-denied" ||
        fastCheck.diag.errorCode === "database-not-found" ||
        fastCheck.diag.errorCode === "invalid-api-key")
    ) {
      sdkPromise.catch(function () {});
      return {
        ok: false,
        online: false,
        detail: fastCheck.diag.detail,
        reason: fastCheck.diag.detail,
        errorCode: fastCheck.diag.errorCode,
        checkedAt: new Date().toISOString(),
      };
    }

    await sdkPromise;
    return {
      ok: true,
      online: true,
      detail: "Conectado ao Firestore (" + targetCol + ")",
      reason: "",
      errorCode: "",
      checkedAt: new Date().toISOString(),
    };
  } catch (sdkErr) {
    const classified = classifySdkError(sdkErr);
    if (
      classified.code === "timeout" ||
      classified.code === "unavailable" ||
      classified.code === "permission-denied" ||
      classified.code === "service-access-denied" ||
      classified.code === "database-not-found"
    ) {
      const restDiag = await restPromise;
      if (restDiag && !restDiag.ok && restDiag.errorCode && restDiag.errorCode !== "timeout") {
        return {
          ok: false,
          online: false,
          detail: restDiag.detail,
          reason: restDiag.detail,
          errorCode: restDiag.errorCode,
          checkedAt: new Date().toISOString(),
        };
      }
      if (restDiag && restDiag.ok && classified.code === "timeout") {
        const transportDetail =
          "API REST do Firestore respondeu (HTTP 200), mas o SDK WebChannel expirou em " +
          targetCol +
          ". Verifique extensões/bloqueio de rede no navegador.";
        return {
          ok: false,
          online: false,
          detail: transportDetail,
          reason: transportDetail,
          errorCode: "sdk-transport-timeout",
          checkedAt: new Date().toISOString(),
        };
      }
    }

    return {
      ok: false,
      online: false,
      detail: classified.detail,
      reason: classified.detail,
      errorCode: classified.code,
      checkedAt: new Date().toISOString(),
    };
  }
}

const firestoreBridge = dbInstance
  ? {
      db: dbInstance,
      app,
      collection(name) {
        return wrapCollectionRef(name);
      },
      batch() {
        const batch = writeBatch(dbInstance);
        return {
          set(targetDocOrCollection, data, options) {
            const rawRef =
              targetDocOrCollection && targetDocOrCollection._rawRef
                ? targetDocOrCollection._rawRef
                : targetDocOrCollection;
            if (options) batch.set(rawRef, data, options);
            else batch.set(rawRef, data);
          },
          async commit() {
            return batch.commit();
          },
        };
      },
      docRef(collectionName, id) {
        return doc(dbInstance, collectionName, String(id));
      },
      probeServer,
      probeFirestoreRest,
    }
  : null;

if (typeof window !== "undefined") {
  window.QGFirebaseConfig = {
    version: "dev 4.0.1",
    credentials: firebaseConfig,
    chatCollections: CHAT_COLLECTIONS,
    hubCollections: HUB_COLLECTIONS,
    app,
    db: dbInstance,
    error: initError,
    probeServer,
    probeFirestoreRest,
    isConfigured() {
      return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);
    },
  };

  if (firestoreBridge) {
    window.QGFirestoreBridgeError = null;
    window.QGFirestoreBridge = firestoreBridge;
    window.dispatchEvent(
      new CustomEvent("qg:firebase-ready", { detail: { db: dbInstance, app, bridge: firestoreBridge } })
    );
  } else {
    window.QGFirestoreBridgeError = initError || new Error("Firestore indisponível.");
    window.QGFirestoreBridge = null;
    window.dispatchEvent(
      new CustomEvent("qg:firebase-error", { detail: { error: window.QGFirestoreBridgeError } })
    );
  }
}
