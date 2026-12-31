import { describe, expect, it } from "vitest";
import { parseAlgorithm } from "./parser.js";

describe("parseAlgorithm pseudocode", () => {
  it("creates standard input, process, loop, output, and terminator symbols", () => {
    const algorithm = `START
INPUT n
sum = 0
FOR i = 1 TO n
  sum = sum + i
END FOR
OUTPUT sum
END`;
    const { nodes, edges, warnings } = parseAlgorithm(algorithm);

    expect(nodes.map((node) => node.type)).toEqual([
      "start", "inputOutput", "process", "process", "decision",
      "process", "process", "inputOutput", "end",
    ]);
    const condition = nodes.find((node) => node.id === "line-4-condition");
    expect(condition.data.label).toBe("i <= n?");
    expect(edges.find((edge) => edge.source === condition.id && edge.label === "Yes").target).toBe("line-5");
    expect(edges.find((edge) => edge.source === condition.id && edge.label === "No").target).toBe("line-7");
    expect(edges.some((edge) => edge.data?.loop && edge.source === "line-4-increment" && edge.target === condition.id)).toBe(true);
    expect(warnings).toEqual([]);
  });

  it("builds true and false IF paths that rejoin after the conditional", () => {
    const { nodes, edges } = parseAlgorithm(`START
INPUT age
IF age >= 18 THEN
  OUTPUT "adult"
ELSE
  OUTPUT "minor"
END IF
OUTPUT "done"
END`);

    const decision = nodes.find((node) => node.id === "line-3");
    expect(decision.type).toBe("decision");
    expect(edges.some((edge) => edge.source === decision.id && edge.target === "line-4" && edge.label === "Yes")).toBe(true);
    expect(edges.some((edge) => edge.source === decision.id && edge.target === "line-6" && edge.label === "No")).toBe(true);
    expect(edges.some((edge) => edge.source === "line-4" && edge.target === "line-8")).toBe(true);
    expect(edges.some((edge) => edge.source === "line-6" && edge.target === "line-8")).toBe(true);
  });

  it("returns from a WHILE loop on No and marks the back edge", () => {
    const { nodes, edges } = parseAlgorithm(`x = 0
WHILE x < 3
  x = x + 1
OUTPUT x`);
    const decision = nodes.find((node) => node.type === "decision");
    expect(edges.some((edge) => edge.source === "line-3" && edge.target === decision.id && edge.data?.loop)).toBe(true);
    expect(edges.some((edge) => edge.source === decision.id && edge.target === "line-4" && edge.label === "No")).toBe(true);
  });

  it("adds implicit start and end symbols when omitted", () => {
    const { nodes, edges } = parseAlgorithm("x = 1\nOUTPUT x");
    expect(nodes[0]).toMatchObject({ id: "auto-start", type: "start" });
    expect(nodes.at(-1)).toMatchObject({ id: "auto-end", type: "end" });
    expect(edges.at(-1).target).toBe("auto-end");
  });

  it("treats CALL as a subprocess symbol and ignores comments and headings", () => {
    const { nodes } = parseAlgorithm(`# Sum values
ALGORITHM total
START
CALL sort(values)
OUTPUT values
END`);
    expect(nodes.map((node) => node.type)).toEqual(["start", "subprocess", "inputOutput", "end"]);
    expect(nodes[1].data.label).toBe("sort(values)");
  });

  it("marks explicit END and RETURN nodes as terminal", () => {
    const { nodes, edges } = parseAlgorithm("START\nIF done\n  RETURN result\nELSE\n  OUTPUT wait\nEND IF\nEND");
    const returned = nodes.find((node) => node.data.operation === "RETURN");
    expect(returned.type).toBe("end");
    expect(edges.some((edge) => edge.source === returned.id)).toBe(false);
  });

  it("warns when a control block has no indented body", () => {
    const { warnings } = parseAlgorithm("START\nIF ready THEN\nEND IF\nEND");
    expect(warnings.some((warning) => warning.line === 2 && warning.message.includes("no indented body"))).toBe(true);
  });

  it("reports empty algorithms and unmatched block markers without throwing", () => {
    expect(parseAlgorithm(" # empty\n\n").warnings[0].message).toBe("The algorithm is empty.");
    const { warnings } = parseAlgorithm("ELSE\nEND WHILE\nx = 1");
    expect(warnings.some((warning) => warning.message.includes("no matching IF"))).toBe(true);
    expect(warnings.some((warning) => warning.message.includes("Unexpected block end"))).toBe(true);
  });
});
