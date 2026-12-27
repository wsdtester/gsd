/* 场景母版存在本机 IndexedDB。图片与文字分开，刷新后按项目和场次取回。 */

function stripMaster(master) {
  const copy = JSON.parse(JSON.stringify(master));
  if (copy.reference) delete copy.reference.dataUrl;
  (copy.stalePlates || []).forEach(function (item) { delete item.dataUrl; });
  const shots = copy.shots || {};
  Object.keys(shots).forEach(function (id) {
    if (shots[id].importImage) delete shots[id].importImage.dataUrl;
  });
  return copy;
}

export function memoryStore() {
  const meta = new Map();
  const blobs = new Map();
  return {
    async putMeta(master) {
      const copy = stripMaster(master);
      meta.set(copy.projectKey + "\n" + copy.sceneId, copy);
    },
    async deleteMeta(projectKey, sceneId) {
      meta.delete(projectKey + "\n" + sceneId);
    },
    async getMeta(projectKey, sceneId) {
      const hit = meta.get(projectKey + "\n" + sceneId);
      return hit ? JSON.parse(JSON.stringify(hit)) : null;
    },
    async listMeta() {
      return Array.from(meta.values()).map(function (row) { return JSON.parse(JSON.stringify(row)); });
    },
    async putBlob(id, data) { blobs.set(id, data); },
    async getBlob(id) { return blobs.get(id) || ""; },
  };
}

function idbOp(db, name, mode, run) {
  return new Promise(function (resolve, reject) {
    const tx = db.transaction(name, mode);
    const box = tx.objectStore(name);
    const req = run(box);
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
}

export function indexedDbStore(factory) {
  const open = factory || function () {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("没有 IndexedDB"));
        return;
      }
      const req = indexedDB.open("lenspin-comic", 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
        if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs");
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  };
  return open().then(function (db) {
    return {
      async putMeta(master) {
        const copy = stripMaster(master);
        await idbOp(db, "meta", "readwrite", function (box) {
          return box.put(copy, copy.projectKey + "\n" + copy.sceneId);
        });
      },
      async deleteMeta(projectKey, sceneId) {
        await idbOp(db, "meta", "readwrite", function (box) {
          return box.delete(projectKey + "\n" + sceneId);
        });
      },
      async getMeta(projectKey, sceneId) {
        const hit = await idbOp(db, "meta", "readonly", function (box) {
          return box.get(projectKey + "\n" + sceneId);
        });
        return hit ? JSON.parse(JSON.stringify(hit)) : null;
      },
      async listMeta() {
        const rows = await idbOp(db, "meta", "readonly", function (box) { return box.getAll(); });
        return (rows || []).map(function (row) { return JSON.parse(JSON.stringify(row)); });
      },
      async putBlob(id, data) {
        await idbOp(db, "blobs", "readwrite", function (box) { return box.put(data, id); });
      },
      async getBlob(id) {
        const data = await idbOp(db, "blobs", "readonly", function (box) { return box.get(id); });
        return data || "";
      },
    };
  });
}

export async function openMasterStore() {
  try {
    return await indexedDbStore();
  } catch (err) {
    return memoryStore();
  }
}
