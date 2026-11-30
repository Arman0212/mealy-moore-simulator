# PROGRESS — Mealy ↔ Moore Conversion Simulator

## Checklist

### Core
- [x] package.json, folder layout, git init, vendored libs in lib/
- [x] machine.js: model, validation, simulate (returns path of states + output tape)
- [x] convert.js: mooreToMealy with steps
- [x] convert.js: mealyToMoore with steps (state splitting, start-state edge case, unreachable states)
- [x] checkEquivalence + round-trip helper (Mealy→Moore→Mealy and Moore→Mealy→Moore)
- [x] minimize.js: remove unreachable states + merge equivalent states (partition refinement), with steps
- [x] examples.js: at least 5 machines: 1's complement (Mealy), "detect 101" sequence detector (Mealy and Moore), mod-3 remainder of binary number (Moore), even/odd parity (Moore), a Mealy machine where one state is entered with 2+ different outputs (so splitting is visible)
- [x] tests: every example converts both ways, passes checkEquivalence and round-trip; edge cases (start state with no incoming edge, unreachable states, single-state machine, invalid/incomplete machine rejected)

### UI
- [x] Layout: header, left panel (machine editor), centre (graph(s)), right panel (step log / tester). Clean, modern, readable on a projector; light and dark theme
- [x] Machine editor: choose Mealy/Moore, edit as a transition table (add/remove states, symbols), and load any example from a dropdown; live validation messages
- [x] Graph view: Cytoscape with dagre layout; Mealy edges labelled `a/o`; Moore states labelled `q / o`; start-state arrow; draggable nodes
- [x] Side-by-side view: original machine on the left, converted machine on the right
- [x] Step-by-step mode: Prev / Next / Play / Reset buttons; each step highlights the affected states/edges in both graphs (e.g. incoming edges coloured by output when a state is split) and shows the plain-English `reason` in the log
- [x] String tester: input box, runs both machines with animated highlighting of current state and edge; shows both output tapes aligned, with Moore's initial output shaded and a ✅/❌ equivalence verdict
- [x] Equivalence panel: "Verify all strings up to length N" button showing pass or the counterexample
- [x] Minimize toggle for the converted machine
- [x] Export/import machine as JSON; export each graph as PNG
- [x] Theory panel ("Learn" tab): short explanation of Mealy vs Moore, both algorithms, the n vs n+1 output note, with a small worked example

### Finish
- [x] README.md: what it is, how to run (`npx serve .`), how to deploy to GitHub Pages, feature list, algorithm explanation, suggested 5-member team split
- [x] No console errors: serve the app (`npx serve . -l 5173`) and load it with a headless check if possible (e.g. a small Node script fetching index.html and every module path to confirm 200s); fix broken imports
- [x] Final review: re-read every file, fix bugs, inconsistent naming and dead code; make sure all examples work in the UI paths; all tests pass

## Notes for the next iteration

### 2026-12-01 — iteration 1
- Set up git, package.json (`"type": "module"`, `npm test` = `node --test tests/`), .gitignore.
- Vendored in `lib/`: `cytoscape.min.js` (3.35.0), `cytoscape-dagre.js` (4.1.0), `dagre.min.js` (0.8.5).
  NOTE: cytoscape-dagre 4.x **bundles its own copy of dagre** and auto-registers on
  `window.cytoscape` when loaded via a classic `<script>` tag after cytoscape. `dagre.min.js` is
  vendored as required but is not strictly needed; load order in index.html:
  cytoscape.min.js → (dagre.min.js) → cytoscape-dagre.js, as classic scripts (not modules).
- **Node 24 quirk:** `node --test tests/` treats the directory as a module path, so
  `tests/index.js` exists to import every `*.test.js`. Keep new test files named `*.test.js`.
- machine.js API: `MEALY`, `MOORE`, `cloneMachine`, `validateMachine` → `{valid, errors}`,
  `assertValid`, `tokenize`, `simulate(m, input)` → `{ok, error?, input, path, steps[{from,symbol,to,output}], outputs}`
  (Moore outputs n+1, Mealy n), `reachableStates`, `allWords(alphabet, maxLen)`, `formatWord`,
  `createBlankMachine(type)`.

