/**
 * ============================================================================
 * CONFIGURAÇÃO DO FIREBASE FIRESTORE — CHAT PORTÁTIL (MVP.1)
 * ============================================================================
 * INSTRUÇÕES RÁPIDAS ANTES DE SUBIR PARA A `public_html`:
 *
 * 1. Crie ou abra seu projeto no Firebase Console (https://console.firebase.google.com).
 * 2. Vá em Configurações do Projeto -> Seus apps -> App da Web e copie o `firebaseConfig`.
 * 3. Cole suas chaves entre as linhas marcadas abaixo (substituindo os textos "COLE_...").
 * 4. Em Firestore Database -> Regras (Rules), publique regras que permitam leitura/escrita
 *    para a coleção `chat_portatil_mensagens` (e `chat_portatil_presenca`).
 * 5. Envie todo o conteúdo desta pasta `chat-portatil/` para a `public_html` do domínio.
 * ============================================================================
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
  getDocsFromServer,
  addDoc,
  setDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ============================================================================
// >>> COLE AQUI AS CHAVES DO SEU NOVO BANCO FIREBASE FIRESTORE <<<
// ============================================================================
const firebaseConfig = {
  apiKey: "COLE_SUA_API_KEY_AQUI",
  authDomain: "COLE_SEU_AUTH_DOMAIN_AQUI",
  projectId: "COLE_SEU_PROJECT_ID_AQUI",
  storageBucket: "COLE_SEU_STORAGE_BUCKET_AQUI",
  messagingSenderId: "COLE_SEU_MESSAGING_SENDER_ID_AQUI",
  appId: "COLE_SEU_APP_ID_AQUI",
};
// ============================================================================
// >>> FIM DA ÁREA DE CONFIGURAÇÃO <<<
// ============================================================================

const MESSAGES_COLLECTION = "chat_portatil_mensagens";
const PRESENCE_COLLECTION = "chat_portatil_presenca";

try {
  setLogLevel("silent");
} catch (_) {
  // Ignora se indisponível
}

function isPlaceholderValue(val) {
  const str = String(val || "").trim();
  return !str || str.indexOf("COLE_") === 0 || str.indexOf("SEU_") === 0;
}

const isConfigComplete =
  !isPlaceholderValue(firebaseConfig.apiKey) &&
  !isPlaceholderValue(firebaseConfig.projectId) &&
  !isPlaceholderValue(firebaseConfig.appId);

let app = null;
let db = null;
let initError = null;

if (isConfigComplete) {
  try {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    try {
      db = initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true,
      });
    } catch (_) {
      db = getFirestore(app);
    }
  } catch (err) {
    initError = err || new Error("Falha ao inicializar o Firebase Firestore.");
  }
}

function formatFirestoreError(err) {
  if (!isConfigComplete) {
    return "Cole as chaves do Firebase em chat-portatil/firebase-config.js para ativar o tempo real.";
  }
  if (!err) return "Sem comunicação com o Firestore.";
  const code = String(err.code || "").toLowerCase();
  const msg = String(err.message || err || "");
  const lower = msg.toLowerCase();

  if (code === "service-access-denied" || lower.indexOf("permission denied on the service") !== -1) {
    return "Serviço Firestore sem acesso neste projeto (verifique se o Firestore Database foi criado e ativado).";
  }
  if (code.indexOf("permission-denied") !== -1 || lower.indexOf("missing or insufficient permissions") !== -1) {
    return "Permissão negada pelas Regras do Firestore (Rules). Libere leitura/escrita no Console.";
  }
  if (code.indexOf("not-found") !== -1 || lower.indexOf("does not exist") !== -1) {
    return "Banco Firestore '(default)' ainda não foi criado neste projeto.";
  }
  if (code === "timeout" || code.indexOf("deadline-exceeded") !== -1) {
    return "Tempo esgotado ao conectar ao Firestore.";
  }
  if (code.indexOf("unavailable") !== -1 || lower.indexOf("offline") !== -1) {
    return "Sem internet ou bloqueio de rede ao acessar o Firestore.";
  }
  return msg || "Erro ao comunicar com o Firestore.";
}

async function probeRest(timeoutMs = 2800) {
  if (!isConfigComplete) {
    return {
      ok: false,
      errorCode: "missing-config",
      detail: formatFirestoreError(null),
    };
  }
  const url =
    "https://firestore.googleapis.com/v1/projects/" +
    encodeURIComponent(firebaseConfig.projectId) +
    "/databases/(default)/documents/" +
    encodeURIComponent(MESSAGES_COLLECTION) +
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
      return { ok: true, errorCode: "", detail: "Conectado ao Firestore." };
    }
    const errMsg = (json && json.error && json.error.message) || text || "HTTP " + res.status;
    const lower = String(errMsg).toLowerCase();
    if (res.status === 403 && lower.indexOf("permission denied on the service") !== -1) {
      return {
        ok: false,
        errorCode: "service-access-denied",
        detail: formatFirestoreError({ code: "service-access-denied", message: errMsg }),
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        errorCode: "permission-denied",
        detail: formatFirestoreError({ code: "permission-denied", message: errMsg }),
      };
    }
    if (res.status === 404) {
      return {
        ok: false,
        errorCode: "not-found",
        detail: formatFirestoreError({ code: "not-found", message: errMsg }),
      };
    }
    return {
      ok: false,
      errorCode: "http-" + res.status,
      detail: "Firestore retornou HTTP " + res.status + ": " + errMsg,
    };
  } catch (netErr) {
    return {
      ok: false,
      errorCode: netErr && netErr.name === "AbortError" ? "timeout" : "unavailable",
      detail: "Sem resposta do servidor Firestore.",
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function probeConnection(timeoutMs = 3800) {
  if (!isConfigComplete) {
    return {
      ok: false,
      detail: formatFirestoreError(null),
      errorCode: "missing-config",
    };
  }
  if (!db) {
    return {
      ok: false,
      detail: formatFirestoreError(initError),
      errorCode: (initError && initError.code) || "init-error",
    };
  }

  const restPromise = probeRest(Math.min(timeoutMs, 2800));
  const q = query(collection(db, MESSAGES_COLLECTION), limit(1));
  const sdkPromise = Promise.race([
    getDocsFromServer(q),
    new Promise((_, reject) =>
      setTimeout(() => {
        const err = new Error("Tempo limite ao conectar ao Firestore.");
        err.code = "timeout";
        reject(err);
      }, timeoutMs)
    ),
  ]);

  try {
    const fast = await Promise.race([
      sdkPromise.then(() => ({ kind: "sdk-ok" })),
      restPromise.then((diag) => ({ kind: "rest", diag })),
    ]);

    if (
      fast &&
      fast.kind === "rest" &&
      fast.diag &&
      !fast.diag.ok &&
      (fast.diag.errorCode === "service-access-denied" ||
        fast.diag.errorCode === "not-found" ||
        fast.diag.errorCode === "permission-denied")
    ) {
      sdkPromise.catch(() => {});
      return {
        ok: false,
        detail: fast.diag.detail,
        errorCode: fast.diag.errorCode,
      };
    }

    await sdkPromise;
    return {
      ok: true,
      detail: "Conectado em tempo real (" + firebaseConfig.projectId + ")",
      errorCode: "",
    };
  } catch (err) {
    const restDiag = await restPromise;
    if (restDiag && !restDiag.ok && restDiag.errorCode !== "timeout") {
      return {
        ok: false,
        detail: restDiag.detail,
        errorCode: restDiag.errorCode,
      };
    }
    return {
      ok: false,
      detail: formatFirestoreError(err),
      errorCode: (err && err.code) || "unavailable",
    };
  }
}

const portableBridge = {
  version: "MVP.1",
  isConfigured: isConfigComplete,
  projectId: isConfigComplete ? firebaseConfig.projectId : "",
  collections: {
    messages: MESSAGES_COLLECTION,
    presence: PRESENCE_COLLECTION,
  },
  db,
  probeConnection,
  formatError: formatFirestoreError,

  subscribeMessages(onData, onError) {
    if (!db) return () => {};
    const q = query(
      collection(db, MESSAGES_COLLECTION),
      orderBy("createdAtMs", "asc"),
      limit(300)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = [];
        snap.forEach((docSnap) => {
          list.push(Object.assign({ id: docSnap.id }, docSnap.data()));
        });
        if (typeof onData === "function") onData(list);
      },
      (err) => {
        if (typeof onError === "function") onError(err);
      }
    );
  },

  async sendMessage(payload) {
    if (!db) {
      throw new Error(formatFirestoreError(initError));
    }
    const colRef = collection(db, MESSAGES_COLLECTION);
    return addDoc(colRef, payload);
  },

  async updatePresence(profile) {
    if (!db || !profile || !profile.id) return;
    const ref = doc(db, PRESENCE_COLLECTION, String(profile.id));
    return setDoc(
      ref,
      {
        id: profile.id,
        name: profile.name,
        lastSeenMs: Date.now(),
      },
      { merge: true }
    );
  },

  subscribePresence(onData, onError) {
    if (!db) return () => {};
    return onSnapshot(
      collection(db, PRESENCE_COLLECTION),
      (snap) => {
        const list = [];
        snap.forEach((docSnap) => {
          list.push(Object.assign({ id: docSnap.id }, docSnap.data()));
        });
        if (typeof onData === "function") onData(list);
      },
      (err) => {
        if (typeof onError === "function") onError(err);
      }
    );
  },
};

if (typeof window !== "undefined") {
  window.QGPortableFirebase = portableBridge;
  window.dispatchEvent(
    new CustomEvent(db ? "portable:firebase-ready" : "portable:firebase-error", {
      detail: { bridge: portableBridge, error: initError },
    })
  );
}
