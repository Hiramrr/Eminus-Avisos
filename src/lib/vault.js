// Credenciales para «Mantener sesión». Se cifran con AES-GCM usando una llave no exportable
// que vive en IndexedDB: chrome.storage solo guarda el texto cifrado.
const DB = "eminus-vault";
const STORE = "keys";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idb(mode, fn) {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function key(create) {
  let k = await idb("readonly", (s) => s.get("main"));
  if (!k && create) {
    k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await idb("readwrite", (s) => s.put(k, "main"));
  }
  return k;
}

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function saveCredentials(username, password) {
  const k = await key(true);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify({ username, password }));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, data);
  await chrome.storage.local.set({ vault: { iv: b64(iv), data: b64(cipher) } });
}

export async function loadCredentials() {
  const { vault } = await chrome.storage.local.get("vault");
  if (!vault) return null;
  try {
    const k = await key(false);
    if (!k) return null;
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(vault.iv) }, k, unb64(vault.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    return null;
  }
}

export async function clearCredentials() {
  await chrome.storage.local.remove("vault");
  await idb("readwrite", (s) => s.delete("main")).catch(() => {});
}
