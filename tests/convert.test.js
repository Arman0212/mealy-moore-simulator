import { test } from "node:test";
import assert from "node:assert/strict";
import { validateMachine, simulate, allWords } from "../src/core/machine.js";
import { mooreToMealy, mealyToMoore, convert } from "../src/core/convert.js";

// Compare behaviour on every word up to length `n`: Moore output minus its first
// symbol must equal the Mealy output. (checkEquivalence will replace this later.)
function assertSameBehaviour(mealy, moore, n = 6) {
  for (const w of allWords(mealy.inputAlphabet, n)) {
    const a = simulate(mealy, w).outputs;
    const b = simulate(moore, w).outputs;
    assert.equal(b.length, a.length + 1);
    assert.deepEqual(b.slice(1), a, `different output on "${w.join("")}"`);
  }
}

const parity = {
  type: "moore", states: ["even", "odd"], inputAlphabet: ["0", "1"], outputAlphabet: ["E", "O"],
  start: "even",
  transitions: { even: { 0: "even", 1: "odd" }, odd: { 0: "odd", 1: "even" } },
  outputs: { even: "E", odd: "O" },
};

// q1 is entered with both "a" and "b", so it must be split.
const splitter = {
  type: "mealy", states: ["q0", "q1"], inputAlphabet: ["0", "1"], outputAlphabet: ["a", "b"],
  start: "q0",
  transitions: { q0: { 0: "q1", 1: "q0" }, q1: { 0: "q1", 1: "q0" } },
  outputs: { q0: { 0: "a", 1: "a" }, q1: { 0: "b", 1: "b" } },
};

test("mooreToMealy: same states, λ'(q,a) = λ(δ(q,a))", () => {
  const { machine, steps } = mooreToMealy(parity);
  assert.equal(validateMachine(machine).valid, true);
  assert.equal(machine.type, "mealy");
  assert.deepEqual(machine.states, parity.states);
  assert.deepEqual(machine.outputs, { even: { 0: "E", 1: "O" }, odd: { 0: "O", 1: "E" } });
  assertSameBehaviour(machine, parity);
  assert.ok(steps.every((s) => typeof s.reason === "string" && s.reason.length > 0 && s.highlight));
  assert.ok(steps.some((s) => s.kind === "initial-output"));
});

test("mealyToMoore: state entered with two outputs is split", () => {
  const { machine, steps, origin } = mealyToMoore(splitter);
  assert.equal(validateMachine(machine).valid, true);
  assert.deepEqual(machine.states.sort(), ["q0/a", "q0/b", "q1/a", "q1/b"]);
  assert.equal(machine.outputs["q1/b"], "b");
  assert.equal(origin["q1/a"], "q1");
  const split = steps.filter((s) => s.kind === "split-state").map((s) => s.state);
  assert.deepEqual(split.sort(), ["q0", "q1"]);
  assert.match(steps.find((s) => s.kind === "split-state").reason, /split into/);
  assertSameBehaviour(splitter, machine);
});

test("mealyToMoore: start state with no incoming edge gets an ε copy", () => {
  const m = {
    type: "mealy", states: ["s", "t"], inputAlphabet: ["x"], outputAlphabet: ["0", "1"],
    start: "s",
    transitions: { s: { x: "t" }, t: { x: "t" } },
    outputs: { s: { x: "1" }, t: { x: "0" } },
  };
  const { machine, steps } = mealyToMoore(m);
  assert.equal(machine.start, "s/ε");
  assert.equal(machine.outputs["s/ε"], "0"); // default = first output symbol
  assert.ok(steps.some((s) => s.kind === "start-no-incoming"));
  assertSameBehaviour(m, machine);
});

test("mealyToMoore: unreachable states are dropped and logged", () => {
  const m = structuredClone(splitter);
  m.states.push("dead");
  m.transitions.dead = { 0: "q0", 1: "dead" };
  m.outputs.dead = { 0: "b", 1: "a" };
  const { machine, steps } = mealyToMoore(m);
  assert.ok(machine.states.every((s) => !s.startsWith("dead")));
  // The edge dead --0/b--> q0 must NOT create a q0/b copy... but q1 --1/b--> q0 does, so
  // check the count matches the machine without the dead state.
  assert.equal(machine.states.length, mealyToMoore(splitter).machine.states.length);
  assert.deepEqual(steps.find((s) => s.kind === "remove-unreachable").states, ["dead"]);
  assertSameBehaviour(m, machine);
});

test("single-state machines convert both ways", () => {
  const comp = {
    type: "mealy", states: ["q0"], inputAlphabet: ["0", "1"], outputAlphabet: ["0", "1"],
    start: "q0", transitions: { q0: { 0: "q0", 1: "q0" } }, outputs: { q0: { 0: "1", 1: "0" } },
  };
  const moore = mealyToMoore(comp).machine;
  assert.deepEqual(moore.states, ["q0/1", "q0/0"]);
  assertSameBehaviour(comp, moore);
  const back = mooreToMealy(moore).machine;
  assertSameBehaviour(back, moore);

  const one = { type: "moore", states: ["p"], inputAlphabet: ["a"], outputAlphabet: ["z"],
    start: "p", transitions: { p: { a: "p" } }, outputs: { p: "z" } };
  assertSameBehaviour(mooreToMealy(one).machine, one);
});

test("conversions reject invalid machines and wrong types", () => {
  const bad = structuredClone(splitter);
  delete bad.transitions.q1["0"];
  assert.throws(() => mealyToMoore(bad), /Missing transition/);
  assert.throws(() => mooreToMealy(splitter), /expects a Moore/);
  assert.throws(() => mealyToMoore(parity), /expects a Mealy/);
  assert.equal(convert(parity).machine.type, "mealy");
});

test("split names stay unique when user state names already contain '/'", () => {
  const m = {
    type: "mealy", states: ["a", "a/x"], inputAlphabet: ["0"], outputAlphabet: ["x"],
    start: "a", transitions: { a: { 0: "a/x" }, "a/x": { 0: "a" } },
    outputs: { a: { 0: "x" }, "a/x": { 0: "x" } },
  };
  const { machine } = mealyToMoore(m);
  assert.equal(new Set(machine.states).size, machine.states.length);
  assert.equal(validateMachine(machine).valid, true);
  assertSameBehaviour(m, machine);
});
