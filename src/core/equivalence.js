// equivalence.js — checking that two machines show the same output behaviour.
//
// Pure module (no DOM).
//
// The key fact: for an input word w of length n,
//   - a Mealy machine prints n symbols (one per transition),
//   - a Moore machine prints n+1 symbols (λ(q0) first, then one per state entered).
// We call a Mealy machine M and a Moore machine N *equivalent* when, for every w,
//     output_N(w) with its first symbol removed  ==  output_M(w).
//
// To treat every pair of machine types the same way we compare the "observable" output:
// the output tape WITHOUT the Moore initial symbol. That gives n symbols for both types.

import { MEALY, MOORE, simulate, allWords, formatWord, assertValid } from "./machine.js";
import { mealyToMoore, mooreToMealy } from "./convert.js";

/** Output of `m` on `word`, with a Moore machine's initial output removed (n symbols). */
export function observableOutput(m, word) {
  const run = simulate(m, word);
  if (!run.ok) throw new Error(run.error);
  return m.type === MOORE ? run.outputs.slice(1) : run.outputs;
}

/** True if both lists contain the same symbols (order ignored). */
function sameSet(a, b) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/**
 * Compare any two machines (Mealy/Moore in any combination) on every input word of
 * length 0..maxLen. Moore outputs are compared without their first symbol.
 *
 * Returns {
 *   equivalent: boolean,
 *   checked: number,                  // how many words were tested
 *   maxLen,
 *   counterexample: null | {
 *     input: [...], inputText,        // the shortest word on which they differ
 *     outputA: [...], outputB: [...], // full output tapes (Moore includes its first symbol)
 *     position,                       // index (in the n-symbol observable output) of the first difference
 *   },
 *   error?: string                    // e.g. different input alphabets
 * }
 */
export function compareMachines(a, b, maxLen = 6) {
  assertValid(a);
  assertValid(b);
  if (!sameSet(a.inputAlphabet, b.inputAlphabet)) {
    return {
      equivalent: false, checked: 0, maxLen, counterexample: null,
      error:
        `The machines have different input alphabets ({${a.inputAlphabet.join(", ")}} vs ` +
        `{${b.inputAlphabet.join(", ")}}), so they cannot be compared.`,
    };
  }

  let checked = 0;
  // allWords lists shorter words first, so the first counterexample is a shortest one.
  for (const w of allWords(a.inputAlphabet, maxLen)) {
    checked++;
    const ra = simulate(a, w).outputs;
    const rb = simulate(b, w).outputs;
    const oa = a.type === MOORE ? ra.slice(1) : ra;
    const ob = b.type === MOORE ? rb.slice(1) : rb;
    const position = oa.findIndex((x, i) => x !== ob[i]);
    if (position !== -1) {
      return {
        equivalent: false, checked, maxLen,
        counterexample: { input: w, inputText: formatWord(w), outputA: ra, outputB: rb, position },
      };
    }
  }
  return { equivalent: true, checked, maxLen, counterexample: null };
}

/**
 * checkEquivalence(mealy, moore, maxLen = 6)
 *
 * Tests all strings up to `maxLen` and returns the first (shortest) counterexample, if any.
 * The result uses friendly field names:
 *   { equivalent, checked, maxLen, counterexample: null | { input, inputText,
 *     mealyOutput, mooreOutput, position }, error? }
 * The two machines may be passed in either order; they are sorted by type.
 */
export function checkEquivalence(mealy, moore, maxLen = 6) {
  if (mealy?.type === MOORE && moore?.type === MEALY) [mealy, moore] = [moore, mealy];
  if (mealy?.type !== MEALY || moore?.type !== MOORE) {
    throw new Error("checkEquivalence expects one Mealy machine and one Moore machine.");
  }
  const r = compareMachines(mealy, moore, maxLen);
  const result = { equivalent: r.equivalent, checked: r.checked, maxLen, counterexample: null };
  if (r.error) result.error = r.error;
  if (r.counterexample) {
    const c = r.counterexample;
    result.counterexample = {
      input: c.input, inputText: c.inputText,
      mealyOutput: c.outputA, mooreOutput: c.outputB, position: c.position,
    };
  }
  return result;
}

