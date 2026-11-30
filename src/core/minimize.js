// minimize.js — minimise a Mealy or Moore machine, explaining every step.
//
// Pure module (no DOM). Two stages:
//
//   1. Remove states that cannot be reached from the start state.
//   2. Merge equivalent states using PARTITION REFINEMENT (Moore's algorithm):
//        - Start with groups ("blocks") of states that print the same output:
//            Moore: same λ(q);   Mealy: same output row (λ(q,a) for every input a).
//        - Repeatedly split a block if two of its states move, on some input, into
//          DIFFERENT blocks. (Then some longer input tells them apart.)
//        - When no block splits any more, every block is a set of equivalent states and
//          becomes one state of the minimal machine.
//
// Returns { machine, steps, origin }
//   steps  : same format as convert.js ({ kind, reason, highlight, ... }); the highlight's
//            "original" side refers to the input machine, "result" to the minimised one.
//            Partition steps also carry `partition: [[states...], ...]` so the UI can colour groups.
//   origin : origin[newState] = [original states merged into it]

import { MEALY, MOORE, assertValid, reachableStates } from "./machine.js";

function hl({ origStates = [], origEdges = [], resStates = [], resEdges = [] } = {}) {
  return {
    original: { states: origStates, edges: origEdges },
    result: { states: resStates, edges: resEdges },
  };
}

/** "{q1, q2}" style text for a block of states. */
const blockText = (block) => `{${block.join(", ")}}`;

/** Name for a merged state: the state itself if alone, otherwise "{q1,q2}". */
function mergedName(block) {
  return block.length === 1 ? block[0] : `{${block.join(",")}}`;
}

/** A state's own output, as a string key: Moore λ(q), Mealy the row λ(q,a) for all a. */
function outputKey(m, q) {
  if (m.type === MOORE) return m.outputs[q];
  return m.inputAlphabet.map((a) => `${a}/${m.outputs[q][a]}`).join(" ");
}

/** Group `items` into blocks by `keyFn`, keeping first-appearance order. */
function groupBy(items, keyFn) {
  const map = new Map();
  for (const x of items) {
    const k = keyFn(x);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(x);
  }
  return [...map.values()];
}

