const BULLET = /^(?:[-*•]\s+|\d+[.)]\s+)/;

function indentationOf(line) {
  return [...(line.match(/^[ \t]*/)?.[0] ?? "")]
    .reduce((width, character) => width + (character === "\t" ? 2 : 1), 0);
}

function blockEndOf(text) {
  if (/^(?:END\s*IF|ENDIF|FI)$/i.test(text)) return "if";
  if (/^(?:END\s*WHILE|ENDWHILE|OD)$/i.test(text)) return "while";
  if (/^(?:END\s*FOR|ENDFOR|NEXT(?:\s+\w+)?)$/i.test(text)) return "for";
  return "";
}

function isElse(text) {
  return /^ELSE\s*:?\s*$/i.test(text);
}

function controlOf(text) {
  if (/^ELSE\s+IF\b/i.test(text)) return { kind: "unsupported", label: text };
  if (/^IF\b/i.test(text)) {
    const condition = text.replace(/^IF\b/i, "").replace(/\s+THEN\s*$/i, "").replace(/:\s*$/, "").trim();
    return { kind: "if", condition };
  }
  if (/^WHILE\b/i.test(text)) {
    const condition = text.replace(/^WHILE\b/i, "").replace(/\s+DO\s*$/i, "").replace(/:\s*$/, "").trim();
    return { kind: "while", condition };
  }
  if (/^FOR\b/i.test(text)) {
    const clause = text.replace(/^FOR\s+/i, "").replace(/\s+DO\s*$/i, "").replace(/:\s*$/, "");
    const match = clause.match(/^([A-Za-z_]\w*)\s*(?:=|<-|←|FROM)\s*(.+?)\s+TO\s+(.+?)(?:\s+STEP\s+(.+))?$/i);
    if (!match) return { kind: "unsupported", label: text };
    return {
      kind: "for",
      variable: match[1],
      start: match[2].trim(),
      end: match[3].trim(),
      step: (match[4] ?? "1").trim(),
    };
  }
  return null;
}

function actionOf(text) {
  if (/^(?:START(?:\s+ALGORITHM)?|BEGIN(?:\s+ALGORITHM)?)$/i.test(text)) {
    return { kind: "action", type: "start", label: "Start", sourceText: text };
  }
  if (/^(?:END(?:\s+ALGORITHM)?|STOP|HALT)$/i.test(text)) {
    return { kind: "action", type: "end", label: "End", operation: "END", sourceText: text };
  }
  if (/^RETURN\b/i.test(text)) {
    const value = text.replace(/^RETURN\b/i, "").trim();
    return {
      kind: "action",
      type: "end",
      label: value ? `Return ${value}` : "Return",
      operation: "RETURN",
      sourceText: text,
    };
  }

  const io = text.match(/^(INPUT|READ|GET|OUTPUT|PRINT|DISPLAY|WRITE)\b\s*(.*)$/i);
  if (io) {
    const verb = io[1].toUpperCase();
    const operation = ["INPUT", "READ", "GET"].includes(verb) ? "INPUT" : "OUTPUT";
    return {
      kind: "action",
      type: "inputOutput",
      label: io[2].trim() || (operation === "INPUT" ? "Read a value" : "Display a result"),
      operation,
      sourceText: text,
    };
  }

  const call = text.match(/^CALL\b\s*(.*)$/i);
  if (call) {
    return { kind: "action", type: "subprocess", label: call[1].trim() || "Procedure", operation: "CALL", sourceText: text };
  }

  const process = text.replace(/^PROCESS\s*:\s*/i, "").trim();
  return { kind: "action", type: "process", label: process, operation: "PROCESS", sourceText: text };
}

