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

export async function saveProject(project) {
  project.updatedAt = Date.now();
  const db = await open();
  await req(db.transaction('projects', 'readwrite').objectStore('projects').put(project));
  return project;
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
    const u = urlCache.get(img);
    if (u) { URL.revokeObjectURL(u); urlCache.delete(img); }
  }
}

export async function saveImage(blob, id = uid()) {
  const db = await open();
  await req(db.transaction('images', 'readwrite').objectStore('images').put(blob, id));
  return id;
}

export async function getImage(id) {
  const db = await open();
  return (await req(db.transaction('images').objectStore('images').get(id))) ?? null;
}

export async function imageURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await getImage(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}
