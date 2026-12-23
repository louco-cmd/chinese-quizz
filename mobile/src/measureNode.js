// Rectangle d'un nœud dans la fenêtre (Promise), ou null s'il n'est pas mesurable.
export function measureNode(node) {
  return new Promise((resolve) => {
    if (!node?.measureInWindow) { resolve(null); return; }
    node.measureInWindow((x, y, w, h) => resolve(w && h ? { x, y, w, h } : null));
  });
}

// Centre de `node` dans le repère de `root` (insensible au décalage de barre de statut).
export async function centerIn(root, node) {
  const [r, n] = await Promise.all([measureNode(root), measureNode(node)]);
  return r && n ? { x: n.x - r.x + n.w / 2, y: n.y - r.y + n.h / 2 } : null;
}