/**
 * Exact equivalence (no length bound), used as an extra safety net in tests.
 *
 * Explore the "product machine": pairs (p, q) of states reached by the same input from
 * the two start states. The machines differ on some word iff some reachable pair emits
 * different outputs on some symbol a. There are at most |A|·|B| pairs, so this terminates.
 * Returns { equivalent, counterexample: null | [symbols] } (a shortest distinguishing word).
 */
export function decideEquivalence(a, b) {
  assertValid(a);
  assertValid(b);
  if (!sameSet(a.inputAlphabet, b.inputAlphabet)) return { equivalent: false, counterexample: null };
  // Output emitted when taking symbol x from state p (observable output, so Moore = λ(target)).
  const out = (m, p, x) => (m.type === MEALY ? m.outputs[p][x] : m.outputs[m.transitions[p][x]]);

  const key = (p, q) => JSON.stringify([p, q]);
  const startPair = [a.start, b.start];
  const seen = new Map([[key(...startPair), []]]); // pair -> word that reaches it
  const queue = [startPair];
  while (queue.length) {
    const [p, q] = queue.shift();
    const word = seen.get(key(p, q));
    for (const x of a.inputAlphabet) {
      if (out(a, p, x) !== out(b, q, x)) return { equivalent: false, counterexample: [...word, x] };
      const next = [a.transitions[p][x], b.transitions[q][x]];
      if (!seen.has(key(...next))) {
        seen.set(key(...next), [...word, x]);
        queue.push(next);
      }
    }
  }
  return { equivalent: true, counterexample: null };
}

/**
 * Round trip: convert a machine to the other type and back again.
 *   Mealy → Moore → Mealy   or   Moore → Mealy → Moore
 *
 * Returns {
 *   original, converted, back,            // the three machines
 *   forward:  result of checkEquivalence(original, converted),
 *   backward: result of checkEquivalence(converted, back),
 *   roundTrip: compareMachines(original, back)   // same observable behaviour?
 *   initialOutputPreserved                       // Moore only: does `back` print the same
 *                                                // first symbol? (not guaranteed, see below)
 * }
 *
 * Note: Moore → Mealy forgets the initial output λ(q0), so after Moore→Mealy→Moore the
 * first symbol of the output may differ. Everything after it is always the same.
 */
export function roundTrip(machine, maxLen = 6) {
  const there = machine.type === MEALY ? mealyToMoore(machine) : mooreToMealy(machine);
  const converted = there.machine;
  const back = (converted.type === MEALY ? mealyToMoore(converted) : mooreToMealy(converted)).machine;

  const result = {
    original: machine,
    converted,
    back,
    forward: checkEquivalence(machine, converted, maxLen),
    backward: checkEquivalence(converted, back, maxLen),
    roundTrip: compareMachines(machine, back, maxLen),
  };
  if (machine.type === MOORE) {
    result.initialOutputPreserved = machine.outputs[machine.start] === back.outputs[back.start];
  }
  result.ok = result.forward.equivalent && result.backward.equivalent && result.roundTrip.equivalent;
  return result;
}

/**
 * Run two machines on the same input word and line their output tapes up, for the
 * string tester. Pure (no DOM), so the tester's verdict is unit-tested.
 *
 * Returns {
 *   ok: boolean, error?: string,
 *   input: [a1..an],
 *   runA, runB,            // full simulate() results (paths, steps, output tapes)
 *   observableA, observableB, // n symbols each (Moore initial output removed)
 *   initialA, initialB,    // Moore's initial output λ(q0), or null for a Mealy machine
 *   equal: boolean,        // the n-symbol observable outputs match
 *   mismatchAt: number     // index of the first difference in the observable output, or -1
 * }
 */
export function runSideBySide(a, b, input) {
  const runA = simulate(a, input);
  const runB = simulate(b, input);
  const bad = !runA.ok ? runA : !runB.ok ? runB : null;
  if (bad) return { ok: false, error: bad.error, input: bad.input };
  const observableA = a.type === MOORE ? runA.outputs.slice(1) : runA.outputs;
  const observableB = b.type === MOORE ? runB.outputs.slice(1) : runB.outputs;
  const mismatchAt = observableA.findIndex((x, i) => x !== observableB[i]);
  return {
    ok: true,
    input: runA.input,
    runA, runB, observableA, observableB,
    initialA: a.type === MOORE ? runA.outputs[0] : null,
    initialB: b.type === MOORE ? runB.outputs[0] : null,
    equal: mismatchAt === -1 && observableA.length === observableB.length,
    mismatchAt,
  };
}
