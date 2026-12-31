import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background, Controls, ReactFlow, ReactFlowProvider, useReactFlow,
  addEdge, applyEdgeChanges, applyNodeChanges,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import { parseAlgorithm } from "./parser.js";
import { layoutGraph } from "./layout.js";
import { FlowNode, LabeledEdge, SelectChevron } from "./FlowNodes.jsx";

const EXAMPLE = `START
INPUT n
sum = 0
FOR i = 1 TO n
  sum = sum + i
END FOR
OUTPUT sum
END`;
const STORAGE_KEY = "algorithm-flow-project";
const THEME_KEY = "outline-flow-theme";
const nodeTypes = {
  start: FlowNode,
  process: FlowNode,
  decision: FlowNode,
  inputOutput: FlowNode,
  subprocess: FlowNode,
  end: FlowNode,
};
const edgeTypes = { smoothstep: LabeledEdge };
const defaultEdgeOptions = { type: "smoothstep", markerEnd: { type: "arrowclosed" } };
const nodeTypeNames = new Set(Object.keys(nodeTypes));
const nodeTypeLabels = {
  start: "Start",
  process: "Process",
  decision: "Decision",
  inputOutput: "Input / Output",
  subprocess: "Subprocess",
  end: "End",
};

function UndoIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 4 3.5 6.5 6 9M4 6.5h4.25a3.75 3.75 0 1 1 0 7.5H7" /></svg>;
}

function RedoIcon() {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m10 4 2.5 2.5L10 9m2-2.5H7.75a3.75 3.75 0 1 0 0 7.5H9" /></svg>;
}

function projectDataError(data) {
  if (!data || typeof data.outline !== "string" || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
    return "Expected JSON with an outline, nodes array, and edges array.";
  }
  const nodeIds = new Set();
  const nodesAreValid = data.nodes.every((node) => {
    if (!node || typeof node.id !== "string" || nodeIds.has(node.id) || !nodeTypeNames.has(node.type) ||
      !node.data || typeof node.data.label !== "string") return false;
    nodeIds.add(node.id);
    return true;
  });
  if (!nodesAreValid) return "One or more nodes are invalid, or node IDs are duplicated.";
  const edgeIds = new Set();
  const edgesAreValid = data.edges.every((edge) => {
    if (!edge || typeof edge.id !== "string" || edgeIds.has(edge.id) ||
      typeof edge.source !== "string" || typeof edge.target !== "string" ||
      !nodeIds.has(edge.source) || !nodeIds.has(edge.target) ||
      (edge.label !== undefined && typeof edge.label !== "string")) return false;
    edgeIds.add(edge.id);
    return true;
  });
  return edgesAreValid ? "" : "One or more connections are invalid or refer to a missing node.";
}

