import { describe, expect, it } from "vitest";
import { layoutGraph } from "./layout.js";

describe("layoutGraph", () => {
  it("places connected nodes in the requested reading direction", () => {
    const nodes = [{ id: "a", data: { label: "A" } }, { id: "b", data: { label: "B" } }];
    const edges = [{ source: "a", target: "b" }];
    const vertical = layoutGraph(nodes, edges, "TB");
    const horizontal = layoutGraph(nodes, edges, "LR");
    expect(vertical[1].position.y).toBeGreaterThan(vertical[0].position.y);
    expect(horizontal[1].position.x).toBeGreaterThan(horizontal[0].position.x);
  });
});
