import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";

let firestore = null;

export function initFirebase() {
  const config = window.__FIREBASE_CONFIG__;
  if (!config) {
    return null;
  }
  const app = initializeApp(config);
  firestore = getFirestore(app);
  return firestore;
}

export function hasFirebase() {
  return Boolean(firestore);
}

export function makeGameCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function gameRef(code) {
  return doc(firestore, "games", code);
}

export async function createAsyncGame(code, hostState) {
  const ref = gameRef(code);
  const payload = {
    code,
    hostId: hostState.localPlayerId,
    guestId: null,
    state: hostState.state,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  await setDoc(ref, payload);
}

export async function joinAsyncGame(code, localPlayerId) {
  const ref = gameRef(code);
  const snapshot = await getDoc(ref);
  if (!snapshot.exists()) {
    throw new Error("Game code not found.");
  }
  const data = snapshot.data();
  if (data.guestId && data.guestId !== localPlayerId) {
    throw new Error("Game already has two players.");
  }

  if (!data.guestId) {
    await updateDoc(ref, {
      guestId: localPlayerId,
      updatedAt: serverTimestamp()
    });
  }
}

export async function pushState(code, nextState) {
  const ref = gameRef(code);
  await updateDoc(ref, {
    state: nextState,
    updatedAt: serverTimestamp()
  });
}

export function subscribeToGame(code, callback) {
  const ref = gameRef(code);
  return onSnapshot(ref, (snapshot) => {
    if (!snapshot.exists()) {
      callback(null);
      return;
    }
    callback(snapshot.data());
  });
}
