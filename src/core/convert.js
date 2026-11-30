// convert.js — Mealy ↔ Moore conversions.
//
// Both functions are pure (no DOM). Each returns
//
//   { machine, steps, origin }
//
//   machine : the converted machine (same JSON data model as machine.js)
//   steps   : an ordered list of explanation objects that the UI replays. Every step has
//               kind      – short machine-readable tag ("split-state", "add-edges", ...)
//               reason    – a plain-English sentence for the step log
//               highlight – which parts of each graph to light up:
//                   { original: { states: [...], edges: [{ from, symbol, output? }] },
//                     result:   { states: [...], edges: [{ from, symbol, output? }] } }
//                 An edge is identified by (from, symbol) because machines are deterministic.
//                 `output` (when given) lets the UI colour edges by the output they carry.
//             plus kind-specific fields (state, copies, ...).
//   origin  : for each state of the new machine, which original state it came from
//             (used by the UI to link the two graphs).
//
// The UI never re-implements these algorithms: it only displays `steps`.

import { MEALY, MOORE, assertValid, reachableStates } from "./machine.js";

/** Helper to build a highlight object without repeating empty arrays everywhere. */
function hl({ origStates = [], origEdges = [], resStates = [], resEdges = [] } = {}) {
  return {
    original: { states: origStates, edges: origEdges },
    result: { states: resStates, edges: resEdges },
  };
}

