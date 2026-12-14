import { uid } from '../core/project.js';
import { orphanedImageIds } from './imagerefs.js';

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

export async function saveImage(blob, id = uid()) {
  await putDone('images', blob, id);
  revokeCached(id);
  return id;
}

export async function getImage(id) {
  const db = await open();
  return (await req(db.transaction('images').objectStore('images').get(id))) ?? null;
}

export function imageURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const p = getImage(id).then((blob) => (blob ? URL.createObjectURL(blob) : null));
  urlCache.set(id, p);
  p.then((u) => { if (!u && urlCache.get(id) === p) urlCache.delete(id); }, () => { if (urlCache.get(id) === p) urlCache.delete(id); });
  return p;
}
