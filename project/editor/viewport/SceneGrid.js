/**
 * editor/viewport/SceneGrid.js
 *
 * Draws the editor-only grid + axes into a dedicated PIXI container that
 * sits ABOVE the runtime's RenderSystem container. None of this exists
 * in the standalone player. Selection/transform gizmos live in
 * TransformGizmo.js; the camera frame gizmo lives in CameraGizmo.js.
 */

export function drawSceneGrid(gridContainer) {
  const RANGE = 4000;
  const FAR_RANGE = 40000; // fills the view when zoomed far out

  const fine = new PIXI.Graphics();
  fine.lineStyle(1, 0x000000, 0.15);
  for (let x = -RANGE; x <= RANGE; x += 20) {
    fine.moveTo(x, -RANGE);
    fine.lineTo(x, RANGE);
  }
  for (let y = -RANGE; y <= RANGE; y += 20) {
    fine.moveTo(-RANGE, y);
    fine.lineTo(RANGE, y);
  }
  gridContainer.addChild(fine);

  const coarse = new PIXI.Graphics();
  coarse.lineStyle(1, 0x000000, 0.3);
  for (let x = -RANGE; x <= RANGE; x += 100) {
    coarse.moveTo(x, -RANGE);
    coarse.lineTo(x, RANGE);
  }
  for (let y = -RANGE; y <= RANGE; y += 100) {
    coarse.moveTo(-RANGE, y);
    coarse.lineTo(RANGE, y);
  }
  gridContainer.addChild(coarse);

  // Sparse grid for far zoom. native = always 1px on screen.
  const far = new PIXI.Graphics();
  far.lineStyle({ width: 1, color: 0x000000, alpha: 0.25, native: true });
  for (let v = -FAR_RANGE; v <= FAR_RANGE; v += 500) {
    far.moveTo(v, -FAR_RANGE);
    far.lineTo(v, FAR_RANGE);
    far.moveTo(-FAR_RANGE, v);
    far.lineTo(FAR_RANGE, v);
  }
  far.visible = false;
  gridContainer.addChild(far);

  const axes = new PIXI.Graphics();
  axes.lineStyle({ width: 1, color: 0x8fc153, alpha: 0.6, native: true });
  axes.moveTo(-FAR_RANGE, 0);
  axes.lineTo(FAR_RANGE, 0);
  axes.lineStyle({ width: 1, color: 0x569ce4, alpha: 0.6, native: true });
  axes.moveTo(0, -FAR_RANGE);
  axes.lineTo(0, FAR_RANGE);
  gridContainer.addChild(axes);

  // Swap to the sparse grid below the old 14% limit, where the dense
  // grids would turn into a solid gray wash.
  return (scale) => {
    const isFar = scale < 0.14;
    fine.visible = coarse.visible = !isFar;
    far.visible = isFar;
  };
}
