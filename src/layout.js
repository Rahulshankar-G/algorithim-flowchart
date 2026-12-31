import dagre from "dagre";

const NODE_WIDTH = 216;
const NODE_HEIGHT = 88;

export function getNodeDimensions(node) {
  const width = node.type === "decision" || node.type === "inputOutput" ? 232 : NODE_WIDTH;
  const baseHeight = node.type === "decision" ? 144 : NODE_HEIGHT;
  const charactersPerLine = node.type === "decision" ? 18 : 22;
  const lines = Math.max(1, Math.ceil(String(node.data?.label ?? "").length / charactersPerLine));
  return { width, height: Math.max(baseHeight, lines * 23 + 48) };
}

export function layoutGraph(nodes, edges, direction = "TB") {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: direction, nodesep: 48, ranksep: 72, marginx: 24, marginy: 24 });

  nodes.forEach((node) => {
    const { width, height } = getNodeDimensions(node);
    graph.setNode(node.id, { width, height });
  });
  edges.forEach((edge) => graph.setEdge(edge.source, edge.target));
  dagre.layout(graph);

  return nodes.map((node) => {
    const { x, y } = graph.node(node.id);
    return { ...node, position: { x: x - graph.node(node.id).width / 2, y: y - graph.node(node.id).height / 2 } };
  });
}
