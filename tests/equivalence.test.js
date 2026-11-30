import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkEquivalence, compareMachines, decideEquivalence, roundTrip, observableOutput,
} from "../src/core/equivalence.js";
import { mealyToMoore } from "../src/core/convert.js";
import { cloneMachine } from "../src/core/machine.js";

const parity = {
  type: "moore", states: ["even", "odd"], inputAlphabet: ["0", "1"], outputAlphabet: ["E", "O"],
  start: "even",
  transitions: { even: { 0: "even", 1: "odd" }, odd: { 0: "odd", 1: "even" } },
  outputs: { even: "E", odd: "O" },
};
const splitter = {
  type: "mealy", states: ["q0", "q1"], inputAlphabet: ["0", "1"], outputAlphabet: ["a", "b"],
  start: "q0",
  transitions: { q0: { 0: "q1", 1: "q0" }, q1: { 0: "q1", 1: "q0" } },
  outputs: { q0: { 0: "a", 1: "a" }, q1: { 0: "b", 1: "b" } },
};

test("checkEquivalence passes for a correct conversion (either argument order)", () => {
  const moore = mealyToMoore(splitter).machine;
  const r = checkEquivalence(splitter, moore);
  assert.equal(r.equivalent, true);
  assert.equal(r.counterexample, null);
  assert.equal(r.checked, 2 ** 7 - 1); // all words of length 0..6 over {0,1}
  assert.equal(checkEquivalence(moore, splitter, 3).equivalent, true);
});

test("checkEquivalence finds the shortest counterexample", () => {
  const moore = mealyToMoore(splitter).machine;
  const broken = cloneMachine(splitter);
  broken.outputs.q1["1"] = "b"; // unchanged
  broken.outputs.q1["0"] = "a"; // changed: "00" now prints "aa" instead of "ab"
  const r = checkEquivalence(broken, moore);
  assert.equal(r.equivalent, false);
  assert.deepEqual(r.counterexample.input, ["0", "0"]);
  assert.equal(r.counterexample.inputText, "00");
  assert.deepEqual(r.counterexample.mealyOutput, ["a", "a"]);
  assert.equal(r.counterexample.mooreOutput.length, 3); // n+1
  assert.equal(r.counterexample.position, 1);
});

test("the Moore initial output is ignored", () => {
  // Changing the output of a start copy that no edge enters only changes the first
  // printed symbol, which the comparison ignores.
  const m = { type: "mealy", states: ["s", "t"], inputAlphabet: ["x"], outputAlphabet: ["0", "1"],
    start: "s", transitions: { s: { x: "t" }, t: { x: "t" } }, outputs: { s: { x: "1" }, t: { x: "0" } } };
  const mm = mealyToMoore(m).machine;
  mm.outputs[mm.start] = "1";
  assert.equal(checkEquivalence(m, mm).equivalent, true);
});

test("checkEquivalence rejects two machines of the same type and reports alphabet mismatch", () => {
  assert.throws(() => checkEquivalence(splitter, splitter), /one Mealy machine and one Moore/);
  const moore = mealyToMoore(splitter).machine;
  moore.inputAlphabet = ["0", "1", "2"];
  for (const s of moore.states) moore.transitions[s]["2"] = s;
  const r = checkEquivalence(splitter, moore);
  assert.equal(r.equivalent, false);
  assert.match(r.error, /different input alphabets/);
});

test("observableOutput drops only the Moore first symbol", () => {
  assert.deepEqual(observableOutput(parity, "11"), ["O", "E"]);
  assert.deepEqual(observableOutput(splitter, "01"), ["a", "b"]);
});

test("compareMachines works for same-type machines; decideEquivalence agrees", () => {
  assert.equal(compareMachines(splitter, splitter).equivalent, true);
  const broken = cloneMachine(splitter);
  broken.outputs.q1["1"] = "a";
  assert.equal(compareMachines(splitter, broken).equivalent, false);
  assert.deepEqual(decideEquivalence(splitter, broken).counterexample, ["0", "1"]);
  assert.equal(decideEquivalence(splitter, mealyToMoore(splitter).machine).equivalent, true);
});

test("round trips preserve behaviour both ways", () => {
  const a = roundTrip(splitter);
  assert.equal(a.ok, true);
  assert.equal(a.converted.type, "moore");
  assert.equal(a.back.type, "mealy");

  const b = roundTrip(parity);
  assert.equal(b.ok, true);
  assert.equal(b.back.type, "moore");
  assert.equal(typeof b.initialOutputPreserved, "boolean");
});

test("runSideBySide aligns Mealy (n) and Moore (n+1) tapes and gives a verdict", async () => {
  const { runSideBySide } = await import("../src/core/equivalence.js");
  const moore = mealyToMoore(splitter).machine;
  const r = runSideBySide(splitter, moore, "0010");
  assert.equal(r.ok, true);
  assert.deepEqual(r.input, ["0", "0", "1", "0"]);
  assert.equal(r.runA.outputs.length, 4);
  assert.equal(r.runB.outputs.length, 5);
  assert.deepEqual(r.observableA, ["a", "b", "b", "a"]);
  assert.deepEqual(r.observableB, r.observableA);
  assert.equal(r.initialA, null);
  assert.equal(typeof r.initialB, "string");
  assert.equal(r.equal, true);
  assert.equal(r.mismatchAt, -1);

  // Empty word: Mealy prints nothing, Moore prints only its initial output → still equal.
  const e = runSideBySide(splitter, moore, "");
  assert.equal(e.equal, true);
  assert.equal(e.runB.outputs.length, 1);

  // A broken "conversion" is caught at the right position.
  const wrong = cloneMachine(moore);
  for (const q of wrong.states) wrong.outputs[q] = "a";
  const w = runSideBySide(splitter, wrong, "00");
  assert.equal(w.equal, false);
  assert.equal(w.mismatchAt, 1); // "00" → Mealy a b, wrong Moore a a

  // Bad symbols are reported, not thrown.
  const bad = runSideBySide(splitter, moore, "012");
  assert.equal(bad.ok, false);
  assert.match(bad.error, /not in the input alphabet/);
});
