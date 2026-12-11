import assert from "node:assert/strict";
globalThis.PIXI = { Graphics: class { clear(){} lineStyle(){} beginFill(){} endFill(){} drawCircle(){} moveTo(){} lineTo(){} } };
const { JointGizmo } = await import("../project/editor/viewport/JointGizmo.js");
const { TRANSFORM } = await import("../project/runtime/components/Transform.js");

// Same formula PhysicsWorld._jointAnchorWorld uses: body pos + anchor rotated by body rotation (NO scale).
const phys = (t, ax, ay) => { const r = t.rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return { x: t.x + ax * c - ay * s, y: t.y + ax * s + ay * c }; };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.011, `${m}: ${a} vs ${b}`);

for (const [rot, sx, sy] of [[0, 1, 1], [30, 2, 2], [-75, 0.5, 3], [200, -1.5, 1]]) {
  const t = { x: 120, y: -40, rotation: rot, scaleX: sx, scaleY: sy };
  const ent = { getComponent: (k) => (k === TRANSFORM ? t : null) };
  const joint = { anchor1X: 10, anchor1Y: -6, anchor2X: 300, anchor2Y: 80, connectedEntityId: null };
  const g = new JointGizmo({ addChild() {} });
  g.draw(ent, joint, null, 1);
  const h1 = g._handles.find((h) => h.key === "anchor1");
  const p = phys(t, 10, -6);
  near(h1.cx, p.x, `dot x rot=${rot} scale=${sx}`); near(h1.cy, p.y, `dot y rot=${rot} scale=${sx}`);

  // grab the dot 4px off-centre, move the mouse to a new spot: dot must land exactly (new spot + same offset)
  g.beginDrag("anchor1", h1.cx + 4, h1.cy - 3);
  const target = { x: 200, y: 55 };
  g.updateDrag(target.x, target.y, joint);
  const landed = phys(t, joint.anchor1X, joint.anchor1Y);
  near(landed.x, target.x - 4, "landed x"); near(landed.y, target.y + 3, "landed y");
  g.endDrag();

  // drag with no pointer info still lands under the cursor
  g.draw(ent, joint, null, 1);
  g.beginDrag("anchor1");
  g.updateDrag(-20, 33, joint);
  const l2 = phys(t, joint.anchor1X, joint.anchor1Y);
  near(l2.x, -20, "no-offset x"); near(l2.y, 33, "no-offset y");
  g.endDrag();

  // world-anchored anchor2: dot position == value
  g.draw(ent, joint, null, 1);
  g.beginDrag("anchor2", 300, 80); g.updateDrag(410.123, -9.876, joint); g.endDrag();
  near(joint.anchor2X, 410.12, "a2x"); near(joint.anchor2Y, -9.88, "a2y");
}
console.log("joint gizmo OK");