### 2026-12-01 — iteration 2
- Added `src/core/convert.js`: `mooreToMealy`, `mealyToMoore`, `convert` (dispatch by type),
  constants `SPLIT_SEP` ("/") and `NO_INPUT_MARK` ("ε"). Each returns `{ machine, steps, origin }`.
  - `origin[newState] = originalState` (lets the UI link the two graphs).
  - Every step: `{ kind, reason, highlight: { original:{states,edges}, result:{states,edges} }, ...}`;
    edges are `{from, symbol, output?}` (deterministic, so (from,symbol) identifies an edge;
    `output` is for colouring by output). Step kinds — Moore→Mealy: copy-states, add-edges,
    initial-output, done. Mealy→Moore: remove-unreachable, keep-state, split-state,
    start-no-incoming, choose-start, add-edges, done.
  - Mealy→Moore first drops unreachable states, THEN collects incoming outputs only from kept
    states (so edges from dead states don't create spurious copies). Start with no incoming edge →
    copy `q/ε` with output = outputAlphabet[0]. Otherwise start = copy for the first incoming
    output. Names made unique with a `(2)` suffix if they'd collide.
- `tests/convert.test.js` (7 tests) uses a local `assertSameBehaviour` helper; switch it to
  `checkEquivalence` once that exists (next item: checkEquivalence + round-trip, likely in convert.js
  or a new `src/core/equivalence.js`).

### 2026-12-01 — iteration 3
- Added `src/core/equivalence.js` (new module; convert.js stays focused on conversion):
  - `checkEquivalence(mealy, moore, maxLen=6)` → `{equivalent, checked, maxLen, counterexample:
    null|{input, inputText, mealyOutput, mooreOutput, position}, error?}`. Args may be in either
    order; throws unless exactly one Mealy + one Moore. Different input alphabets → `error`.
  - `compareMachines(a, b, maxLen)` — any type combo (Moore compared without first symbol);
    counterexample uses `outputA/outputB`. `observableOutput(m, word)`.
  - `decideEquivalence(a, b)` — exact check via product-machine BFS (used in tests as a safety net).
  - `roundTrip(machine, maxLen)` → `{original, converted, back, forward, backward, roundTrip, ok,
    initialOutputPreserved? (Moore only)}`.
- Added `src/core/minimize.js`: `minimize(m)` → `{machine, steps, origin}`, works for both types.
  Step kinds: remove-unreachable (always emitted, `states` may be []), initial-partition, refine
  (with `round`), stable, merge (`states`, `into`), done. Partition steps carry `partition`
  (array of blocks) for UI colouring. Merged state names are `{q1,q2}`; singletons keep their
  name. `origin[new] = [old states]` (an ARRAY here, unlike convert.js where it is a string).
  Moore minimisation is strict (initial output counts).
- tests/convert.test.js now uses checkEquivalence + decideEquivalence. 26 tests pass.
- Next: examples.js (5+ machines), then the big example-driven test file.

### 2026-12-01 — iteration 4
- Added `src/core/examples.js`: `EXAMPLES` = [{id, name, description, machine}] and
  `getExample(id)` (returns a deep copy, or null). Ids: `ones-complement`, `detect-101-mealy`,
  `detect-101-moore`, `mod3-moore`, `parity-moore`, `split-demo-mealy` (A and B each entered with
  y and n → split; start S has no incoming edge → `S/ε`), `unreachable-mealy` (state D unreachable).
- Added `tests/examples.test.js`: every example is valid, converts both ways, passes
  checkEquivalence + decideEquivalence + roundTrip, minimises to an equivalent machine; semantic
  checks (101 detector, mod 3 for 0..63, parity, complement); edge cases (start with no incoming,
  unreachable, single-state, incomplete/bad-output/bad-start rejected). 44 tests pass.
- Core is complete. Next: UI layout (index.html, styles.css, src/main.js). Load libs as classic
  scripts before the module entry point (see iteration 1 note).

### 2026-12-01 — iteration 5
- Added `src/core/edit.js` (pure, tested in `tests/edit.test.js`): addState/removeState/renameState,
  setStart, add/removeInputSymbol, add/removeOutputSymbol, setTransition, setOutput,
  changeType (reshapes outputs only — NOT a conversion), freshName. All return new machines;
  results may be temporarily invalid on purpose (editor shows errors live). 51 tests pass.
- UI shell: `index.html` (header with Simulator/Learn tabs + theme toggle; grid = left editor |
  centre two graph panes `#graph-original` / `#graph-converted` with `#original-actions` /
  `#converted-actions` button slots | right panel with side tabs Steps/Test string/Verify →
  `#side-steps`, `#side-tester`, `#side-verify`; `#view-learn` for the Learn tab).
  `styles.css` uses CSS variables; dark theme = `[data-theme="dark"]` (saved in localStorage
  key `mm-theme`, applied by an inline script before paint).
- `src/ui/dom.js` (`el()` builder, `clear()`), `src/ui/theme.js` (`initTheme`, `onThemeChange`
  — graphs should subscribe to restyle), `src/ui/editor.js` (`createEditor(container,{onChange})`
  → `{setMachine(m, exampleId?), getMachine()}`; onChange(machineCopy, {valid, errors, exampleId})).
  NOTE: `getExample(id)` returns the MACHINE itself (not {machine}).
- `src/main.js` holds the `app` object {original, valid, errors, result}; on each edit it runs
  `convert()` and `renderAll()`. Graph panes currently show a text placeholder
  (`showGraphPlaceholder`) and the Steps tab shows a plain <ol> of reasons — replace these with
  the Cytoscape view (next item) and the stepper. Tester/Verify/Learn are "coming soon" placeholders.
- Browser check: headless Chrome is at "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  `--headless=new --enable-logging=stderr --virtual-time-budget=4000 --screenshot=... URL` and grep
  stderr for "CONSOLE" to catch JS errors. Serve with `python3 -m http.server 5173` (or npx serve).
  Editor interactions were verified with a throwaway probe page (deleted). No console errors.

### 2026-12-01 — iteration 6
- Verified the (previously committed but unticked) graph view + side-by-side panes in headless
  Chrome: both graphs render, no console errors → ticked.
- Added `src/ui/stepper.js`: `createStepper(container, {onStep})` → `{setSteps(steps, colourFor,
  introText), reset, next, prev, togglePlay, stop, index}`. Index -1 = overview (onStep(null)).
  Reset/Prev/Play(1.8 s per step)/Next buttons, clickable step log (current highlighted, future
  faded), colour key when a step's edges carry 2+ outputs, keyboard ←/→/Space/Home (only when
  the Steps tab is visible and focus is not in a form field).
