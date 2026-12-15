import { uid } from '../core/project.js';
import { orphanedImageIds, imageRecord, recordBlob, recordCreatedAt, sweepableImageIds } from './imagerefs.js';

const DB_NAME = 'komiks-ai';
let dbPromise = null;
const urlCache = new Map();

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => { dbPromise = null; reject(r.error); };
    });
  }
  return dbPromise;
}

const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

async function allProjects() {
  const db = await open();
  return req(db.transaction('projects').objectStore('projects').getAll());
}

export async function listProjects() {
  const all = await allProjects();
  return all
    .map((p) => ({
      id: p.id, name: p.name, createdAt: p.createdAt, updatedAt: p.updatedAt,
      pageCount: p.pages?.length ?? 0,
      panelCount: (p.pages ?? []).reduce((n, pg) => n + (pg.panels?.length ?? 0), 0),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id) {
  const db = await open();
  return (await req(db.transaction('projects').objectStore('projects').get(id))) ?? null;
}

function putDone(store, value, key) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, 'readwrite');
    t.objectStore(store).put(value, ...(key === undefined ? [] : [key]));
    t.oncomplete = () => resolve();
    t.onerror = t.onabort = () => reject(t.error);
  }));
}

export async function saveProject(project) {
  project.updatedAt = Date.now();
  await putDone('projects', project);
  return project;
}

// Atomic read-modify-write of a stored project in ONE readwrite transaction.
// mutator(project) may return false to skip the write. Resolves with the stored
// project (null if missing) on tx.oncomplete. Bumps updatedAt like saveProject.
export async function updateProject(id, mutator) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction('projects', 'readwrite');
    const store = t.objectStore('projects');
    let result = null;
    const g = store.get(id);
    g.onsuccess = () => {
      const project = g.result;
      if (!project) return;
      if (mutator(project) === false) { result = project; return; }
      project.updatedAt = Date.now();
      store.put(project);
      result = project;
    };
    t.oncomplete = () => resolve(result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

// Deletes the project and only those images no other project references.
export async function deleteProject(id) {
  const project = await getProject(id);
  if (!project) return;
  const others = (await allProjects()).filter((p) => p.id !== id);
  const orphans = orphanedImageIds(project, others);
  const db = await open();
  await new Promise((resolve, reject) => {
    const t = db.transaction(['projects', 'images'], 'readwrite');
    t.objectStore('projects').delete(id);
    for (const img of orphans) t.objectStore('images').delete(img);
    t.oncomplete = resolve;
    t.onerror = t.onabort = () => reject(t.error);
  });
  for (const img of orphans) {
    revokeCached(img);
  }
}

function revokeCached(id) {
  const p = urlCache.get(id);
  if (!p) return;
  urlCache.delete(id);
  p.then((u) => { if (u) URL.revokeObjectURL(u); }, () => {});
}

// Always a new id: stored images are never overwritten, since copies and imports may share them.
export async function saveImage(blob) {
  const id = uid();
  await putDone('images', imageRecord(blob), id);
  return id;
}

// Stores imported images under ids the caller just minted (see remapImageIds) in one transaction.
export async function saveImportedImages(entries) {
  const db = await open();
  const now = Date.now();
  await new Promise((resolve, reject) => {
    const t = db.transaction('images', 'readwrite');
    for (const [id, blob] of entries) t.objectStore('images').put(imageRecord(blob, now), id);
    t.oncomplete = () => resolve();
    t.onerror = t.onabort = () => reject(t.error);
  });
}

export async function getImage(id) {
  const db = await open();
  return recordBlob(await req(db.transaction('images').objectStore('images').get(id)));
}

// Deletes stored images no project references, skipping ones younger than graceMs.
// Projects are read and images deleted in one transaction. Resolves with the removed ids.
export async function sweepOrphanImages({ graceMs = 30_000 } = {}) {
  const db = await open();
  const now = Date.now();
  const removed = [];
  await new Promise((resolve, reject) => {
    const t = db.transaction(['projects', 'images'], 'readwrite');
    const images = t.objectStore('images');
    let projects = null;
    let entries = null;
    const decide = () => {
      if (!projects || !entries) return;
      for (const id of sweepableImageIds(entries, projects, { now, graceMs })) { images.delete(id); removed.push(id); }
    };
    const g = t.objectStore('projects').getAll();
    g.onsuccess = () => { projects = g.result; decide(); };
    const found = [];
    const c = images.openCursor();
    c.onsuccess = () => {
      const cur = c.result;
      if (!cur) { entries = found; decide(); return; }
      found.push({ id: cur.key, createdAt: recordCreatedAt(cur.value) });
      cur.continue();
    };
    t.oncomplete = () => resolve();
    t.onerror = t.onabort = () => reject(t.error);
  });
  for (const id of removed) revokeCached(id);
  return removed;
}

// Runs the sweep when the browser is idle; never blocks and never throws.
export function sweepOrphanImagesSoon(opts) {
  const go = () => { sweepOrphanImages(opts).catch(() => {}); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 5000 });
  else setTimeout(go, 1000);
}

export function imageURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const p = getImage(id).then((blob) => (blob ? URL.createObjectURL(blob) : null));
  urlCache.set(id, p);
  p.then((u) => { if (!u && urlCache.get(id) === p) urlCache.delete(id); }, () => { if (urlCache.get(id) === p) urlCache.delete(id); });
  return p;
}
