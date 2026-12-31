# Algorithm to Flowchart

A browser-only pseudocode-to-flowchart editor built with React, Vite, React Flow, and dagre. It parses structured algorithm statements into standard flowchart symbols, lays them out automatically, and lets you edit the chart. No account, backend, or API key is needed. Projects and theme preference are saved in the current browser's local storage.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`). Run tests and create a static production build with:

```sh
npm test
npm run build
```

The production files are written to `dist`.

## Pseudocode syntax

The parser accepts structured pseudocode, not arbitrary source code in Python, Java, or another programming language. Put one statement per line. Indent the bodies of `IF`, `WHILE`, and `FOR` blocks by two or four spaces (tabs also count as two spaces).

```text
START
INPUT n
sum = 0
FOR i = 1 TO n
  sum = sum + i
END FOR
OUTPUT sum
END
```

Supported statements and their flowchart symbols:

| Pseudocode | Symbol |
| --- | --- |
| `START`, `BEGIN` | Start terminator |
| Assignment or `PROCESS: ...` | Process |
| `IF condition` | Decision, with Yes and No paths |
| `WHILE condition` | Decision with a loop-back edge |
| `FOR i = 1 TO n [STEP k]` | Initialization process, decision, body, increment process, and loop-back |
| `INPUT`, `READ`, `GET`, `OUTPUT`, `PRINT`, `DISPLAY`, `WRITE` | Input/output parallelogram |
| `CALL procedure` | Predefined-process / subprocess symbol |
| `END`, `STOP`, `HALT`, `RETURN` | End terminator |

`FOR` bounds are inclusive. A negative numeric step produces a descending loop condition. `IF` accepts an optional trailing `THEN`; add `ELSE` for a second branch. Use `END IF`, `END WHILE`, or `END FOR` to close blocks explicitly. A clear indentation decrease also closes a block. Without `ELSE`, the No path proceeds directly to the next statement.

Lines beginning with `#` or `//` are comments. An optional `ALGORITHM name` heading is ignored. Bullets such as `-`, `*`, `•`, `1.`, and `1)` are stripped, but the parser does not infer story-outline branches, anchors, or arbitrary jump commands. Unsupported control statements (including `SWITCH`, `CASE`, `BREAK`, `CONTINUE`, and `GOTO`) are displayed as process nodes with a warning; their control-flow behavior is not inferred. Other unrecognized nonempty statements are represented as process steps rather than discarded.

An explicit start at the beginning and explicit end symbols are kept. If no leading start exists, a Start node is inserted. If a path remains open at the end, an End node is added. Empty algorithms, malformed block structure, missing bodies, and unsupported control flow produce non-blocking warnings. The parser tries to preserve a useful partial chart for malformed input.

## How the parser works

1. Split into source lines, remove blank lines, comments, bullets, and an optional algorithm heading while retaining original line numbers and indentation.
2. Read statements in order and classify each as a simple action, input/output, call, IF, WHILE, or numeric FOR. A stack-like recursive pass uses indentation and optional closing keywords to find each block body and ELSE branch.
3. Compile the parsed structure to typed nodes and directed edges. IF branches rejoin the next statement; loop bodies connect back to their decision, with the No path continuing after the loop. FOR loops expand into initialization, condition, body, and increment symbols.
4. Add implicit start/end terminators where needed, emit warnings for malformed or unsupported constructs, then use dagre to compute node positions.

This intentionally favors a readable flowchart over guessing at the semantics of general-purpose programming languages.

## Editing and export

- Change layout direction, re-run dagre with **Re-layout**, and use **Fit view** to frame the chart.
- Choose a symbol in **Add node**; drag nodes or connect their handles. Double-click a node or edge label to edit it. Select a node to change its symbol type.
- **Undo** / **Redo** and Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z restore manual chart edits. Regenerating after manual edits asks before replacing them.
- Import/export projects as JSON or export the full chart as a PNG. The exported image uses the current theme's solid canvas background.
- Use **New** to clear the current chart after the inline confirmation. The mobile layout has separate Outline and Flowchart tabs.

The editor content, chart, and theme are saved only in local storage on this device and browser. JSON import expects an `outline` string and `nodes` and `edges` arrays.

## Static deployment

The app has no server-side routes. Deploy the Vite static site to Vercel or Netlify:

1. Push the project to a GitHub repository and import that repository in Vercel or Netlify.
2. Set the build command to `npm run build` and the output/publish directory to `dist`.
3. Deploy. No environment variables or API keys are required.

For Vercel, the same settings can be configured under the project build settings. For Netlify, set them in **Site configuration → Build & deploy**.