- main.js `showStep` applies `step.highlight.original/result` to the two graphs with
  `colourStatesByOutput: true`.
- graph.js FIX: output colours used Cytoscape style bypass, which the class transition
  overrode (edges stayed accent-blue). Now uses class `hl-out` + `data(hlColour)`; colour
  properties are no longer in `transition-property` (they rendered washed out mid-transition).
- For the Minimize toggle (later item): the converted graph will show different state names
  than the conversion steps refer to. minimize().steps already carry `highlight` in the same
  shape (original = unminimised machine, result = minimised), so the stepper can replay them
  directly: e.g. offer "conversion steps" vs "minimisation steps" in the Steps tab.

### 2026-12-01 — iteration 7
- String tester done. Pure helper `runSideBySide(a, b, input)` added to `src/core/equivalence.js`
  (tested in equivalence.test.js) → `{ok, error?, input, runA, runB, observableA/B, initialA/B,
  equal, mismatchAt}`. 52 tests pass.
- `src/ui/tester.js`: `createTester(container, {onPosition})` → `{setMachines(orig, conv), stop,
  refresh, setInput}`. Aligned tape table (column 0 = "start"; Moore initial output shaded with a
  striped background; mismatch column red), Run / Animate (900 ms per symbol) / ◀ ▶, Enter = animate.
  Verdict ✅/❌ shown once the whole tape is visible. Rows are labelled "Mealy state/out",
  "Moore state/out" (one machine of each type, so that is unambiguous).
- main.js: tester gets `app.result.machine` as the converted machine — when the Minimize toggle
  is added, pass the minimised machine instead. Switching side tabs (`onSideTabChange`) stops
  both stepper and tester, clears graph highlights, and re-applies the owning tab's highlight.
  Startup pre-fills the tester with "0110".
- Verified in headless Chrome with a throwaway probe page (clicks Test string → Animate): graph
  states/edges turn green, tape reveals column by column, no console errors.
- Equivalence panel done: `src/ui/verify.js` → `createVerify(container, {onTryCounterexample})`
  → `{setMachines, verify}`. Uses `compareMachines(original, converted, N)` (N clamped 0..12,
  refuses > 300 000 words). Shows pass (word count) or the shortest counterexample with both
  tapes (Moore initial output in brackets) and an "Open in string tester" button
  (main.js switches tab + `tester.setInput`). Verified both outcomes with a throwaway probe page
  (a deliberately broken Moore machine). With a real conversion it always passes, as it should.
- Next: Minimize toggle — remember to feed the minimised machine to graphs.converted, tester AND verify.

