import { useRef, useState } from "react";
import { BaseEdge, EdgeLabelRenderer, Handle, Position, getSmoothStepPath } from "@xyflow/react";

const nodeNames = {
  start: "START",
  process: "PROCESS",
  decision: "DECISION",
  inputOutput: "INPUT / OUTPUT",
  subprocess: "SUBPROCESS",
  end: "END",
};

export function SelectChevron() {
  return <svg className="select-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m4 6 4 4 4-4" /></svg>;
}

export function FlowNode({ id, type, data, selected }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(data.label);
  const holdTimer = useRef(null);
  const cancelEdit = useRef(false);

  const beginEdit = () => {
    setValue(data.label);
    setEditing(true);
  };
  const finishEdit = () => {
    if (cancelEdit.current) {
      cancelEdit.current = false;
      return;
    }
    setEditing(false);
    if (value.trim() && value !== data.label) data.onLabelChange(id, value.trim());
  };

  return (
    <div className={`flow-node node-${type}${selected ? " is-selected" : ""}`}>
      <Handle type="target" position={Position.Top} />
      <span className="node-kind">{type === "inputOutput" ? data.operation || nodeNames[type] : nodeNames[type] || "PROCESS"}</span>
      {editing ? (
        <input
          aria-label="Edit node text"
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={finishEdit}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              cancelEdit.current = true;
              setValue(data.label);
              event.currentTarget.blur();
              setEditing(false);
            }
          }}
        />
      ) : (
        <div
          className="node-label"
          onDoubleClick={(event) => { event.stopPropagation(); beginEdit(); }}
          onTouchStart={() => { holdTimer.current = setTimeout(beginEdit, 600); }}
          onTouchEnd={() => clearTimeout(holdTimer.current)}
          onTouchMove={() => clearTimeout(holdTimer.current)}
        >
          {data.label}
        </div>
      )}
      {selected && (
        <div className="node-type-control">
          <select
            aria-label="Change node type"
            className="node-type-select nodrag"
            value={type}
            onChange={(event) => data.onTypeChange(id, event.target.value)}
            onClick={(event) => event.stopPropagation()}
          >
            {Object.entries(nodeNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <SelectChevron />
        </div>
      )}
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

export function LabeledEdge(props) {
  const [path, labelX, labelY] = getSmoothStepPath(props);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(props.label ?? "");
  const cancelEdit = useRef(false);
  return (
    <>
      <BaseEdge id={props.id} path={path} markerEnd={props.markerEnd} style={props.style} />
      <EdgeLabelRenderer>
        <div
          className={`edge-label nodrag nopan${editing ? " is-editing" : ""}`}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)` }}
          onDoubleClick={(event) => {
            event.stopPropagation();
            setValue(props.label ?? "");
            setEditing(true);
          }}
        >
          {editing ? (
            <input
              aria-label="Edit connection label"
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onBlur={() => {
                if (cancelEdit.current) {
                  cancelEdit.current = false;
                  return;
                }
                setEditing(false);
                if (value !== (props.label ?? "")) props.data.onLabelChange(props.id, value);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") {
                  cancelEdit.current = true;
                  setValue(props.label ?? "");
                  event.currentTarget.blur();
                  setEditing(false);
                }
              }}
            />
          ) : props.label}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
