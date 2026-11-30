import { test } from "node:test";
import assert from "node:assert/strict";
import { minimize } from "../src/core/minimize.js";
import { validateMachine } from "../src/core/machine.js";
import { compareMachines, decideEquivalence } from "../src/core/equivalence.js";
import { mealyToMoore } from "../src/core/convert.js";

// Parity with a redundant copy of "even" (e2) and an unreachable state (junk).
const bloated = {
  type: "moore", states: ["e1", "o", "e2", "junk"], inputAlphabet: ["0", "1"],
  outputAlphabet: ["E", "O"], start: "e1",
  transitions: { e1: { 0: "e2", 1: "o" }, e2: { 0: "e1", 1: "o" }, o: { 0: "o", 1: "e2" },
    junk: { 0: "junk", 1: "junk" } },
  outputs: { e1: "E", e2: "E", o: "O", junk: "O" },
};

test("minimize removes unreachable states and merges equivalent ones (Moore)", () => {
  const { machine, steps, origin } = minimize(bloated);
  assert.equal(validateMachine(machine).valid, true);
  assert.equal(machine.states.length, 2);
  assert.deepEqual(origin["{e1,e2}"], ["e1", "e2"]);
  assert.equal(machine.start, "{e1,e2}");
  assert.deepEqual(steps[0].states, ["junk"]);
  assert.ok(steps.some((s) => s.kind === "merge"));
  assert.ok(steps.some((s) => s.kind === "stable"));
  assert.equal(decideEquivalence(bloated, machine).equivalent, true);
  // Strict Moore equivalence: initial output kept too.
  assert.equal(machine.outputs[machine.start], "E");
});

test("partition refinement splits groups that look alike at first (Mealy)", () => {
  // Detect "11": q0 and q1 both output 0 on input 0, but differ on input 1.
  // q2 duplicates q0 exactly.
  const m = {
    type: "mealy", states: ["q0", "q1", "q2"], inputAlphabet: ["0", "1"], outputAlphabet: ["0", "1"],
    start: "q0",
    transitions: { q0: { 0: "q2", 1: "q1" }, q1: { 0: "q0", 1: "q1" }, q2: { 0: "q0", 1: "q1" } },
    outputs: { q0: { 0: "0", 1: "0" }, q1: { 0: "0", 1: "1" }, q2: { 0: "0", 1: "0" } },
  };
  const { machine, steps } = minimize(m);
  assert.deepEqual(machine.states.sort(), ["q1", "{q0,q2}"]);
  assert.equal(steps.find((s) => s.kind === "initial-partition").partition.length, 2);
  assert.equal(decideEquivalence(m, machine).equivalent, true);
});

test("a refine step is produced when a block must split", () => {
  // Moore: a,b,c all output 0 initially; c moves to d (output 1), a and b do not.
  const m = {
    type: "moore", states: ["a", "b", "c", "d"], inputAlphabet: ["x"], outputAlphabet: ["0", "1"],
    start: "a", transitions: { a: { x: "b" }, b: { x: "c" }, c: { x: "d" }, d: { x: "d" } },
    outputs: { a: "0", b: "0", c: "0", d: "1" },
  };
  const { machine, steps } = minimize(m);
  assert.equal(machine.states.length, 4); // already minimal
  const refine = steps.filter((s) => s.kind === "refine");
  assert.ok(refine.length >= 2);
  assert.match(refine[0].reason, /on input x/);
  assert.match(steps.at(-1).reason, /already minimal/);
});

test("minimizing a converted Moore machine keeps behaviour", () => {
  const mealy = {
    type: "mealy", states: ["q0", "q1"], inputAlphabet: ["0", "1"], outputAlphabet: ["a", "b"],
    start: "q0",
    transitions: { q0: { 0: "q1", 1: "q0" }, q1: { 0: "q1", 1: "q0" } },
    outputs: { q0: { 0: "a", 1: "a" }, q1: { 0: "b", 1: "b" } },
  };
  const moore = mealyToMoore(mealy).machine;
  const min = minimize(moore).machine;
  assert.ok(min.states.length <= moore.states.length);
  assert.equal(compareMachines(mealy, min).equivalent, true);
});

test("mapHighlight translates conversion highlights onto the minimised machine", async () => {
  const { stateMapFromOrigin, mapHighlight } = await import("../src/core/minimize.js");
  const { origin } = minimize(bloated);
  const map = stateMapFromOrigin(origin);
  assert.equal(map.e1, "{e1,e2}");
  assert.equal(map.e2, "{e1,e2}");
  assert.equal(map.junk, undefined); // unreachable → removed
  const out = mapHighlight({
    states: ["e1", "e2", "junk", "o"],
    edges: [{ from: "e1", symbol: "1", output: "O" }, { from: "e2", symbol: "1" }, { from: "junk", symbol: "0" }],
  }, map);
  assert.deepEqual(out.states, ["{e1,e2}", "o"]);
  assert.deepEqual(out.edges, [{ from: "{e1,e2}", symbol: "1", output: "O" }]);
});