export function minimize(input) {
  assertValid(input);
  const m = input;
  const steps = [];

  // --- 1. Remove unreachable states ------------------------------------------
  const reach = reachableStates(m);
  const live = m.states.filter((q) => reach.has(q));
  const dead = m.states.filter((q) => !reach.has(q));
  if (dead.length) {
    steps.push({
      kind: "remove-unreachable",
      states: dead,
      reason:
        `${dead.join(", ")} cannot be reached from the start state ${m.start}, ` +
        `so ${dead.length === 1 ? "it is" : "they are"} removed.`,
      highlight: hl({ origStates: dead }),
    });
  } else {
    steps.push({
      kind: "remove-unreachable",
      states: [],
      reason: `Every state is reachable from ${m.start}, so nothing is removed.`,
      highlight: hl({ origStates: [...live] }),
    });
  }

  // --- 2a. Initial partition: by output ---------------------------------------
  let partition = groupBy(live, (q) => outputKey(m, q));
  steps.push({
    kind: "initial-partition",
    partition: partition.map((b) => [...b]),
    reason:
      (m.type === MOORE
        ? "Group the states by their output λ(q): "
        : "Group the states by their outputs on every input (the row λ(q, ·)): ") +
      partition.map((b) => `${blockText(b)} → ${outputKey(m, b[0])}`).join("; ") +
      ". States in different groups are definitely not equivalent.",
    highlight: hl({ origStates: [...live] }),
  });

  // --- 2b. Refine until stable ------------------------------------------------
  let round = 0;
  for (;;) {
    round++;
    const blockOf = new Map();
    partition.forEach((b, i) => b.forEach((q) => blockOf.set(q, i)));
    // Signature of q: which block each input leads to. Same block + same signature ⇒ stay together.
    const sig = (q) => m.inputAlphabet.map((a) => blockOf.get(m.transitions[q][a])).join(",");

    const next = [];
    const explanations = [];
    const splitStates = [];
    for (const block of partition) {
      const pieces = groupBy(block, sig);
      next.push(...pieces);
      if (pieces.length > 1) {
        splitStates.push(...block);
        // Explain with the first input symbol that separates the first two pieces.
        const [x, y] = [pieces[0][0], pieces[1][0]];
        const a = m.inputAlphabet.find(
          (s) => blockOf.get(m.transitions[x][s]) !== blockOf.get(m.transitions[y][s]),
        );
        explanations.push(
          `${blockText(block)} splits into ${pieces.map(blockText).join(" and ")} because on input ${a}, ` +
          `${x} goes to ${m.transitions[x][a]} but ${y} goes to ${m.transitions[y][a]}, which are in different groups`,
        );
      }
    }

    if (next.length === partition.length) {
      steps.push({
        kind: "stable",
        round,
        partition: partition.map((b) => [...b]),
        reason:
          `Round ${round}: no group splits any more, so the partition ` +
          `${partition.map(blockText).join(" ")} is final. States in the same group are equivalent.`,
        highlight: hl({ origStates: [...live] }),
      });
      break;
    }
    partition = next;
    steps.push({
      kind: "refine",
      round,
      partition: partition.map((b) => [...b]),
      reason: `Round ${round}: ` + explanations.join("; ") + ".",
      highlight: hl({ origStates: splitStates }),
    });
  }

  // --- 3. Build the minimal machine -------------------------------------------
  const blockOf = new Map();
  // Merged names like "{q1,q2}" could in theory clash with a user's state name; add ' if so.
  const used = new Set();
  const names = partition.map((b) => {
    let n = mergedName(b);
    while (used.has(n)) n += "'";
    used.add(n);
    return n;
  });
  partition.forEach((b, i) => b.forEach((q) => blockOf.set(q, i)));
  const origin = {};
  const transitions = {};
  const outputs = {};
  partition.forEach((block, i) => {
    const name = names[i];
    const rep = block[0]; // any member works: they all behave the same
    origin[name] = [...block];
    transitions[name] = {};
    if (m.type === MEALY) outputs[name] = {};
    for (const a of m.inputAlphabet) {
      transitions[name][a] = names[blockOf.get(m.transitions[rep][a])];
      if (m.type === MEALY) outputs[name][a] = m.outputs[rep][a];
    }
    if (m.type === MOORE) outputs[name] = m.outputs[rep];
  });

  for (const [i, block] of partition.entries()) {
    if (block.length < 2) continue;
    steps.push({
      kind: "merge",
      states: [...block],
      into: names[i],
      reason: `${block.join(", ")} are equivalent (same outputs now and after every input), so they are merged into ${names[i]}.`,
      highlight: hl({ origStates: [...block], resStates: [names[i]] }),
    });
  }

  const machine = {
    type: m.type,
    states: names,
    inputAlphabet: [...m.inputAlphabet],
    outputAlphabet: [...m.outputAlphabet],
    start: names[blockOf.get(m.start)],
    transitions,
    outputs,
  };

  steps.push({
    kind: "done",
    reason:
      names.length === m.states.length
        ? `The machine was already minimal (${names.length} state(s)).`
        : `Done: ${m.states.length} state(s) reduced to ${names.length}.`,
    highlight: hl({ resStates: [...names] }),
  });

  return { machine, steps, origin };
}

// ---------------------------------------------------------------------------
// Helpers for showing OTHER steps on a minimised machine.
//
// When the UI shows the minimised converted machine, the conversion steps still talk about
// the unminimised state names (e.g. "A/y"). These helpers translate a step's highlight
// ({ states, edges }) onto the minimised machine's names (e.g. "{A/y,B/y}").
// ---------------------------------------------------------------------------

/** Reverse of minimize().origin: oldState → merged state name (dropped states are absent). */
export function stateMapFromOrigin(origin) {
  const map = {};
  for (const [merged, olds] of Object.entries(origin)) for (const q of olds) map[q] = merged;
  return map;
}

/**
 * Translate a highlight `{ states, edges }` through `oldToNew`. States/edges of removed
 * (unreachable) states are dropped; duplicates (two old states merged into one) collapse.
 * Edges are { from, symbol, output? }: since the machine is deterministic, renaming `from`
 * is enough — the graph looks up the target itself.
 */
export function mapHighlight({ states = [], edges = [] } = {}, oldToNew) {
  const newStates = [...new Set(states.filter((q) => q in oldToNew).map((q) => oldToNew[q]))];
  const seen = new Set();
  const newEdges = [];
  for (const e of edges) {
    if (!(e.from in oldToNew)) continue;
    const from = oldToNew[e.from];
    const key = `${from}\u0000${e.symbol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    newEdges.push({ ...e, from });
  }
  return { states: newStates, edges: newEdges };
}
