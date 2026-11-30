import { test } from "node:test";
import assert from "node:assert/strict";
import { validateMachine, createBlankMachine, MEALY, MOORE } from "../src/core/machine.js";
import {
  freshName, addState, removeState, renameState, setStart, addInputSymbol, removeInputSymbol,
  addOutputSymbol, removeOutputSymbol, setTransition, setOutput, changeType,
} from "../src/core/edit.js";

test("freshName skips used names", () => {
  assert.equal(freshName(["q0", "q1"]), "q2");
  assert.equal(freshName([]), "q0");
});

test("addState then filling its row makes the machine valid again", () => {
  let m = createBlankMachine(MEALY);
  const before = JSON.stringify(m);
  m = addState(m, "q1");
  assert.equal(JSON.stringify(createBlankMachine(MEALY)), before); // original untouched
  assert.equal(validateMachine(m).valid, false);
  for (const a of ["0", "1"]) {
    m = setTransition(m, "q1", a, "q0");
    m = setOutput(m, "q1", a, "b");
  }
  assert.equal(validateMachine(m).valid, true);
  assert.throws(() => addState(m, "q1"), /already/);
  assert.equal(addState(m, "").states.at(-1), "q2");
});

test("removeState blanks incoming transitions and moves the start", () => {
  let m = addState(createBlankMachine(MOORE), "q1");
  m = setTransition(m, "q0", "1", "q1");
  m = setStart(m, "q1");
  m = removeState(m, "q1");
  assert.deepEqual(m.states, ["q0"]);
  assert.equal(m.start, "q0");
  assert.equal(m.transitions.q0["1"], "");
  assert.match(validateMachine(m).errors.join(), /δ\(q0, 1\)/);
});

test("renameState updates every reference", () => {
  let m = createBlankMachine(MEALY);
  m = renameState(m, "q0", "A");
  assert.deepEqual(m.states, ["A"]);
  assert.equal(m.start, "A");
  assert.equal(m.transitions.A["0"], "A");
  assert.equal(validateMachine(m).valid, true);
  assert.throws(() => renameState(addState(m, "B"), "A", "B"), /already/);
});

test("input symbols add/remove", () => {
  let m = addInputSymbol(createBlankMachine(MEALY), "2");
  assert.equal(validateMachine(m).valid, false); // new column is blank
  m = removeInputSymbol(m, "2");
  assert.equal(validateMachine(m).valid, true);
  m = removeInputSymbol(m, "1");
  assert.deepEqual(m.inputAlphabet, ["0"]);
  assert.equal(m.transitions.q0["1"], undefined);
  assert.equal(validateMachine(m).valid, true);
});

test("output symbols add/remove blank the outputs that used them", () => {
  let m = addOutputSymbol(createBlankMachine(MOORE), "c");
  assert.deepEqual(m.outputAlphabet, ["a", "b", "c"]);
  m = removeOutputSymbol(m, "a");
  assert.equal(m.outputs.q0, "");
  assert.equal(validateMachine(m).valid, false);
  m = setOutput(m, "q0", null, "b");
  assert.equal(validateMachine(m).valid, true);
});

test("changeType reshapes outputs and stays valid", () => {
  const mealy = createBlankMachine(MEALY);
  const moore = changeType(mealy, MOORE);
  assert.equal(moore.type, MOORE);
  assert.equal(moore.outputs.q0, "a");
  assert.equal(validateMachine(moore).valid, true);
  const back = changeType(moore, MEALY);
  assert.deepEqual(back.outputs, { q0: { 0: "a", 1: "a" } });
  assert.equal(validateMachine(back).valid, true);
});