/** Join a list as "a, b and c" for readable sentences. */
function listText(items) {
  if (items.length <= 1) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

// ---------------------------------------------------------------------------
// Moore → Mealy
// ---------------------------------------------------------------------------
//
// Idea: in a Moore machine the output is produced when we ARRIVE in a state. So in the
// Mealy machine we simply put that output on the edge that arrives there:
//
//     same states, same transitions,   λ'(q, a) = λ(δ(q, a))
//
// The only behaviour that is lost is the very first output λ(q0), which a Moore machine
// produces before reading any input. That is why Moore gives n+1 outputs and Mealy n.

export function mooreToMealy(moore) {
  assertValid(moore);
  if (moore.type !== MOORE) throw new Error("mooreToMealy expects a Moore machine.");

  const steps = [];
  const transitions = {};
  const outputs = {};
  const origin = {};

  steps.push({
    kind: "copy-states",
    reason:
      `Keep the same ${moore.states.length} state(s) (${listText(moore.states)}), the same ` +
      `start state ${moore.start} and the same transitions. Only the outputs move: from the ` +
      `states onto the edges.`,
    highlight: hl({ origStates: [...moore.states], resStates: [...moore.states] }),
  });

  for (const q of moore.states) {
    transitions[q] = {};
    outputs[q] = {};
    origin[q] = q;
    const edges = [];
    const parts = [];
    for (const a of moore.inputAlphabet) {
      const target = moore.transitions[q][a];
      const o = moore.outputs[target]; // λ'(q, a) = λ(δ(q, a))
      transitions[q][a] = target;
      outputs[q][a] = o;
      edges.push({ from: q, symbol: a, output: o });
      parts.push(`δ(${q}, ${a}) = ${target} whose output is ${o}, so the edge becomes ${a}/${o}`);
    }
    steps.push({
      kind: "add-edges",
      state: q,
      edges,
      reason: `From ${q}: ` + parts.join("; ") + ".",
      highlight: hl({
        origStates: [q],
        origEdges: edges.map(({ from, symbol }) => ({ from, symbol })),
        resStates: [q],
        resEdges: edges,
      }),
    });
  }

  steps.push({
    kind: "initial-output",
    reason:
      `The Moore machine prints λ(${moore.start}) = ${moore.outputs[moore.start]} before ` +
      `reading any input. A Mealy machine only outputs on transitions, so this first symbol ` +
      `is dropped: for an input of length n, Moore prints n+1 symbols and Mealy prints n.`,
    highlight: hl({ origStates: [moore.start], resStates: [moore.start] }),
  });

  const machine = {
    type: MEALY,
    states: [...moore.states],
    inputAlphabet: [...moore.inputAlphabet],
    outputAlphabet: [...moore.outputAlphabet],
    start: moore.start,
    transitions,
    outputs,
  };

  steps.push({
    kind: "done",
    reason: `Done: the Mealy machine has ${machine.states.length} state(s), the same number as the Moore machine.`,
    highlight: hl({ resStates: [...machine.states] }),
  });

  return { machine, steps, origin };
}

// ---------------------------------------------------------------------------
// Mealy → Moore
// ---------------------------------------------------------------------------
//
// Idea: a Moore state can only have ONE output, but a Mealy state q may be entered by
// edges carrying different outputs. So we make one copy of q for every distinct output
// o that enters it, named "q/o", whose Moore output is o.
//
//   1. Drop states that are unreachable from the start (they never affect the output).
//   2. For each remaining state q, collect the outputs on edges entering q.
//   3. Create a copy q/o for each such output o (λ'(q/o) = o).
//      If q is the start state and NO edge enters it, create one copy "q/ε" whose output
//      is a default symbol (the first output symbol). This output is only the "initial
//      output" printed before any input is read, so its value does not matter.
//   4. Transitions: δ'(q/o, a) = δ(q, a) / λ(q, a), i.e. go to the copy of the target
//      that matches the output the Mealy machine printed on that edge.
//   5. Start state: a copy of the original start. If the start has incoming outputs we
//      use the copy for the FIRST one (in state/alphabet order); any copy would do, since
//      they all behave identically and differ only in the ignored initial output.

/** Separator used in split state names: q + "/" + o. */
export const SPLIT_SEP = "/";
/** Marker for the copy of a start state that has no incoming edges. */
export const NO_INPUT_MARK = "ε";

export function mealyToMoore(mealy) {
  assertValid(mealy);
  if (mealy.type !== MEALY) throw new Error("mealyToMoore expects a Mealy machine.");

  const steps = [];

  // --- 1. Unreachable states -------------------------------------------------
  const reach = reachableStates(mealy);
  const kept = mealy.states.filter((q) => reach.has(q));
  const dropped = mealy.states.filter((q) => !reach.has(q));
  if (dropped.length) {
    steps.push({
      kind: "remove-unreachable",
      states: dropped,
      reason:
        `${listText(dropped)} ${dropped.length === 1 ? "is" : "are"} unreachable from the start ` +
        `state ${mealy.start} (no path of inputs leads there), so ${dropped.length === 1 ? "it does" : "they do"} ` +
        `not affect the output and ${dropped.length === 1 ? "is" : "are"} dropped.`,
      highlight: hl({ origStates: dropped }),
    });
  }

  // --- 2. Incoming outputs of every kept state ----------------------------------
  // incoming[q] = ordered list of distinct outputs on edges entering q
  // incomingEdges[q] = the edges themselves (for highlighting)
  const incoming = {};
  const incomingEdges = {};
  for (const q of kept) {
    incoming[q] = [];
    incomingEdges[q] = [];
  }
  for (const p of kept) {
    for (const a of mealy.inputAlphabet) {
      const t = mealy.transitions[p][a];
      const o = mealy.outputs[p][a];
      incomingEdges[t].push({ from: p, symbol: a, output: o });
      if (!incoming[t].includes(o)) incoming[t].push(o);
    }
  }

  // --- 3. Create the copies --------------------------------------------------
  const usedNames = new Set();
  const copyName = {}; // copyName[q][o] = name of the Moore state for (q, o)
  const states = [];
  const outputs = {};
  const origin = {};
  let startCopy = null;

  // Make a name unique even if the user already has states called e.g. "q1/a".
  const uniqueName = (base) => {
    let name = base;
    let i = 2;
    while (usedNames.has(name)) name = `${base}(${i++})`;
    usedNames.add(name);
    return name;
  };

  for (const q of kept) {
    copyName[q] = {};
    const outs = incoming[q];
    const edgeText = incomingEdges[q].map((e) => `${e.from} --${e.symbol}/${e.output}-->`);

    if (outs.length === 0) {
      // Only possible for the start state (every other kept state is reachable, so
      // something enters it).
      const def = mealy.outputAlphabet[0];
      const name = uniqueName(q + SPLIT_SEP + NO_INPUT_MARK);
      states.push(name);
      outputs[name] = def;
      origin[name] = q;
      startCopy = name;
      steps.push({
        kind: "start-no-incoming",
        state: q,
        copies: [name],
        initialOutput: def,
        reason:
          `No edge enters the start state ${q}, so there is no output to give it. We create one ` +
          `state ${name} with the default output ${def}. This is only the "initial output" a Moore ` +
          `machine prints before reading input, and it is ignored when comparing with the Mealy machine.`,
        highlight: hl({ origStates: [q], resStates: [name] }),
      });
      continue;
    }

    const names = outs.map((o) => {
      const name = uniqueName(q + SPLIT_SEP + o);
      copyName[q][o] = name;
      states.push(name);
      outputs[name] = o;
      origin[name] = q;
      return name;
    });

    if (outs.length === 1) {
      steps.push({
        kind: "keep-state",
        state: q,
        copies: names,
        reason:
          `Every edge entering ${q} (${listText(edgeText)}) outputs ${outs[0]}, so ${q} needs only ` +
          `one Moore state: ${names[0]} with output ${outs[0]}.`,
        highlight: hl({ origStates: [q], origEdges: incomingEdges[q], resStates: names }),
      });
    } else {
      steps.push({
        kind: "split-state",
        state: q,
        copies: names,
        reason:
          `${q} is entered with outputs ${listText(outs)} (${listText(edgeText)}), so it is split ` +
          `into ${listText(names)}: one copy per output.`,
        highlight: hl({ origStates: [q], origEdges: incomingEdges[q], resStates: names }),
      });
    }
  }

  // --- 5. Start state (decided before transitions so the step log reads naturally) ---
  if (startCopy === null) {
    const first = incoming[mealy.start][0];
    startCopy = copyName[mealy.start][first];
    const all = Object.values(copyName[mealy.start]);
    steps.push({
      kind: "choose-start",
      state: mealy.start,
      copies: [startCopy],
      reason:
        `The start state ${mealy.start} has ${all.length} cop${all.length === 1 ? "y" : "ies"}; we use ` +
        `${startCopy} as the Moore start state. Its output ${first} is printed before any input is read ` +
        `(the "initial output") and is ignored when comparing with the Mealy machine.`,
      highlight: hl({ origStates: [mealy.start], resStates: [startCopy] }),
    });
  }

  // --- 4. Transitions ---------------------------------------------------------
  const transitions = {};
  for (const q of kept) {
    const copies = states.filter((s) => origin[s] === q);
    const resEdges = [];
    const resStates = new Set(copies);
    const parts = [];
    for (const c of copies) transitions[c] = {};
    for (const a of mealy.inputAlphabet) {
      const t = mealy.transitions[q][a];
      const o = mealy.outputs[q][a];
      const target = copyName[t][o]; // δ'(q/x, a) = δ(q,a) / λ(q,a)
      for (const c of copies) {
        transitions[c][a] = target;
        resEdges.push({ from: c, symbol: a, output: o });
      }
      resStates.add(target);
      parts.push(`on ${a} the Mealy machine goes to ${t} printing ${o}, so ${copies.length > 1 ? "every copy goes" : "it goes"} to ${target}`);
    }
    steps.push({
      kind: "add-edges",
      state: q,
      copies,
      reason: `Edges out of ${listText(copies)} (copies of ${q}): ` + parts.join("; ") + ".",
      highlight: hl({
        origStates: [q],
        origEdges: mealy.inputAlphabet.map((a) => ({ from: q, symbol: a, output: mealy.outputs[q][a] })),
        resStates: [...resStates],
        resEdges,
      }),
    });
  }

  const machine = {
    type: MOORE,
    states,
    inputAlphabet: [...mealy.inputAlphabet],
    outputAlphabet: [...mealy.outputAlphabet],
    start: startCopy,
    transitions,
    outputs,
  };

  steps.push({
    kind: "done",
    reason:
      `Done: ${kept.length} Mealy state(s) became ${states.length} Moore state(s). ` +
      `For every input, the Moore output without its first symbol equals the Mealy output.`,
    highlight: hl({ resStates: [...states] }),
  });

  return { machine, steps, origin };
}

/** Convert in whichever direction applies to the given machine. */
export function convert(machine) {
  return machine.type === MEALY ? mealyToMoore(machine) : mooreToMealy(machine);
}
