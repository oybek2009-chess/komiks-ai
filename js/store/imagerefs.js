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
