const DB_NAME = 'lexi-ai';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('messages')) {
        db.createObjectStore('messages', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('preferences')) {
        db.createObjectStore('preferences', { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains('memory')) {
        db.createObjectStore('memory', { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

function tx(db, storeName, mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const request = operation(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function addMessage(role, text) {
  const db = await openDb();
  const message = { role, text, timestamp: Date.now() };
  const id = await tx(db, 'messages', 'readwrite', (store) => store.add(message));
  return { ...message, id };
}

export async function getMessages() {
  const db = await openDb();
  const messages = await tx(db, 'messages', 'readonly', (store) => store.getAll());
  return messages.sort((a, b) => a.timestamp - b.timestamp);
}

export async function clearMessages() {
  const db = await openDb();
  await tx(db, 'messages', 'readwrite', (store) => store.clear());
}

export async function getPreference(key, fallback = null) {
  const db = await openDb();
  const row = await tx(db, 'preferences', 'readonly', (store) => store.get(key));
  return row ? row.value : fallback;
}

export async function setPreference(key, value) {
  const db = await openDb();
  await tx(db, 'preferences', 'readwrite', (store) => store.put({ key, value }));
}

export async function removePreference(key) {
  const db = await openDb();
  await tx(db, 'preferences', 'readwrite', (store) => store.delete(key));
}

export async function setMemory(key, value) {
  const db = await openDb();
  await tx(db, 'memory', 'readwrite', (store) => store.put({ key, value, updatedAt: Date.now() }));
}

export async function getMemory(key) {
  const db = await openDb();
  const row = await tx(db, 'memory', 'readonly', (store) => store.get(key));
  return row ? row.value : null;
}

export async function clearMemory() {
  const db = await openDb();
  await tx(db, 'memory', 'readwrite', (store) => store.clear());
}
