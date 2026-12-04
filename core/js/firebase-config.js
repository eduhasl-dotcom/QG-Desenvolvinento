/**
 * QG do Papai — Configuração Centralizada do Firebase Firestore (dev 3.5)
 *
 * Projeto: qgdopapai-com-br
 * SDK Modular Web v13.4.0 via ES Modules + Ponte global para o Hub Central e Módulos.
 *
 * IMPORTANTE: Nunca armazene arquivos binários pesados ou Base64 no Firestore.
 * Apenas URLs relativas/externas e metadados leves são gravados nas coleções.
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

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
  app = initializeApp(firebaseConfig);
  dbInstance = getFirestore(app);
} catch (err) {
  initError = err || new Error("Falha ao inicializar Firebase App/Firestore.");
  console.error("[QGFirebaseConfig] Erro ao inicializar Firebase:", initError);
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
    onSnapshot(onNext, onError) {
      return onSnapshot(qRef, onNext, onError);
    },
  };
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
    }
  : null;

if (typeof window !== "undefined") {
  window.QGFirebaseConfig = {
    version: "dev 3.5",
    credentials: firebaseConfig,
    chatCollections: CHAT_COLLECTIONS,
    hubCollections: HUB_COLLECTIONS,
    app,
    db: dbInstance,
    error: initError,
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
