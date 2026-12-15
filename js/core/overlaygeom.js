// Geometry of dragging bubbles, captions and SFX on the comic screen (pure; fractions of the
// panel box): snapping to the panel's edges and turning with the rotate handle.

export const ROT_MAX = 45;  // a caption or a placed SFX turns at most this far either way
export const ROT_SNAP = 3;  // within this many degrees of level the handle snaps flat
export const SNAP_PX = 8;   // screen px from an edge at which a dragged box snaps to it

// Only boxes without a tail turn: captions (Izoh) and narration (Muallif).
export const canRotate = (d) => d?.kind === 'caption' || d?.kind === 'narration';

export function clampRot(deg, max = ROT_MAX) {
  const v = Number.isFinite(deg) ? deg : 0;
  return Math.max(-max, Math.min(max, v));
}

// Snaps box b to the nearest line within the threshold: xs/ys are edge lines (fractions),
// tx/ty the threshold per axis. A move shifts the box by its nearer edge; a resize (resize: true)
// moves only the right/bottom edge.
export function snapBox(b, { xs = [], ys = [], tx = 0, ty = 0, resize = false } = {}) {
  const near = (vals, lines, t) => {
    let best = null;
    for (const v of vals) {
      for (const l of lines) {
        const d = l - v;
        if (Math.abs(d) <= t && (best === null || Math.abs(d) < Math.abs(best))) best = d;
      }
    }
    return best ?? 0;
  };
  const out = { ...b };
  if (resize) {
    out.w = b.w + near([b.x + b.w], xs, tx);
    out.h = b.h + near([b.y + b.h], ys, ty);
    if (!(out.w > 0)) out.w = b.w;
    if (!(out.h > 0)) out.h = b.h;
  } else {
    out.x = b.x + near([b.x, b.x + b.w], xs, tx);
    out.y = b.y + near([b.y, b.y + b.h], ys, ty);
  }
  return out;
}

// Direction of the pointer seen from the box centre, in degrees: 0 straight up, 90 to the right.
export function pointerAngle(cx, cy, px, py) {
  const a = (Math.atan2(px - cx, -(py - cy)) * 180) / Math.PI;
  return Math.round(a * 100) / 100 + 0; // + 0: no -0
}

// The rotation after the handle turned from angle a0 to a1 (the shortest way), clamped, snapped
// flat near 0 and rounded to whole degrees.
export function rotateBy(start, a0, a1, max = ROT_MAX) {
  let d = (a1 - a0) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  const v = clampRot((Number.isFinite(start) ? start : 0) + d, max);
  return Math.abs(v) < ROT_SNAP ? 0 : Math.round(v);
}
