/**
 * runtime/core/Hierarchy.js
 *
 * Parent/child transforms. Transform stays in WORLD space (so physics,
 * rendering, scripts and the Inspector are unchanged). Each child remembers
 * the parent pose it last followed (entity._parentPose, never serialized);
 * when the parent has moved, rotated or scaled since then, the same change is
 * applied to the child. A child can still move on its own at any time.
 *
 * RUNTIME-ONLY FILE.
 */

import { TRANSFORM } from "../components/Transform.js";
import { RIGIDBODY_2D, BodyType, markScriptPositionTarget } from "../components/Rigidbody2D.js";

const DEG2RAD = Math.PI / 180;

function poseOf(entity) {
  const t = entity && entity.getComponent(TRANSFORM);
  return t ? { x: t.x, y: t.y, rotation: t.rotation, scaleX: t.scaleX, scaleY: t.scaleY } : null;
}

const nonZero = (v) => (Math.abs(v) < 1e-6 ? 1e-6 : v);

function follow(child, from, to, physics) {
  const t = child.getComponent(TRANSFORM);
  if (!t) return;
  // Child offset in the old parent's local space...
  const a = -from.rotation * DEG2RAD;
  const dx = t.x - from.x;
  const dy = t.y - from.y;
  const lx = (dx * Math.cos(a) - dy * Math.sin(a)) / nonZero(from.scaleX);
  const ly = (dx * Math.sin(a) + dy * Math.cos(a)) / nonZero(from.scaleY);
  // ...placed back using the new parent pose.
  const b = to.rotation * DEG2RAD;
  const sx = lx * nonZero(to.scaleX);
  const sy = ly * nonZero(to.scaleY);
  t.x = to.x + sx * Math.cos(b) - sy * Math.sin(b);
  t.y = to.y + sx * Math.sin(b) + sy * Math.cos(b);
  t.rotation += to.rotation - from.rotation;
  t.scaleX *= nonZero(to.scaleX) / nonZero(from.scaleX);
  t.scaleY *= nonZero(to.scaleY) / nonZero(from.scaleY);

  // A physics body owns its position during Play, so ask it to move too.
  if (physics) {
    const rb = child.getComponent(RIGIDBODY_2D);
    if (rb && rb.bodyType !== BodyType.STATIC) {
      markScriptPositionTarget(child, t.x, t.y);
      rb._keepVelocityOnMove = true;
    }
  }
}

/**
 * Brings every child up to date with its parent. Parents are processed before
 * their children, so whole chains move in one call.
 * @param {import('./World.js').World} world
 * @param {{physics?:boolean}} [opts] physics: true during Play
 */
export function syncHierarchy(world, opts) {
  const physics = !!(opts && opts.physics);
  const done = new Set();
  const visit = (entity) => {
    if (done.has(entity.id)) return;
    done.add(entity.id);
    if (!entity.parentId) {
      entity._parentOff = false;
      return;
    }
    const parent = world.getEntity(entity.parentId);
    if (!parent) {
      entity.parentId = null;
      entity._parentPose = null;
      entity._parentOff = false;
      return;
    }
    visit(parent);
    entity._parentOff = !parent.active;
    const now = poseOf(parent);
    const last = entity._parentPose;
    if (!now) return;
    if (last && (last.x !== now.x || last.y !== now.y || last.rotation !== now.rotation ||
        last.scaleX !== now.scaleX || last.scaleY !== now.scaleY)) {
      follow(entity, last, now, physics);
    }
    entity._parentPose = now;
  };
  for (const entity of world.entities.values()) visit(entity);
}

/** Records each child's current parent pose without moving anything. */
export function primeHierarchy(world) {
  for (const entity of world.entities.values()) {
    if (!entity.parentId) continue;
    const parent = world.getEntity(entity.parentId);
    if (!parent || world.isAncestor(entity.id, parent.id)) entity.parentId = null;
    entity._parentPose = entity.parentId ? poseOf(parent) : null;
  }
}

/** Position/rotation of a child relative to its parent (null if unparented). */
export function getLocal(world, entity) {
  const parent = entity.parentId && world.getEntity(entity.parentId);
  const p = poseOf(parent);
  const t = poseOf(entity);
  if (!p || !t) return null;
  const a = -p.rotation * DEG2RAD;
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  return {
    x: (dx * Math.cos(a) - dy * Math.sin(a)) / nonZero(p.scaleX),
    y: (dx * Math.sin(a) + dy * Math.cos(a)) / nonZero(p.scaleY),
    rotation: t.rotation - p.rotation,
    scaleX: t.scaleX / nonZero(p.scaleX),
    scaleY: t.scaleY / nonZero(p.scaleY),
  };
}

/** Sets some or all local values ({x, y, rotation, scaleX, scaleY}) of a child. */
export function setLocal(world, entity, values) {
  const local = getLocal(world, entity);
  if (!local) return false;
  Object.assign(local, values);
  const p = poseOf(world.getEntity(entity.parentId));
  const t = entity.getComponent(TRANSFORM);
  const b = p.rotation * DEG2RAD;
  const sx = local.x * p.scaleX;
  const sy = local.y * p.scaleY;
  t.x = p.x + sx * Math.cos(b) - sy * Math.sin(b);
  t.y = p.y + sx * Math.sin(b) + sy * Math.cos(b);
  t.rotation = p.rotation + local.rotation;
  t.scaleX = local.scaleX * p.scaleX;
  t.scaleY = local.scaleY * p.scaleY;
  return true;
}

export { poseOf };
