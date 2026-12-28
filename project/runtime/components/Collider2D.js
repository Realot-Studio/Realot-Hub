/**
 * runtime/components/Collider2D.js
 *
 * Plain physics-shape data. Separate from Rigidbody2D on purpose (same
 * split Unity uses): a Rigidbody2D says HOW an entity moves (Dynamic /
 * Kinematic / Static), a Collider2D says WHAT SHAPE it collides as. An
 * entity can have a Collider2D with no Rigidbody2D at all (Rapier still
 * treats it as a static collider), matching Unity's "collider-only"
 * convention.
 *
 * No Rapier objects live here — this is pure serializable data. Rapier
 * collider handles are built/kept in sync by
 * runtime/physics/PhysicsWorld.js.
 *
 * RUNTIME-ONLY FILE.
 */

export const COLLIDER_2D = "Collider2D";

// Named physics layers — same slot-based design as Unity's Layer system.
// Layer 0 (Default) is the everything-collides-with-everything baseline.
// Assign objects to named layers and configure per-collider masks in the
// Inspector to control which pairs physically interact and receive script
// callbacks (onCollisionEnter / onTriggerEnter).
export const LAYER_COUNT = 16;

/**
 * Encodes a layer + mask pair into Rapier's 32-bit collision groups word.
 *   bits  0-15 = membership  (which layer this collider IS on)
 *   bits 16-31 = filter      (which layers it CAN interact with)
 *
 * Two colliders A and B interact only when BOTH of these hold:
 *   (A.membership & B.filter) !== 0
 *   (B.membership & A.filter) !== 0
 *
 * @param {number} layer  0–15: which layer this collider belongs to
 * @param {number} mask   16-bit mask: which layers it can collide with
 * @returns {number} 32-bit groups word for Rapier
 */
export function makeCollisionGroups(layer, mask) {
  const membership = (1 << (layer & 0xF)) & 0xFFFF;
  const filter     = mask & 0xFFFF;
  return membership | (filter << 16);
}

export const ColliderShape = Object.freeze({
  BOX: "Box",
  CIRCLE: "Circle",
  CAPSULE: "Capsule",
  POLYGON: "Polygon",
});

export const MIN_POLYGON_POINTS = 3;
export const MAX_POLYGON_POINTS = 15;

const DEFAULT_POLYGON = [{ x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0, y: -0.5 }];

/** A private copy of 3..15 finite points; extra points are dropped. */
export function cleanPolygonPoints(points) {
  const out = (Array.isArray(points) ? points : [])
    .slice(0, MAX_POLYGON_POINTS)
    .map((p) => ({ x: Number(p && p.x) || 0, y: Number(p && p.y) || 0 }));
  return out.length >= MIN_POLYGON_POINTS ? out : DEFAULT_POLYGON.map((p) => ({ ...p }));
}

/** Upgrades data saved when this shape was called "Triangle" (in place). */
export function normalizeColliderData(data) {
  if (!data) return data;
  if (data.shape === "Triangle") data.shape = ColliderShape.POLYGON;
  if (data.trianglePoints) {
    if (!data.polygonPoints) data.polygonPoints = data.trianglePoints;
    delete data.trianglePoints;
  }
  return data;
}

/** New array with a point added halfway along the edge after `index`
 *  (null if already at the maximum). */
export function insertPolygonPoint(points, index) {
  if (points.length >= MAX_POLYGON_POINTS) return null;
  const a = points[index];
  const b = points[(index + 1) % points.length];
  const out = points.map((p) => ({ x: p.x, y: p.y }));
  out.splice(index + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  return out;
}

/** New array without point `index` (null if already at the minimum). */
export function removePolygonPoint(points, index) {
  if (points.length <= MIN_POLYGON_POINTS || !points[index]) return null;
  return points.filter((_, i) => i !== index).map((p) => ({ x: p.x, y: p.y }));
}

/** Index of the edge that is longest, used by "Add point" buttons. */
export function longestPolygonEdge(points) {
  let best = 0;
  let len = -1;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d > len) { len = d; best = i; }
  });
  return best;
}

// Which face of a one-way platform is solid. "Up" = classic jump-through
// platform (stand on top, pass through from below). "Down" = the mirror
// image (solid only when hit from below, pass through from above).
export const OneWayDirection = Object.freeze({
  UP: "Up",
  DOWN: "Down",
});

export class Collider2D {
  constructor({
    shape = ColliderShape.BOX,
    width = 1,
    height = 1,
    radius = 0.5,
    // Capsule: a "stadium" shape (rectangle with semicircle caps) —
    // matches Rapier's ColliderDesc.capsule(halfHeight, radius), whose
    // principal axis is Y (i.e. it's a vertical pill by default, the
    // conventional orientation for a 2D character collider).
    capsuleHalfHeight = 0.5,
    capsuleRadius = 0.3,
    // Polygon: 3 to 15 points in the entity's LOCAL space (same space as
    // offsetX/offsetY), in order around the outline. May be concave.
    polygonPoints,
    trianglePoints, // old name, still accepted from saved scenes
    offsetX = 0,
    offsetY = 0,
    // Collider-only rotation, in degrees, applied on top of the entity's
    // own Transform.rotation. The collider turns around ITS OWN centre
    // (the offset point), so the sprite / shape renderer does not move.
    // Pair it with SpriteRenderer/ShapeRenderer.visualRotation to rotate
    // only what is drawn instead.
    rotation = 0,
    isTrigger = false,
    // One-way platform: solid only when the other body is landing on it
    // from above; a body approaching from below or the side passes
    // straight through, like a Mario/Metroidvania jump-through platform.
    // Implemented via Rapier's PhysicsHooks.filterContactPair — see
    // PhysicsWorld.js's step() for the actual per-contact test (checked
    // there rather than here since it needs live position data from
    // both bodies, which isn't available on the component itself).
    // No effect on a Trigger collider (isTrigger already skips real
    // contact resolution entirely) or on shapes other than Box (one-way
    // platforms are conventionally flat, thin, rectangular surfaces).
    isOneWayPlatform = false,
    oneWayDirection = OneWayDirection.UP,
    friction = 0.5,
    restitution = 0,
    density = 1,
    // Collision layer/mask — inspired by Unity's physics layer matrix.
    // layer: which of the 16 named layers this collider belongs to.
    // mask:  16-bit bitmask of layers this collider CAN physically interact
    //        with. Two colliders interact only when EACH is in the other's mask.
    // Default: layer 0 (Default), mask 0xFFFF (collides with all layers).
    layer = 0,
    mask  = 0xFFFF,
  } = {}) {
    this.shape = shape === "Triangle" ? ColliderShape.POLYGON : shape;
    // Box
    this.width = width;
    this.height = height;
    // Circle
    this.radius = radius;
    // Capsule
    this.capsuleHalfHeight = capsuleHalfHeight;
    this.capsuleRadius = capsuleRadius;
    // Polygon: always a private copy
    this.polygonPoints = cleanPolygonPoints(polygonPoints || trianglePoints || DEFAULT_POLYGON);
    // Shared
    this.offsetX = offsetX;
    this.offsetY = offsetY;
    this.rotation = Number.isFinite(Number(rotation)) ? Number(rotation) : 0;
    this.isTrigger = isTrigger;
    this.isOneWayPlatform = isOneWayPlatform;
    this.oneWayDirection = oneWayDirection === OneWayDirection.DOWN ? OneWayDirection.DOWN : OneWayDirection.UP;
    this.friction = friction;
    this.restitution = restitution;
    this.density = density;
    this.layer = layer;
    this.mask  = mask;
  }
}
