// examples.test.js — every preloaded example must be valid, convert both ways, stay
// equivalent, survive a round trip and minimise correctly. Also covers the edge cases
// from the brief (start with no incoming edge, unreachable states, single state,
// invalid / incomplete machines rejected).
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateMachine, simulate } from "../src/core/machine.js";
import { mealyToMoore, mooreToMealy, convert } from "../src/core/convert.js";
import { checkEquivalence, decideEquivalence, roundTrip, compareMachines } from "../src/core/equivalence.js";
import { minimize } from "../src/core/minimize.js";
import { EXAMPLES, getExample } from "../src/core/examples.js";

test("there are at least 5 examples with unique ids, all valid", () => {
  assert.ok(EXAMPLES.length >= 5);
  assert.equal(new Set(EXAMPLES.map((e) => e.id)).size, EXAMPLES.length);
  for (const ex of EXAMPLES) {
    const v = validateMachine(ex.machine);
    assert.equal(v.valid, true, `${ex.id}: ${v.errors.join("; ")}`);
    assert.ok(ex.name && ex.description);
  }
});

test("the brief's required examples are present", () => {
  const types = (id) => getExample(id)?.type;
  assert.equal(types("ones-complement"), "mealy");
  assert.equal(types("detect-101-mealy"), "mealy");
  assert.equal(types("detect-101-moore"), "moore");
  assert.equal(types("mod3-moore"), "moore");
  assert.equal(types("parity-moore"), "moore");
  // The split demo must actually produce a split step.
  const { steps } = mealyToMoore(getExample("split-demo-mealy"));
  assert.ok(steps.some((s) => s.kind === "split-state"));
});

test("getExample returns an independent copy", () => {
  const a = getExample("parity-moore");
  a.states.push("x");
  assert.equal(getExample("parity-moore").states.includes("x"), false);
  assert.equal(getExample("does-not-exist"), null);
});

for (const ex of EXAMPLES) {
  test(`example ${ex.id}: converts, stays equivalent and round-trips`, () => {
    const m = getExample(ex.id);
    const { machine: conv, steps } = convert(m);
    assert.equal(validateMachine(conv).valid, true);
    assert.notEqual(conv.type, m.type);
    assert.ok(steps.length > 0 && steps.every((s) => s.reason));

    const mealy = m.type === "mealy" ? m : conv;
    const moore = m.type === "moore" ? m : conv;
    const eq = checkEquivalence(mealy, moore, 6);
    assert.equal(eq.equivalent, true, JSON.stringify(eq.counterexample));
    assert.equal(decideEquivalence(mealy, moore).equivalent, true);

    const rt = roundTrip(m, 6);
    assert.equal(rt.ok, true);
    assert.equal(validateMachine(rt.back).valid, true);
    assert.equal(rt.back.type, m.type);

    // Minimising either machine keeps the behaviour.
    for (const x of [m, conv]) {
      const min = minimize(x).machine;
      assert.equal(validateMachine(min).valid, true);
      assert.equal(min.type, x.type);
      assert.ok(min.states.length <= x.states.length);
      assert.equal(compareMachines(x, min, 6).equivalent, true);
    }
  });
}

// --- Behaviour of individual examples (proves they do what their names say) ---------

test("1's complement flips every bit", () => {
  assert.deepEqual(simulate(getExample("ones-complement"), "10110").outputs, ["0", "1", "0", "0", "1"]);
});

test("detect 101: Mealy and Moore versions flag the same positions (overlaps allowed)", () => {
  const input = "1010101";
  const expected = ["0", "0", "1", "0", "1", "0", "1"];
  assert.deepEqual(simulate(getExample("detect-101-mealy"), input).outputs, expected);
  const moore = simulate(getExample("detect-101-moore"), input).outputs;
  assert.deepEqual(moore, ["0", ...expected]);
});

test("mod 3 prints the remainder of every binary prefix", () => {
  const m = getExample("mod3-moore");
  for (let n = 0; n < 64; n++) {
    const bits = n.toString(2);
    const out = simulate(m, bits).outputs;
    assert.equal(out[out.length - 1], String(n % 3), `n=${n}`);
  }
});

test("parity outputs E/O for even/odd count of 1s", () => {
  assert.deepEqual(simulate(getExample("parity-moore"), "1101").outputs, ["E", "O", "E", "E", "O"]);
});

// --- Edge cases --------------------------------------------------------------------

test("edge: start state with no incoming edge gets an initial-output copy", () => {
  const { machine, steps } = mealyToMoore(getExample("split-demo-mealy"));
  assert.ok(steps.some((s) => s.kind === "start-no-incoming"));
  assert.equal(machine.start, "S/ε");
  assert.equal(machine.outputs["S/ε"], "y"); // default = first output symbol
  // A and B are each split into two copies → 1 + 2 + 2 states.
  assert.equal(machine.states.length, 5);
});

test("edge: unreachable states are dropped by Mealy→Moore and by minimize", () => {
  const m = getExample("unreachable-mealy");
  const { machine, steps } = mealyToMoore(m);
  assert.ok(steps.some((s) => s.kind === "remove-unreachable"));
  assert.ok(machine.states.every((q) => !q.startsWith("D")));
  const min = minimize(m).machine;
  assert.ok(!min.states.includes("D"));
  assert.equal(checkEquivalence(m, machine).equivalent, true);
});

test("edge: single-state machines convert both ways", () => {
  const mealy = getExample("ones-complement");
  const moore = mealyToMoore(mealy).machine;
  assert.equal(checkEquivalence(mealy, moore).equivalent, true);

  const single = {
    type: "moore", states: ["q"], inputAlphabet: ["x"], outputAlphabet: ["o"], start: "q",
    transitions: { q: { x: "q" } }, outputs: { q: "o" },
  };
  const back = mooreToMealy(single).machine;
  assert.deepEqual(back.outputs, { q: { x: "o" } });
  assert.equal(roundTrip(single).ok, true);
});

test("edge: invalid / incomplete machines are rejected with readable errors", () => {
  const incomplete = getExample("parity-moore");
  delete incomplete.transitions.odd["1"];
  const v = validateMachine(incomplete);
  assert.equal(v.valid, false);
  assert.ok(v.errors.some((e) => e.includes("δ(odd, 1)")));
  assert.throws(() => mooreToMealy(incomplete), /Invalid machine/);

  const badOutput = getExample("detect-101-mealy");
  badOutput.outputs.s0["1"] = "z"; // not in the output alphabet
  assert.equal(validateMachine(badOutput).valid, false);
  assert.throws(() => mealyToMoore(badOutput), /Invalid machine/);

  const badStart = getExample("mod3-moore");
  badStart.start = "nowhere";
  assert.equal(validateMachine(badStart).valid, false);
});

test("worked example (Learn tab): q0 splits into q0/a + q0/b, q1 stays as q1/b", () => {
  const { machine } = mealyToMoore(getExample("worked-example-mealy"));
  assert.deepEqual(machine.states, ["q0/a", "q0/b", "q1/b"]);
  assert.equal(machine.start, "q0/a");
  assert.deepEqual(machine.transitions["q1/b"], { 0: "q0/b", 1: "q1/b" });
  // Input 011: Mealy prints abb, Moore prints a·abb (n+1 symbols, first one dropped).
  assert.deepEqual(simulate(getExample("worked-example-mealy"), "011").outputs, ["a", "b", "b"]);
  assert.deepEqual(simulate(machine, "011").outputs, ["a", "a", "b", "b"]);
});
