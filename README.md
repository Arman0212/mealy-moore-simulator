# Mealy ↔ Moore Conversion Simulator

An interactive web simulator for **Automata Theory, Topic 14: Mealy ↔ Moore conversion**.
You can build or load a Mealy or Moore machine, convert it to the other kind, and watch the
conversion step by step. The app also shows that the output behaviour is preserved: it runs both
machines side by side on any input and checks every string up to a chosen length.

It is plain HTML, CSS and vanilla JavaScript (ES modules), with no framework and no build step.
The graph libraries are stored in `lib/`, so the app also works offline.

## Running it

ES modules do not load from `file://`, so serve the folder with any static server:

```bash
npx serve . -l 5173          # or: npm start
# or, without Node:
python3 -m http.server 5173
```

Then open <http://localhost:5173>.

### Running the tests

The automata logic has unit tests that use Node's built-in test runner (Node 18 or newer, no dependencies):

```bash
node --test tests/           # or: npm test
```

### Smoke-checking the site

`scripts/check-serve.mjs` starts a small static server, fetches `index.html` and every script,
stylesheet and ES module it imports (following imports recursively), and confirms that each one
returns 200 and that every named import really is exported. With `--browser` it also opens the page
in headless Chrome (if installed) and fails on any console output or if no graph was drawn.

```bash
npm run check                                        # own server + headless Chrome
node scripts/check-serve.mjs http://localhost:5173/  # check a running `npx serve . -l 5173`
```

## Deploying to GitHub Pages

The repository is already a static site, so you can deploy it as it is:

1. Push the repository to GitHub.
2. Go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, then select
   your branch (e.g. `main`) and the folder **/ (root)**.
3. After a minute the site is live at `https://<user>.github.io/<repo>/`.

All paths are relative, so the site works from a sub-path without any changes.

## Features

- **Machine editor:** choose Mealy or Moore and edit the machine as a transition table. You can
  add, rename and remove states and input/output symbols, and set the start state. Validation
  messages update live (e.g. missing transitions or unknown output symbols).
- **8 preloaded examples:** 1's complement (Mealy), "detect 101" (Mealy and Moore), mod-3 remainder
  of a binary number (Moore), even/odd parity (Moore), a state-splitting demo (Mealy), an
  unreachable-state demo (Mealy) and the Learn tab's worked example.
- **Side-by-side graphs:** Cytoscape.js with a left-to-right dagre layout. Mealy edges are labelled
  `a/o` and Moore states `q / o`. The start state has an arrow, and you can drag nodes.
- **Step-by-step conversion:** Prev / Next / Play / Reset (or ← → Space). Each step highlights the
  affected states and edges in both graphs, with incoming edges coloured by output when a state
  is split, and explains the step in plain English.
- **String tester:** runs both machines on an input and animates the current state and edge. It
  shows both output tapes aligned (Moore's initial output is shaded) with a ✅/❌ verdict.
- **Verify panel:** checks every string up to length N and shows either a pass or the shortest
  counterexample, which you can open in the string tester.
- **Minimize toggle:** removes unreachable states and merges equivalent states (partition
  refinement) in the converted machine. The minimisation steps can be replayed too.
- **Import/export:** save and load machines as JSON, and export either graph as PNG.
- **Learn tab:** the theory behind the conversion, including a worked example that is calculated live by the
  same code the simulator uses.
- Light and dark theme, with large fonts that are readable on a projector.

## The algorithms

A machine is `(Q, Σ, Δ, δ, λ, q₀)`. In a **Mealy** machine `λ : Q × Σ → Δ` (the output is on the
edges). In a **Moore** machine `λ : Q → Δ` (the output is in the states).

**Equivalence (n vs n + 1).** On an input of length *n*, a Moore machine prints *n + 1* symbols
because the start state prints before any input is read, while a Mealy machine prints *n*. A Mealy
machine and a Moore machine are equivalent if, for every input, the Moore output **without its
first symbol** equals the Mealy output. `checkEquivalence(mealy, moore, maxLen)` tests every string
up to `maxLen` (default 6) and returns the first counterexample. The tests also run an exact
product-machine check (`decideEquivalence`).

**Moore → Mealy.** Keep the same states, start state and transitions, and set
`λ'(q, a) = λ(δ(q, a))`. The output of the state you enter moves onto the edge you take.

**Mealy → Moore (state splitting).**
1. Drop unreachable states (each one is logged).
2. For every state *q*, collect the distinct outputs on the edges **entering** *q*.
3. Create one Moore state `q/o` for each such output *o*, with output *o*.
4. If the start state has no incoming edges, create `q₀/ε`. Its output is the first output
   symbol, labelled as the "initial output".
5. Transitions: `δ'((q, o), a) = (δ(q, a), λ(q, a))`.
6. Start state: the `q₀/ε` copy if there is one, otherwise the copy for q₀'s first incoming
   output. Any copy would work, because the initial output is never compared.

Each conversion returns `{ machine, steps, origin }`. Every step contains a plain-English `reason`
and the states and edges to highlight. The UI only replays these steps and never runs the
algorithm itself.

**Minimisation.** Remove unreachable states, then refine partitions: group states by output and
keep splitting groups whose members go to different groups on some input. Each final group
becomes one state `{q1,q2}`.

## Project structure

```
index.html, styles.css     page layout and theme
lib/                       vendored cytoscape, dagre, cytoscape-dagre
src/main.js                entry point: wires the panels together
src/core/                  pure logic (no DOM), unit-tested
  machine.js               data model, validation, simulation, JSON import/export
  convert.js               mooreToMealy, mealyToMoore (with steps)
  equivalence.js           checkEquivalence, compareMachines, roundTrip, runSideBySide
  minimize.js              unreachable removal + partition refinement (with steps)
  edit.js                  pure editing operations used by the editor
  examples.js              preloaded machines
src/ui/                    DOM code: editor, graph, stepper, tester, verify, learn, io, theme
tests/                     node --test unit tests
scripts/check-serve.mjs    smoke check: every file returns 200, imports resolve, no console errors
```

## Suggested team split (5 members)

| Member | Area | Files | Viva focus |
|---|---|---|---|
| 1 | Machine model & validation, examples | `machine.js`, `examples.js`, `edit.js` | Formal definitions, completeness, simulation, n vs n+1 |
| 2 | Conversion algorithms | `convert.js`, `convert.test.js` | Moore→Mealy formula, state splitting, edge cases |
| 3 | Equivalence & minimisation | `equivalence.js`, `minimize.js` and their tests | Equivalence definition, partition refinement |
| 4 | Graphs & step-by-step mode | `graph.js`, `stepper.js`, `main.js` | How steps are replayed and highlighted |
| 5 | Editor, tester, verify, Learn tab, docs | `editor.js`, `tester.js`, `verify.js`, `learn.js`, `io.js`, README | Live demo, worked example |

## Licence

MIT. Cytoscape.js, dagre and cytoscape-dagre are MIT-licensed by their respective authors.
