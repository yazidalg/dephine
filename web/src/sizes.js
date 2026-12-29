// The sizes of a few nodes as the browser last laid them out. Asking a node itself, after something has
// been written, makes the browser lay the page out on the spot, and the 3D view would do so on every frame.
export function sizesOf(nodes) {
  const sizes = new Map(nodes.map((node) => [node, [0, 0]]));
  const watch = new ResizeObserver((entries) => {
    for (const { target } of entries) sizes.set(target, [target.offsetWidth, target.offsetHeight]);
  });
  for (const node of nodes) watch.observe(node);
  return (node) => sizes.get(node);
}
