/* Couche de stockage local - IndexedDB (aucune donnée ne quitte l'iPhone). */
(function () {
  'use strict';
  const DB_NAME = 'prospection-lesquin';
  const DB_VERSION = 2;
  const STORES = ['streets', 'addresses', 'prospects', 'visits', 'meta', 'communes'];
  let db = null;

  function open() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB indisponible')); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('streets')) d.createObjectStore('streets', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('addresses')) d.createObjectStore('addresses', { keyPath: 'id' }).createIndex('streetId', 'streetId');
        if (!d.objectStoreNames.contains('prospects')) d.createObjectStore('prospects', { keyPath: 'id' }).createIndex('addressId', 'addressId');
        if (!d.objectStoreNames.contains('visits')) d.createObjectStore('visits', { keyPath: 'id' }).createIndex('addressId', 'addressId');
        if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
        if (!d.objectStoreNames.contains('communes')) d.createObjectStore('communes', { keyPath: 'code' });
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Base bloquée : fermez les autres onglets de l’application.'));
    });
  }

  function run(stores, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction annulée'));
      try { result = fn(tx); } catch (e) { tx.abort(); reject(e); }
    });
  }

  function getAll(store) {
    return new Promise((resolve, reject) => {
      const req = db.transaction(store, 'readonly').objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  /** Écrit plusieurs objets en une transaction : ops = [{store, value}] ou [{store, del: key}] */
  function write(ops) {
    const stores = Array.from(new Set(ops.map((o) => o.store)));
    return run(stores, 'readwrite', (tx) => {
      ops.forEach((o) => {
        const s = tx.objectStore(o.store);
        if (o.del !== undefined) s.delete(o.del); else s.put(o.value);
      });
    });
  }

  /** Remplace entièrement le contenu des magasins fournis (restauration). */
  function replaceAll(data) {
    const stores = Object.keys(data);
    return run(stores, 'readwrite', (tx) => {
      stores.forEach((name) => {
        const s = tx.objectStore(name);
        s.clear();
        data[name].forEach((v) => s.put(v));
      });
    });
  }

  window.DB = { open, getAll, write, replaceAll, STORES };
})();
