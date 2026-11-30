import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateMachine, simulate, tokenize, reachableStates, allWords, formatWord, createBlankMachine,
} from "../src/core/machine.js";

// 1's complement as a single-state Mealy machine.
const complement = {
  type: "mealy", states: ["q0"], inputAlphabet: ["0", "1"], outputAlphabet: ["0", "1"],
  start: "q0",
  transitions: { q0: { 0: "q0", 1: "q0" } },
  outputs: { q0: { 0: "1", 1: "0" } },
};

// Parity (Moore): output E/O = even/odd number of 1s seen so far.
const parity = {
  type: "moore", states: ["even", "odd"], inputAlphabet: ["0", "1"], outputAlphabet: ["E", "O"],
  start: "even",
  transitions: { even: { 0: "even", 1: "odd" }, odd: { 0: "odd", 1: "even" } },
  outputs: { even: "E", odd: "O" },
};

test("valid machines pass validation", () => {
  assert.deepEqual(validateMachine(complement), { valid: true, errors: [] });
  assert.deepEqual(validateMachine(parity), { valid: true, errors: [] });
  assert.equal(validateMachine(createBlankMachine("mealy")).valid, true);
  assert.equal(validateMachine(createBlankMachine("moore")).valid, true);
});

test("incomplete machine is rejected with a clear message", () => {
  const bad = structuredClone(parity);
  delete bad.transitions.odd["1"];
  const r = validateMachine(bad);
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes("δ(odd, 1)")));
});

test("other invalid machines are rejected", () => {
  const badStart = { ...structuredClone(parity), start: "zz" };
  assert.ok(validateMachine(badStart).errors[0].includes("Start state"));

  const badOut = structuredClone(complement);
  badOut.outputs.q0["0"] = "x";
  assert.ok(validateMachine(badOut).errors.some((e) => e.includes("not in the output alphabet")));

  const badTarget = structuredClone(parity);
  badTarget.transitions.even["0"] = "nowhere";
  assert.ok(validateMachine(badTarget).errors.some((e) => e.includes("unknown state")));

  const dup = structuredClone(parity);
  dup.states.push("even");
  assert.ok(validateMachine(dup).errors.some((e) => e.includes("more than once")));

  assert.equal(validateMachine({ ...structuredClone(parity), type: "dfa" }).valid, false);
  assert.equal(validateMachine(null).valid, false);
});

test("simulate Mealy: n outputs", () => {
  const r = simulate(complement, "1100");
  assert.equal(r.ok, true);
  assert.deepEqual(r.outputs, ["0", "0", "1", "1"]);
  assert.deepEqual(r.path, ["q0", "q0", "q0", "q0", "q0"]);
  assert.equal(r.steps.length, 4);
});

test("simulate Moore: n+1 outputs, first is λ(q0)", () => {
  const r = simulate(parity, "1101");
  assert.deepEqual(r.outputs, ["E", "O", "E", "E", "O"]);
  assert.deepEqual(r.path, ["even", "odd", "even", "even", "odd"]);
  assert.deepEqual(simulate(parity, "").outputs, ["E"]);
});

test("simulate rejects unknown symbols", () => {
  const r = simulate(parity, "12");
  assert.equal(r.ok, false);
  assert.match(r.error, /"2"/);
});

test("tokenize handles plain strings, separators and arrays", () => {
  assert.deepEqual(tokenize("101"), ["1", "0", "1"]);
  assert.deepEqual(tokenize("ab, cd ef"), ["ab", "cd", "ef"]);
  assert.deepEqual(tokenize(["x"]), ["x"]);
  assert.deepEqual(tokenize(""), []);
});

test("reachableStates, allWords, formatWord", () => {
  const m = structuredClone(parity);
  m.states.push("dead");
  m.transitions.dead = { 0: "dead", 1: "dead" };
  m.outputs.dead = "E";
  assert.deepEqual([...reachableStates(m)].sort(), ["even", "odd"]);
  assert.equal(allWords(["0", "1"], 3).length, 1 + 2 + 4 + 8);
  assert.equal(formatWord([]), "ε");
  assert.equal(formatWord(["a", "b"]), "ab");
  assert.equal(formatWord(["ab", "c"]), "ab c");
});

test("machine JSON export/import round-trips every example", async () => {
  const { machineToJSON, parseMachineJSON } = await import("../src/core/machine.js");
  const { EXAMPLES } = await import("../src/core/examples.js");
  for (const { machine } of EXAMPLES) {
    const r = parseMachineJSON(machineToJSON(machine));
    assert.equal(r.ok, true);
    assert.deepEqual(r.machine, machine);
  }
});

test("parseMachineJSON rejects bad files with clear messages and normalises numbers", async () => {
  const { parseMachineJSON, validateMachine } = await import("../src/core/machine.js");
  assert.match(parseMachineJSON("{oops").error, /Not valid JSON/);
  assert.match(parseMachineJSON("[1,2]").error, /one JSON object/);
  assert.match(parseMachineJSON('{"type":"turing"}').error, /"type" must be/);
  assert.match(parseMachineJSON('{"type":"moore","states":"q0"}').error, /"states" must be a list/);
  assert.match(parseMachineJSON('{"type":"mealy","states":["q"],"outputs":{"q":"a"}}').error, /Mealy "outputs.q"/);
  const r = parseMachineJSON(JSON.stringify({
    type: "Moore", states: ["p"], inputAlphabet: [0, 1], outputAlphabet: [7],
    transitions: { p: { 0: "p", 1: "p" } }, outputs: { p: 7 },
  }));
  assert.equal(r.ok, true);
  assert.equal(r.machine.type, "moore");
  assert.equal(r.machine.start, "p"); // defaults to the first state
  assert.deepEqual(r.machine.inputAlphabet, ["0", "1"]);
  assert.equal(r.machine.outputs.p, "7");
  assert.equal(validateMachine(r.machine).valid, true);
  // Incomplete but well-shaped machines are accepted (the editor shows what is missing).
  const inc = parseMachineJSON('{"type":"mealy","states":["q"],"inputAlphabet":["0"],"outputAlphabet":["a"]}');
  assert.equal(inc.ok, true);
  assert.equal(validateMachine(inc.machine).valid, false);
});