function readSavedProject() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (saved && !projectDataError(saved)) {
      return {
        ...saved,
        warnings: parseAlgorithm(saved.outline).warnings,
      };
    }
    if (saved) console.warn("The saved flowchart is invalid; the example project was restored.");
  } catch (error) {
    console.warn("Could not restore the saved flowchart.", error);
  }
  const graph = parseAlgorithm(EXAMPLE);
  return { outline: EXAMPLE, nodes: layoutGraph(graph.nodes, graph.edges), edges: graph.edges, warnings: graph.warnings, direction: "TB", manual: false };
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `node-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function AppContent() {
  const [project, setProject] = useState(readSavedProject);
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === "light" || saved === "dark" ? saved : document.documentElement.dataset.theme || "dark";
    } catch {
      return document.documentElement.dataset.theme || "dark";
    }
  });
  const [direction, setDirection] = useState(project.direction ?? "TB");
  const [mobileTab, setMobileTab] = useState("outline");
  const [confirmation, setConfirmation] = useState("");
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState("");
  const fileInput = useRef(null);
  const history = useRef({ past: [], future: [] });
  const flowRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
      setStorageError(`Theme could not be saved: ${error.message}`);
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...project, direction, theme }));
      setStorageError("");
    } catch (error) {
      setStorageError(`Project could not be saved: ${error.message}`);
    }
  }, [project, direction, theme]);

  const remember = useCallback(() => {
    const { past } = history.current;
    const snapshot = { nodes: project.nodes, edges: project.edges };
    past.push(snapshot);
    if (past.length > 50) past.shift();
    history.current.future = [];
  }, [project.nodes, project.edges]);

  const updateNodes = useCallback((changes) => {
    setProject((current) => ({ ...current, nodes: applyNodeChanges(changes, current.nodes) }));
  }, []);
  const updateEdgeChanges = useCallback((changes) => {
    const removesEdge = changes.some((change) => change.type === "remove");
    if (removesEdge) remember();
    setProject((current) => ({
      ...current,
      edges: applyEdgeChanges(changes, current.edges),
      manual: current.manual || removesEdge,
    }));
  }, [remember]);
  const updateEdges = useCallback((update) => {
    setProject((current) => ({
      ...current,
      edges: typeof update === "function" ? update(current.edges) : update,
      manual: true,
    }));
  }, []);

  const updateNodeLabel = useCallback((id, label) => {
    remember();
    setProject((current) => ({
      ...current, manual: true,
      nodes: current.nodes.map((node) => node.id === id ? { ...node, data: { ...node.data, label } } : node),
    }));
  }, [remember]);

  const updateNodeType = useCallback((id, type) => {
    remember();
    setProject((current) => ({
      ...current, manual: true,
      nodes: current.nodes.map((node) => node.id === id
        ? { ...node, type, data: { ...node.data, operation: nodeTypeLabels[type].toUpperCase() } }
        : node),
    }));
  }, [remember]);

  const updateEdgeLabel = useCallback((id, label) => {
    remember();
    setProject((current) => ({
      ...current, manual: true,
      edges: current.edges.map((edge) => edge.id === id ? { ...edge, label } : edge),
    }));
  }, [remember]);

  const flowNodes = useMemo(() => project.nodes.map((node) => ({
    ...node,
    data: { ...node.data, onLabelChange: updateNodeLabel, onTypeChange: updateNodeType },
  })), [project.nodes, updateNodeLabel, updateNodeType]);
  const flowEdges = useMemo(() => project.edges.map((edge) => ({
    ...edge, type: "smoothstep",
    style: {
      ...edge.style,
      ...(edge.data?.loop
        ? { strokeDasharray: "5 4" }
        : {}),
    },
    data: { ...edge.data, onLabelChange: updateEdgeLabel },
  })), [project.edges, updateEdgeLabel]);

  const runGenerate = (replace = false) => {
    if (project.manual && !replace) {
      setConfirmation("generate");
      return;
    }
    const parsed = parseAlgorithm(project.outline);
    const oldPositions = new Map();
    project.nodes.forEach((node) => {
      const key = node.data?.sourceText ?? node.data?.label;
      if (!oldPositions.has(key)) oldPositions.set(key, []);
      oldPositions.get(key).push(node.position);
    });
    const laidOut = layoutGraph(parsed.nodes, parsed.edges, direction).map((node) => {
      const key = node.data.sourceText ?? node.data.label;
      const positions = oldPositions.get(key);
      return positions?.length ? { ...node, position: positions.shift() } : node;
    });
    history.current = { past: [], future: [] };
    setProject((current) => ({
      ...current, nodes: laidOut, edges: parsed.edges, warnings: parsed.warnings, manual: false,
    }));
    setConfirmation("");
    setMobileTab("flowchart");
  };

  const undo = useCallback(() => {
    const previous = history.current.past.pop();
    if (!previous) return;
    history.current.future.push({ nodes: project.nodes, edges: project.edges });
    setProject((current) => ({
      ...current,
      nodes: previous.nodes,
      edges: previous.edges,
      manual: true,
    }));
  }, [project.nodes, project.edges]);

  const redo = useCallback(() => {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push({ nodes: project.nodes, edges: project.edges });
    setProject((current) => ({
      ...current,
      nodes: next.nodes,
      edges: next.edges,
      manual: true,
    }));
  }, [project.nodes, project.edges]);

  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target;
      const typing = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !typing) {
        event.preventDefault();
        event.shiftKey ? redo() : undo();
      }
      if ((event.key === "Delete" || event.key === "Backspace") && !typing) {
        const selectedNodes = project.nodes.filter((node) => node.selected);
        const selectedEdges = project.edges.filter((edge) => edge.selected);
        if (selectedNodes.length || selectedEdges.length) {
          event.preventDefault();
          deleteSelected();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const deleteSelected = () => {
    const selectedNodes = project.nodes.filter((node) => node.selected);
    const selectedEdges = project.edges.filter((edge) => edge.selected);
    if (!selectedNodes.length && !selectedEdges.length) return;
    remember();
    const removedIds = new Set(selectedNodes.map((node) => node.id));
    setProject((current) => ({
      ...current, manual: true,
      nodes: current.nodes.filter((node) => !removedIds.has(node.id)),
      edges: current.edges.filter((edge) => !edge.selected && !removedIds.has(edge.source) && !removedIds.has(edge.target)),
    }));
  };

  const addNode = (type) => {
    remember();
    const node = {
      id: makeId(), type, position: { x: 120 + project.nodes.length * 18, y: 100 + project.nodes.length * 18 },
      data: { label: `New ${nodeTypeLabels[type]}`, line: null, sourceText: "", operation: nodeTypeLabels[type].toUpperCase() },
    };
    setProject((current) => ({ ...current, nodes: [...current.nodes, node], manual: true }));
    setMobileTab("flowchart");
  };

  const relayout = () => {
    remember();
    setProject((current) => ({ ...current, nodes: layoutGraph(current.nodes, current.edges, direction), manual: true }));
  };

  const requestNew = () => {
    if (project.manual || project.outline.trim() || project.nodes.length) setConfirmation("new");
    else clearProject();
  };
  const clearProject = () => {
    history.current = { past: [], future: [] };
    setProject({ outline: "", nodes: [], edges: [], warnings: parseAlgorithm("").warnings, manual: false });
    setConfirmation("");
    setMobileTab("outline");
  };

  const importProject = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const validationError = projectDataError(data);
      if (validationError) throw new Error(validationError);
      const parsed = parseAlgorithm(data.outline);
      const nodes = data.nodes.map((node) => ({
        ...node,
        position: node.position && Number.isFinite(node.position.x) && Number.isFinite(node.position.y) ? node.position : { x: 0, y: 0 },
      }));
      history.current = { past: [], future: [] };
      setProject({ outline: data.outline, nodes, edges: data.edges, warnings: parsed.warnings, manual: false });
      setConfirmation("");
      setNotice("");
      setMobileTab("flowchart");
    } catch (error) {
      setNotice(`Import failed: ${error.message}`);
    } finally {
      event.target.value = "";
    }
  };

  const exportJson = () => downloadFile(
    new Blob([JSON.stringify({ outline: project.outline, nodes: project.nodes, edges: project.edges }, null, 2)], { type: "application/json" }),
    "algorithm-flowchart.json",
  );

  const exportPng = async () => {
    let exportHost;
    try {
      if (!flowRef.current) throw new Error("The flowchart canvas is not ready yet.");
      const nodes = flowRef.current.getNodes();
      if (!nodes.length) throw new Error("Add at least one node before exporting an image.");
      const bounds = flowRef.current.getNodesBounds(nodes);
      const padding = 48;
      const width = Math.ceil(bounds.width + padding * 2);
      const height = Math.ceil(bounds.height + padding * 2);
      const viewport = document.querySelector(".react-flow__viewport");
      if (!viewport) throw new Error("The flowchart canvas is not ready yet.");
      exportHost = document.createElement("div");
      exportHost.className = "react-flow flow-export-host";
      Object.assign(exportHost.style, {
        position: "fixed", left: "-100000px", top: "0", width: `${width}px`, height: `${height}px`,
        overflow: "hidden", backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
      });
      const exportViewport = viewport.cloneNode(true);
      Object.assign(exportViewport.style, {
        position: "absolute", left: "0", top: "0", width: `${width}px`, height: `${height}px`,
        transformOrigin: "0 0", transform: `translate(${padding - bounds.x}px, ${padding - bounds.y}px) scale(1)`,
      });
      exportViewport.querySelectorAll(".selected, .is-selected").forEach((element) => {
        element.classList.remove("selected", "is-selected");
      });
      exportViewport.querySelectorAll(".node-type-select, .react-flow__handle, .react-flow__selection, .react-flow__nodesselection-rect")
        .forEach((element) => element.remove());
      exportHost.append(exportViewport);
      document.body.append(exportHost);
      const dataUrl = await toPng(exportViewport, {
        width, height, pixelRatio: 2,
        backgroundColor: getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(),
      });
      const response = await fetch(dataUrl);
      downloadFile(await response.blob(), "algorithm-flowchart.png");
      setNotice("");
    } catch (error) {
      setNotice(`PNG export failed: ${error.message}`);
    } finally {
      exportHost?.remove();
    }
  };

  return (
    <main className="app-shell">
      <header className="app-header">
        <h1>Algorithm to Flowchart</h1>
        <div className="header-actions">
          <button className="quiet-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "Light" : "Dark"}</button>
          <button onClick={requestNew}>New</button>
          <button onClick={() => fileInput.current?.click()}>Import</button>
          <div className="export-menu">
            <button className="export-button" aria-haspopup="true" onClick={(event) => event.currentTarget.parentElement.classList.toggle("open")}>Export</button>
            <div className="export-options">
              <button onClick={(event) => { exportPng(); event.currentTarget.parentElement.parentElement.classList.remove("open"); }}>Export PNG</button>
              <button onClick={(event) => { exportJson(); event.currentTarget.parentElement.parentElement.classList.remove("open"); }}>Export JSON</button>
            </div>
          </div>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={importProject} aria-label="Import a flowchart JSON file" />
        </div>
      </header>

      {(notice || storageError) && <div role="alert" className="notice">{notice || storageError}</div>}
      <nav className="mobile-tabs" aria-label="Panels">
        <button className={mobileTab === "outline" ? "active" : ""} onClick={() => setMobileTab("outline")}>Outline</button>
        <button className={mobileTab === "flowchart" ? "active" : ""} onClick={() => setMobileTab("flowchart")}>Flowchart</button>
      </nav>
      <div className="workspace">
        <section className={`outline-panel${mobileTab === "outline" ? " mobile-active" : ""}`} aria-label="Outline editor">
          <div className="panel-heading"><h2>Algorithm pseudocode</h2></div>
          <label className="sr-only" htmlFor="outline-input">Algorithm pseudocode</label>
          <textarea
            id="outline-input"
            value={project.outline}
            onChange={(event) => {
              setProject((current) => ({ ...current, outline: event.target.value, warnings: parseAlgorithm(event.target.value).warnings }));
            }}
            spellCheck="false"
            placeholder="Enter pseudocode, one statement per line..."
          />
          <button className="primary-button generate-button" onClick={() => runGenerate()}>Generate flowchart</button>
          {confirmation && (
            <div className="confirm-box" role="alert">
              <span>{confirmation === "generate" ? "Regenerating replaces your manual edits. Continue?" : "Starting a new project clears your current outline and chart. Continue?"}</span>
              <button onClick={() => setConfirmation("")}>Cancel</button>
              <button className="primary-button" onClick={() => confirmation === "generate" ? runGenerate(true) : clearProject()}>{confirmation === "generate" ? "Replace" : "New project"}</button>
            </div>
          )}
          <div className="warnings" aria-live="polite" aria-label="Outline warnings">
            {project.warnings.length > 0 && <h3>Warnings</h3>}
            <ul>{project.warnings.map((warning, index) => <li key={`${warning.line}-${index}`}>Line {warning.line}: {warning.message}</li>)}</ul>
          </div>
          <details className="syntax-guide">
            <summary>Syntax guide</summary>
            <p>Enter structured pseudocode, with one instruction per line. Indent the bodies of IF, WHILE, and FOR blocks by two or four spaces.</p>
            <ul>
              <li>Use <code>START</code>/<code>END</code>, <code>INPUT</code>/<code>OUTPUT</code>, assignments, and <code>CALL</code>.</li>
              <li>Use <code>IF condition THEN</code>, optional <code>ELSE</code>, and <code>END IF</code> for branches.</li>
              <li>Use <code>WHILE condition</code> / <code>END WHILE</code> or <code>FOR i = 1 TO n</code> / <code>END FOR</code> for loops.</li>
              <li>Indent block bodies. Closing keywords are optional when indentation clearly ends the block. Lines beginning with <code>#</code> or <code>//</code> are comments.</li>
              <li>Missing START/END symbols are added automatically where the graph has a clear entry or exit.</li>
            </ul>
            <pre>{EXAMPLE}</pre>
          </details>
        </section>

        <section className={`canvas-panel${mobileTab === "flowchart" ? " mobile-active" : ""}`} aria-label="Flowchart canvas">
          <div className="canvas-toolbar" role="toolbar" aria-label="Flowchart tools">
            <div className="tool-group layout-tools" role="group" aria-label="Layout tools">
              <label className="toolbar-label" htmlFor="direction-select">Layout</label>
              <div className="select-control">
                <select id="direction-select" aria-label="Layout direction" value={direction} onChange={(event) => setDirection(event.target.value)}>
                  <option value="TB">Top to bottom</option><option value="LR">Left to right</option>
                </select>
                <SelectChevron />
              </div>
              <button onClick={relayout}>Re-layout</button>
              <button onClick={() => flowRef.current?.fitView({ padding: 0.2 })}>Fit view</button>
            </div>
            <div className="tool-group node-tools" role="group" aria-label="Node and history tools">
              <label className="toolbar-label" htmlFor="add-node-select">Add node</label>
              <div className="select-control">
                <select id="add-node-select" aria-label="Add node type" value="" onChange={(event) => { if (event.target.value) addNode(event.target.value); event.target.value = ""; }}>
                  <option value="">Choose type</option>
                  <option value="process">Process</option>
                  <option value="decision">Decision</option>
                  <option value="inputOutput">Input / Output</option>
                  <option value="subprocess">Subprocess</option>
                  <option value="start">Start</option>
                  <option value="end">End</option>
                </select>
                <SelectChevron />
              </div>
              <button onClick={deleteSelected}>Delete selected</button>
            </div>
            <div className="tool-group history-tools" role="group" aria-label="History tools">
              <button className="icon-button" title="Undo (Ctrl/Cmd+Z)" aria-label="Undo" onClick={undo} disabled={!history.current.past.length}><UndoIcon /></button>
              <button className="icon-button" title="Redo (Shift+Ctrl/Cmd+Z)" aria-label="Redo" onClick={redo} disabled={!history.current.future.length}><RedoIcon /></button>
            </div>
          </div>
          <FlowCanvas
            nodes={flowNodes}
            edges={flowEdges}
            setNodes={updateNodes}
            setEdges={updateEdges}
            onEdgesChange={updateEdgeChanges}
            remember={remember}
            onDragStop={() => {
              setProject((current) => ({ ...current, manual: true }));
            }}
            flowRef={flowRef}
            setMobileTab={setMobileTab}
          />
        </section>
      </div>
    </main>
  );
}

function FlowCanvas({ nodes, edges, setNodes, setEdges, onEdgesChange, remember, onDragStop, flowRef, setMobileTab }) {
  const instance = useReactFlow();
  useEffect(() => { flowRef.current = instance; }, [flowRef, instance]);
  const onConnect = useCallback((connection) => {
    remember();
    setEdges((current) => addEdge({ ...connection, type: "smoothstep", id: `edge-${makeId()}` }, current));
  }, [remember, setEdges]);

  return (
    <div className="flow-surface">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={setNodes}
        onEdgesChange={onEdgesChange}
        onNodeDragStart={remember}
        onNodeDragStop={onDragStop}
        onConnect={onConnect}
        onPaneClick={() => setMobileTab("flowchart")}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        deleteKeyCode={null}
      >
        <Background color="var(--canvas-dot)" gap={24} size={1} />
        <Controls />
      </ReactFlow>
    </div>
  );
}

function downloadFile(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  return <ReactFlowProvider><AppContent /></ReactFlowProvider>;
}