### 2026-12-01 — iteration 8
- Minimize toggle done. `minimize.js` gained `stateMapFromOrigin(origin)` (old → merged name)
  and `mapHighlight({states, edges}, map)` (tested in minimize.test.js). main.js now keeps
  `app.min = minimize(app.result.machine)` (always computed when valid), `app.minimize` (toggle)
  and `app.stepMode` ("convert" | "minimize"); `shownMachine()` = the converted machine on screen,
  fed to graphs.converted, tester AND verify. Toggle = checkbox `#minimize-toggle` in the
  Converted pane header; badge shows "· minimised 4→3" / "· already minimal". While minimised the
  Steps tab shows a "Conversion steps | Minimisation steps" switch; conversion highlights on the
  right graph are mapped through origin; minimisation steps are drawn on the minimised graph only
  (the unminimised machine isn't drawn). Only `detect-101-moore` actually shrinks (4→3), handy for the demo.
- Export/import done. Pure `machineToJSON(m)` / `parseMachineJSON(text)` → `{ok, machine|error}`
  in machine.js (shape check + numbers→strings; incomplete machines are accepted so the editor can
  show what's missing). `src/ui/io.js`: downloadText, downloadDataUrl, pickTextFile, slug, toast.
  Pane buttons: ⬇ PNG / ⬇ JSON on both panes, ⬆ Import on the original. File names like
  `split-demo-mealy-converted-moore-min.json`. Verified in headless Chrome with a probe page
  (stubbed anchor clicks + a DataTransfer file). 55 tests pass.
- GOTCHA: native `Element.append(null)` inserts the text "null" — only `el()` skips nulls.
- Next: Learn tab (theory panel), currently a placeholder appended in main.js.

### 2026-12-01 — iteration 9
- Learn tab done: `src/ui/learn.js` → `createLearn(container, {onOpenExample(id)})`. Sections:
  definitions (Mealy vs Moore cards), equivalence / n vs n+1 note, Moore→Mealy, Mealy→Moore
  (incl. unreachable + start-with-no-incoming cases), worked example, minimisation note.
  The worked example is COMPUTED with mealyToMoore/mooreToMealy/simulate (step reasons, tables,
  aligned tapes for "011" with the Moore initial output shaded) so it can't drift from the code.
  "Open this example in the simulator" loads it into the editor and switches tab (main.js).
- New example `worked-example-mealy` (2 Mealy states → q0/a, q0/b, q1/b) in examples.js, with a
  dedicated test in examples.test.js. 57 tests pass. Checked in headless Chrome: no console errors.
- README.md written (run, tests, GitHub Pages, features, algorithms, structure, 5-member split).
- Next: "No console errors" item — write a small Node script (e.g. tests/../scripts/check-serve.mjs)
  that serves/fetches index.html + every module/import path and confirms 200s; then final review.

### 2026-12-01 — iteration 10
- "No console errors" done. `scripts/check-serve.mjs` (`npm run check`): starts its own
  zero-dependency static server (or takes a URL, e.g. a running `npx serve . -l 5173`), fetches
  index.html + every local script/link + every ES module reachable via static imports, expects 200,
  and checks every named import is really exported by the target. `--browser` also runs headless
  Chrome (`--enable-logging=stderr --dump-dom`) and fails on ANY console line (Chrome tags all
  console messages as INFO, so levels can't be told apart; the app logs nothing) or if no
  `<canvas>` was rendered. Verified that it catches a deliberately missing export and a
  deliberate console.error (in a scratch copy). Result on the real app: 21 files, 16 modules, all OK.
- GOTCHA: browser check must use async `spawn` — `spawnSync` blocks the in-process server.
- GOTCHA: the import regex is anchored at line starts; learn.js has prose containing "from".
- Added an inline SVG data-URI favicon to index.html (the only 404 under `npx serve`).
- Next: Final review item (re-read every file, dead code, naming, all examples in UI paths).

### 2026-12-01 — iteration 11 (final review)
- Re-read every core and UI module, index.html and README. Fixes:
  - examples.js: the 1's-complement description wrongly promised an initial-output copy; q0 has
    self-loops, so Mealy→Moore gives exactly q0/1 and q0/0 (start q0/1). Description corrected.
  - stepper.js: Space was ignored only in form fields; with a focused button (e.g. after clicking
    Play) the native button activation AND the shortcut could both fire. Space on a button is now
    left to the browser.
  - main.js: removed the unused `clear` import. convert.js: clarified the step-5-before-step-4 comment.
- Checked all 8 examples through the real UI in headless Chrome with a throwaway probe page (deleted):
  example dropdown → steps replayed to the end (conversion, and conversion + minimisation steps
  with Minimize on) → tester (✅) → Verify N=6 (✅), plus the Learn "open example" link, theme toggle
  and Mealy/Moore type switch. No errors. (unreachable-mealy uses Σ = {a, b}, so test it with e.g. "abba".)
- 57 tests pass; `npm run check` reports 21 files at 200, every import resolves, 0 console lines.
- All checklist items done → DONE written.
