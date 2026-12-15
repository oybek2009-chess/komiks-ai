// Pure helpers: which image ids does a project reference?
export function projectImageIds(project) {
  const ids = new Set();
  for (const page of project?.pages ?? []) {
    for (const panel of page?.panels ?? []) if (panel?.imageId) ids.add(panel.imageId);
  }
  for (const c of project?.characters ?? []) if (c?.refImageId) ids.add(c.refImageId);
  return ids;
}

// Image ids used by `project` that no project in `others` references.
export function orphanedImageIds(project, others) {
  const keep = new Set();
  for (const o of others) for (const id of projectImageIds(o)) keep.add(id);
  return [...projectImageIds(project)].filter((id) => !keep.has(id));
}

// Imported images get fresh ids so a project never shares a stored blob with the
// file it came from (or with an earlier import of it). Refs with no image are cleared.
export function remapImageIds(project, images, newId) {
  const ids = new Map();
  const out = new Map();
  for (const [id, data] of images) {
    const fresh = newId();
    ids.set(id, fresh);
    out.set(fresh, data);
  }
  const pages = (project.pages ?? []).map((page) => ({
    ...page,
    panels: (page.panels ?? []).map((panel) => {
      if (!panel?.imageId) return panel;
      if (ids.has(panel.imageId)) return { ...panel, imageId: ids.get(panel.imageId) };
      return { ...panel, imageId: null, status: panel.status === 'done' ? 'empty' : panel.status };
    }),
  }));
  const characters = (project.characters ?? []).map((c) => (c?.refImageId
    ? { ...c, refImageId: ids.get(c.refImageId) ?? null }
    : c));
  return { project: { ...project, pages, characters }, images: out };
}

// Stored image value: { blob, createdAt }. Older databases hold the bare Blob.
export const imageRecord = (blob, createdAt = Date.now()) => ({ blob, createdAt });
export const recordBlob = (v) => (v == null ? null : v instanceof Blob ? v : v.blob ?? null);
export const recordCreatedAt = (v) => (v && !(v instanceof Blob) && typeof v.createdAt === 'number' ? v.createdAt : undefined);

// Ids of stored images ({ id, createdAt }) no project references and older than graceMs
// (a fresh image may not be in a saved project yet). No createdAt counts as old.
export function sweepableImageIds(entries, projects, { now = Date.now(), graceMs = 30_000 } = {}) {
  const keep = new Set();
  for (const p of projects) for (const id of projectImageIds(p)) keep.add(id);
  return entries
    .filter((e) => !keep.has(e.id) && !(typeof e.createdAt === 'number' && now - e.createdAt < graceMs))
    .map((e) => e.id);
}