export function parseAlgorithm(text) {
  const warnings = [];
  const lines = String(text ?? "").split(/\r?\n/).flatMap((raw, index) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//")) return [];
    const content = trimmed.replace(BULLET, "").trim();
    if (!content || /^ALGORITHM(?:\s|$)/i.test(content)) return [];
    return [{ number: index + 1, indent: indentationOf(raw), text: content }];
  });

  if (!lines.length) {
    return { nodes: [], edges: [], warnings: [{ line: 1, message: "The algorithm is empty." }] };
  }

  const warn = (line, message) => warnings.push({ line, message });

  function nextBodyIndent(startIndex, parentIndent) {
    const next = lines[startIndex];
    if (!next || next.indent <= parentIndent || blockEndOf(next.text) || isElse(next.text)) return null;
    return next.indent;
  }

  function parseSequence(startIndex, sequenceIndent, parentIndent = -1, allowElse = false) {
    const entries = [];
    let index = startIndex;
    while (index < lines.length) {
      const line = lines[index];
      const closing = blockEndOf(line.text);
      if (closing && parentIndent >= 0 && line.indent <= parentIndent) {
        return { entries, index, marker: { type: "close", value: closing } };
      }
      if (closing) {
        warn(line.number, `Unexpected block end "${line.text}".`);
        index += 1;
        continue;
      }
      if (isElse(line.text)) {
        if (allowElse && line.indent <= parentIndent) return { entries, index, marker: { type: "else" } };
        warn(line.number, "ELSE has no matching IF.");
        index += 1;
        continue;
      }
      if (line.indent < sequenceIndent) return { entries, index, marker: null };
      if (line.indent > sequenceIndent) {
        warn(line.number, "Unexpected indentation; indent only inside IF, WHILE, or FOR blocks.");
      }

      const control = controlOf(line.text);
      if (!control) {
        if (/^(?:SWITCH|CASE|BREAK|CONTINUE|GOTO)\b/i.test(line.text)) {
          warn(line.number, `"${line.text.split(/\s+/)[0]}" is shown as a process; its control-flow behavior is not inferred.`);
        }
        entries.push({ ...actionOf(line.text), line: line.number });
        index += 1;
        continue;
      }

      if (control.kind === "unsupported") {
        warn(line.number, "This control statement is not supported; shown as a process.");
        entries.push({ ...actionOf(line.text), line: line.number });
        index += 1;
        continue;
      }

      const children = [];
      const elseChildren = [];
      const bodyIndent = nextBodyIndent(index + 1, line.indent);
      let nextIndex = index + 1;
      let marker = null;
      if (bodyIndent === null) {
        warn(line.number, `${control.kind.toUpperCase()} has no indented body.`);
      } else {
        const body = parseSequence(index + 1, bodyIndent, line.indent, control.kind === "if");
        children.push(...body.entries);
        nextIndex = body.index;
        marker = body.marker;
      }

      if (control.kind === "if" && isElse(lines[nextIndex]?.text ?? "") && lines[nextIndex].indent <= line.indent) {
        nextIndex += 1;
        const elseIndent = nextBodyIndent(nextIndex, line.indent);
        if (elseIndent === null) {
          warn(lines[nextIndex - 1].number, "ELSE has no indented body.");
        } else {
          const elseBody = parseSequence(nextIndex, elseIndent, line.indent);
          elseChildren.push(...elseBody.entries);
          nextIndex = elseBody.index;
          marker = elseBody.marker;
        }
      }

      const closingLine = lines[nextIndex];
      const closingKind = closingLine && closingLine.indent <= line.indent ? blockEndOf(closingLine.text) : "";
      if (closingKind) {
        if (closingKind === control.kind) nextIndex += 1;
        else warn(closingLine.number, `Expected END ${control.kind.toUpperCase()} before ${closingLine.text}.`);
      } else if (marker?.type === "close" && marker.value !== control.kind) {
        warn(line.number, `Unexpected ${marker.value.toUpperCase()} block end.`);
      }

      entries.push({
        ...control,
        line: line.number,
        children,
        elseChildren,
      });
      index = nextIndex;
    }
    return { entries, index, marker: null };
  }

  const statements = parseSequence(0, 0).entries;
  const nodes = [];
  const edges = [];
  let edgeNumber = 0;

  const addNode = (id, type, label, line, sourceText, operation = "") => {
    nodes.push({
      id,
      type,
      position: { x: 0, y: 0 },
      data: { label: label || "(untitled step)", line, sourceText, operation },
    });
    return id;
  };
  const addEdge = (source, target, label = "", loop = false) => {
    edges.push({
      id: `edge-${edgeNumber++}`,
      source,
      target,
      label,
      type: "smoothstep",
      ...(loop ? { data: { loop: true } } : {}),
    });
  };

  function compileSequence(sequence, incoming) {
    let frontier = incoming;
    for (const entry of sequence) {
      const isFirstStart = !nodes.length && entry.kind === "action" && entry.type === "start";
      if (!frontier.length && !isFirstStart) {
        warn(entry.line, "This step has no incoming path because all preceding paths end.");
      }

      if (entry.kind === "if") {
        const id = addNode(`line-${entry.line}`, "decision", `${entry.condition || "Condition"}?`, entry.line, entry.condition, "DECISION");
        frontier.forEach((source) => addEdge(source.id, id, source.label));
        const yesPath = compileSequence(entry.children, [{ id, label: "Yes" }]);
        const noPath = entry.elseChildren.length
          ? compileSequence(entry.elseChildren, [{ id, label: "No" }])
          : [{ id, label: "No" }];
        if (!entry.children.length) warn(entry.line, "IF has no steps in its Yes branch.");
        frontier = [...yesPath, ...noPath];
        continue;
      }

      if (entry.kind === "while" || entry.kind === "for") {
        let loopInput = frontier;
        let condition = entry.condition;
        if (entry.kind === "for") {
          const initId = addNode(`line-${entry.line}-init`, "process", `${entry.variable} = ${entry.start}`, entry.line, `${entry.sourceText ?? `FOR ${entry.variable}`} (initialization)`, "PROCESS");
          loopInput.forEach((source) => addEdge(source.id, initId, source.label));
          const descending = /^-\s*\d/.test(entry.step);
          condition = `${entry.variable} ${descending ? ">=" : "<="} ${entry.end}`;
          loopInput = [{ id: initId, label: "" }];
        }

        const decisionId = addNode(
          `line-${entry.line}-condition`,
          "decision",
          `${condition || "Condition"}?`,
          entry.line,
          `line ${entry.line} condition`,
          "DECISION",
        );
        loopInput.forEach((source) => addEdge(source.id, decisionId, source.label));
        let bodyFrontier = compileSequence(entry.children, [{ id: decisionId, label: "Yes" }]);

        if (entry.kind === "for") {
          const incrementId = addNode(
            `line-${entry.line}-increment`,
            "process",
            `${entry.variable} = ${entry.variable} + ${entry.step}`,
            entry.line,
            `line ${entry.line} increment`,
            "PROCESS",
          );
          if (bodyFrontier.length) bodyFrontier.forEach((source) => addEdge(source.id, incrementId, source.label));
          else addEdge(decisionId, incrementId, "Yes");
          addEdge(incrementId, decisionId, "", true);
        } else if (bodyFrontier.length) {
          bodyFrontier.forEach((source) => addEdge(source.id, decisionId, "", true));
        } else {
          addEdge(decisionId, decisionId, "Yes", true);
        }
        if (!entry.children.length) warn(entry.line, `${entry.kind.toUpperCase()} has no steps in its body.`);
        frontier = [{ id: decisionId, label: "No" }];
        continue;
      }

      const id = addNode(`line-${entry.line}`, entry.type, entry.label, entry.line, entry.sourceText, entry.operation);
      frontier.forEach((source) => addEdge(source.id, id, source.label));
      frontier = entry.type === "end" ? [] : [{ id, label: "" }];
    }
    return frontier;
  }

  const startsWithStart = statements[0]?.kind === "action" && statements[0].type === "start";
  let frontier = [];
  if (!startsWithStart) frontier = [{ id: addNode("auto-start", "start", "Start", null, "Start", "START"), label: "" }];
  const terminals = compileSequence(statements, frontier);
  if (terminals.length) {
    const endId = addNode("auto-end", "end", "End", null, "End", "END");
    terminals.forEach((source) => addEdge(source.id, endId, source.label));
  }

  return { nodes, edges, warnings };
}
