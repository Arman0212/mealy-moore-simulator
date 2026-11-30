# Mealy ↔ Moore Conversion Simulator — Autonomous Build Prompt

You are building a complete university project: an interactive web-based simulator for
**Automata Theory Topic 14: Mealy ↔ Moore Conversion**. Required functionality from the
brief: "Convert between machines while preserving and displaying output behaviour."

You are running inside a loop. Each run, you start fresh with no memory of earlier runs.
Your only memory is the files in this folder, above all `PROGRESS.md`.

## Every iteration, do exactly this

1. Read `PROGRESS.md` (create it from the checklist below if it doesn't exist) and skim
   the current code so you know the real state of the project. Don't trust the checklist
   blindly; check it against the code.
2. Pick the **first unchecked item** (or the first broken thing you notice) and complete it
   fully. Work on one or two items per iteration, not everything at once.
3. Run the tests: `node --test tests/`. Fix every failure before moving on.
4. Update `PROGRESS.md`: tick the finished items, and add a short dated note on what you did
   and anything the next iteration must know.
5. Commit: `git add -A && git commit -m "<what you did>"` (run `git init` first if needed).
6. If **every** item is ticked, all tests pass and the final review item is done, create a
   file named `DONE` containing the single word `COMPLETE`. Never create `DONE` early.

## Tech constraints (do not deviate)

- Plain **HTML + CSS + vanilla JavaScript (ES modules)**. No React, no bundler, no build step.
  The app must work by serving the folder with `npx serve .` or any static server, and it must
  deploy to GitHub Pages unchanged.
- Graph rendering: **Cytoscape.js**, vendored locally at `lib/cytoscape.min.js` (get it with
  `npm pack cytoscape` or `npm install cytoscape` and copy `dist/cytoscape.min.js`) so the
  demo works offline. Also `cytoscape-dagre` and `dagre` (vendored) for a clean left-to-right layout.
- All automata logic lives in pure modules under `src/core/` with **no DOM access**, so it
  can be unit-tested with Node's built-in test runner (`node --test`). Add a minimal
  `package.json` with `"type": "module"` and a `"test"` script.
- UI code lives in `src/ui/`. Entry point is `index.html` + `src/main.js`.

## Folder layout

```
index.html
styles.css
package.json
lib/                 vendored cytoscape, dagre, cytoscape-dagre
src/core/machine.js  data model, validation, simulation
src/core/convert.js  mealyToMoore, mooreToMealy (return result + steps[])
src/core/minimize.js remove unreachable states, merge equivalent states
src/core/examples.js preloaded machines
src/ui/...           editor, graph view, stepper, tester
tests/*.test.js
README.md
PROGRESS.md
```

## Data model

```js
// Mealy
{ type: "mealy", states: ["q0","q1"], inputAlphabet: ["0","1"], outputAlphabet: ["a","b"],
  start: "q0",
  transitions: { q0: { "0": "q1", "1": "q0" }, ... },  // δ(q, a)
  outputs:     { q0: { "0": "a",  "1": "b"  }, ... } } // λ(q, a)
// Moore: same except outputs is per state: outputs: { q0: "a", q1: "b" }
```

Machines must be **complete** (every state has a transition on every input symbol).
Validation returns clear, human-readable errors.

## Algorithms (must be exactly right)

**Moore → Mealy:** same states, same transitions, λ'(q, a) = λ(δ(q, a)).

**Mealy → Moore:** for every state q, collect the distinct outputs on transitions *entering* q.
Create one Moore state `q/o` for each such output o (output o). If q is the start state and
nothing enters it, create `q/ε`-style copy using a default output (first output symbol, clearly
labelled as "initial output"). If q has no incoming transitions and isn't the start state, it's
unreachable: drop it and log that. Transition: δ'((q,o), a) = (δ(q,a), λ(q,a)). Start state:
the copy of the original start (prefer one with an incoming output if it exists, documented).

**Equivalence:** for an input w of length n, Moore outputs n+1 symbols, Mealy outputs n.
They are equivalent if the Moore output **without its first symbol** equals the Mealy output.
Implement `checkEquivalence(mealy, moore, maxLen)` that tests all strings up to `maxLen`
(default 6) and returns the first counterexample, if any.

Each conversion returns `{ machine, steps }`, where every step is an object like
`{ kind: "split-state", state, copies, reason: "q1 is entered with outputs a and b, so it is split into q1/a and q1/b" }`.
The UI replays these steps; it never recomputes the algorithm itself.

## Checklist (copy into PROGRESS.md on the first run)

### Core
- [ ] package.json, folder layout, git init, vendored libs in lib/
- [ ] machine.js: model, validation, simulate (returns path of states + output tape)
- [ ] convert.js: mooreToMealy with steps
- [ ] convert.js: mealyToMoore with steps (state splitting, start-state edge case, unreachable states)
- [ ] checkEquivalence + round-trip helper (Mealy→Moore→Mealy and Moore→Mealy→Moore)
- [ ] minimize.js: remove unreachable states + merge equivalent states (partition refinement), with steps
- [ ] examples.js: at least 5 machines: 1's complement (Mealy), "detect 101" sequence detector (Mealy and Moore), mod-3 remainder of binary number (Moore), even/odd parity (Moore), a Mealy machine where one state is entered with 2+ different outputs (so splitting is visible)
- [ ] tests: every example converts both ways, passes checkEquivalence and round-trip; edge cases (start state with no incoming edge, unreachable states, single-state machine, invalid/incomplete machine rejected)

### UI
- [ ] Layout: header, left panel (machine editor), centre (graph(s)), right panel (step log / tester). Clean, modern, readable on a projector; light and dark theme
- [ ] Machine editor: choose Mealy/Moore, edit as a transition table (add/remove states, symbols), and load any example from a dropdown; live validation messages
- [ ] Graph view: Cytoscape with dagre layout; Mealy edges labelled `a/o`; Moore states labelled `q / o`; start-state arrow; draggable nodes
- [ ] Side-by-side view: original machine on the left, converted machine on the right
- [ ] Step-by-step mode: Prev / Next / Play / Reset buttons; each step highlights the affected states/edges in both graphs (e.g. incoming edges coloured by output when a state is split) and shows the plain-English `reason` in the log
- [ ] String tester: input box, runs both machines with animated highlighting of current state and edge; shows both output tapes aligned, with Moore's initial output shaded and a ✅/❌ equivalence verdict
- [ ] Equivalence panel: "Verify all strings up to length N" button showing pass or the counterexample
- [ ] Minimize toggle for the converted machine
- [ ] Export/import machine as JSON; export each graph as PNG
- [ ] Theory panel ("Learn" tab): short explanation of Mealy vs Moore, both algorithms, the n vs n+1 output note, with a small worked example

### Finish
- [ ] README.md: what it is, how to run (`npx serve .`), how to deploy to GitHub Pages, feature list, algorithm explanation, suggested 5-member team split
- [ ] No console errors: serve the app (`npx serve . -l 5173`) and load it with a headless check if possible (e.g. a small Node script fetching index.html and every module path to confirm 200s); fix broken imports
- [ ] Final review: re-read every file, fix bugs, inconsistent naming and dead code; make sure all examples work in the UI paths; all tests pass

## Rules

- Never delete or rewrite working, tested code without a reason recorded in PROGRESS.md.
- Never mark an item done unless it is implemented AND tested (logic) or wired into the UI (UI items).
- If something is blocked (e.g. a package won't download), note it in PROGRESS.md, choose a
  sensible fallback, and keep going. Don't stop the whole project for one item.
- Keep code commented enough that a second-year student can explain it in a viva.
