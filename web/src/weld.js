// Parts that share a material and never move on their own are drawn as one. To a phone's processor a
// bolt costs as much as the hull, so what counts is how many parts there are, not how big they are.
import * as THREE from "three";

/** Puts shapes one after another into one. What not all of them have, like texture places, is left out. */
export function joined(shapes) {
  const counts = shapes.map(({ attributes: { position } }) => position.array.length / position.itemSize);
  const total = counts.reduce((sum, n) => sum + n, 0);
  const attributes = {};
  for (const [name, { itemSize }] of Object.entries(shapes[0].attributes)) {
    if (!shapes.every((shape) => shape.attributes[name])) continue;
    const array = new Float32Array(total * itemSize);
    let at = 0;
    for (const shape of shapes) {
      array.set(shape.attributes[name].array, at);
      at += shape.attributes[name].array.length;
    }
    attributes[name] = { array, itemSize };
  }
  const index = [];
  let first = 0;
  shapes.forEach((shape, i) => {
    for (let n = 0; n < (shape.index?.array.length ?? counts[i]); n++) index.push(first + (shape.index?.array[n] ?? n));
    first += counts[i];
  });
  return { attributes, index };
}

export function join(geometries) {
  const { attributes, index } = joined(geometries);
  const whole = new THREE.BufferGeometry();
  for (const [name, { array, itemSize }] of Object.entries(attributes)) whole.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
  whole.setIndex(index);
  return whole;
}

/** Welds everything under `root` that may be, except what is in `moving` or belongs to it. */
export function weld(root, moving = []) {
  const kinds = new Map();
  (function look(node, from) {
    for (const child of node.children) {
      if (moving.includes(child)) continue;
      child.updateMatrix();
      const place = from.clone().multiply(child.matrix);
      if (child.isMesh && !child.isInstancedMesh && !child.children.length) {
        const kind = [child.material.uuid, child.castShadow, child.receiveShadow, child.renderOrder].join();
        if (!kinds.has(kind)) kinds.set(kind, []);
        kinds.get(kind).push({ node: child, place });
      } else look(child, place);
    }
  })(root, new THREE.Matrix4());
  for (const parts of kinds.values()) {
    if (parts.length < 2) continue;
    const [{ node: first }] = parts;
    const whole = new THREE.Mesh(join(parts.map(({ node, place }) => node.geometry.clone().applyMatrix4(place))), first.material);
    for (const name of ["castShadow", "receiveShadow", "renderOrder"]) whole[name] = first[name];
    for (const { node } of parts) {
      const { parent } = node;
      node.removeFromParent();
      if (parent !== root && !parent.children.length) parent.removeFromParent();
    }
    root.add(whole);
  }
}
