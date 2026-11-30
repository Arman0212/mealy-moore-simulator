// examples.js — preloaded machines for the simulator's "Load example" dropdown.
//
// Each entry is { id, name, description, machine }. The machines are plain JSON in the
// same format as machine.js, so they can be validated, simulated and converted directly.
// The UI should always work on a COPY (see getExample) so edits never change these originals.

import { cloneMachine } from "./machine.js";

export const EXAMPLES = [
  {
    id: "ones-complement",
    name: "1's complement (Mealy)",
    description:
      "Flips every bit: reading 0 prints 1 and reading 1 prints 0. A single-state Mealy " +
      "machine. Converting to Moore needs two states, q0/0 and q0/1 (q0 is entered with both " +
      "outputs through its own self-loops).",
    machine: {
      type: "mealy",
      states: ["q0"],
      inputAlphabet: ["0", "1"],
      outputAlphabet: ["0", "1"],
      start: "q0",
      transitions: { q0: { 0: "q0", 1: "q0" } },
      outputs: { q0: { 0: "1", 1: "0" } },
    },
  },
  {
    id: "detect-101-mealy",
    name: "Detect \"101\" (Mealy)",
    description:
      "Prints 1 exactly when the last three bits read are 1,0,1 (overlaps allowed), else 0. " +
      "States remember the longest useful suffix: s0 = nothing, s1 = \"1\", s2 = \"10\".",
    machine: {
      type: "mealy",
      states: ["s0", "s1", "s2"],
      inputAlphabet: ["0", "1"],
      outputAlphabet: ["0", "1"],
      start: "s0",
      transitions: {
        s0: { 0: "s0", 1: "s1" },
        s1: { 0: "s2", 1: "s1" },
        s2: { 0: "s0", 1: "s1" },
      },
      outputs: {
        s0: { 0: "0", 1: "0" },
        s1: { 0: "0", 1: "0" },
        s2: { 0: "0", 1: "1" }, // "10" followed by 1 completes "101"
      },
    },
  },
  {
    id: "detect-101-moore",
    name: "Detect \"101\" (Moore)",
    description:
      "Same detector as a Moore machine: state s3 means \"just saw 101\" and outputs 1. " +
      "It needs one more state than the Mealy version because the output lives on states.",
    machine: {
      type: "moore",
      states: ["s0", "s1", "s2", "s3"],
      inputAlphabet: ["0", "1"],
      outputAlphabet: ["0", "1"],
      start: "s0",
      transitions: {
        s0: { 0: "s0", 1: "s1" },
        s1: { 0: "s2", 1: "s1" },
        s2: { 0: "s0", 1: "s3" },
        s3: { 0: "s2", 1: "s1" }, // overlap: the trailing "1" of 101 starts a new match
      },
      outputs: { s0: "0", s1: "0", s2: "0", s3: "1" },
    },
  },
  {
    id: "mod3-moore",
    name: "Binary number mod 3 (Moore)",
    description:
      "Reads a binary number most-significant bit first and outputs its remainder mod 3 " +
      "after every bit. Reading bit b in state r moves to (2r + b) mod 3.",
    machine: {
      type: "moore",
      states: ["r0", "r1", "r2"],
      inputAlphabet: ["0", "1"],
      outputAlphabet: ["0", "1", "2"],
      start: "r0",
      transitions: {
        r0: { 0: "r0", 1: "r1" }, // 2·0+0=0, 2·0+1=1
        r1: { 0: "r2", 1: "r0" }, // 2·1+0=2, 2·1+1=3≡0
        r2: { 0: "r1", 1: "r2" }, // 2·2+0=4≡1, 2·2+1=5≡2
      },
      outputs: { r0: "0", r1: "1", r2: "2" },
    },
  },
  {
    id: "parity-moore",
    name: "Even/odd parity of 1s (Moore)",
    description:
      "Outputs E while an even number of 1s has been read and O while it is odd. " +
      "The initial output is E (zero 1s is even).",
    machine: {
      type: "moore",
      states: ["even", "odd"],
      inputAlphabet: ["0", "1"],
      outputAlphabet: ["E", "O"],
      start: "even",
      transitions: {
        even: { 0: "even", 1: "odd" },
        odd: { 0: "odd", 1: "even" },
      },
      outputs: { even: "E", odd: "O" },
    },
  },
  {
    id: "split-demo-mealy",
    name: "State splitting demo (Mealy)",
    description:
      "Outputs whether the current bit equals the previous one (y = same, n = different; the " +
      "first bit prints n). States A and B are each entered with BOTH outputs y and n, so " +
      "Mealy→Moore must split them into A/y, A/n, B/y, B/n. The start state S has no " +
      "incoming edge, so it gets an initial-output copy.",
    machine: {
      type: "mealy",
      states: ["S", "A", "B"], // A = last bit was 0, B = last bit was 1
      inputAlphabet: ["0", "1"],
      outputAlphabet: ["y", "n"],
      start: "S",
      transitions: {
        S: { 0: "A", 1: "B" },
        A: { 0: "A", 1: "B" },
        B: { 0: "A", 1: "B" },
      },
      outputs: {
        S: { 0: "n", 1: "n" },
        A: { 0: "y", 1: "n" },
        B: { 0: "n", 1: "y" },
      },
    },
  },
  {
    id: "unreachable-mealy",
    name: "Unreachable state (Mealy)",
    description:
      "A small Mealy machine with a state D that can never be reached from the start. " +
      "Mealy→Moore drops D and explains why; Minimize also removes it.",
    machine: {
      type: "mealy",
      states: ["q0", "q1", "D"],
      inputAlphabet: ["a", "b"],
      outputAlphabet: ["0", "1"],
      start: "q0",
      transitions: {
        q0: { a: "q1", b: "q0" },
        q1: { a: "q1", b: "q0" },
        D: { a: "q0", b: "q1" },
      },
      outputs: {
        q0: { a: "1", b: "0" },
        q1: { a: "1", b: "0" },
        D: { a: "0", b: "1" },
      },
    },
  },
  {
    id: "worked-example-mealy",
    name: "Worked example from the Learn tab (Mealy)",
    description:
      "The small machine used in the Learn tab. q0 is entered with output a (from q0 on 0) and " +
      "with output b (from q1 on 0), so it splits into q0/a and q0/b; q1 is only entered with b, " +
      "so it becomes the single state q1/b. 2 Mealy states → 3 Moore states.",
    machine: {
      type: "mealy",
      states: ["q0", "q1"],
      inputAlphabet: ["0", "1"],
      outputAlphabet: ["a", "b"],
      start: "q0",
      transitions: {
        q0: { 0: "q0", 1: "q1" },
        q1: { 0: "q0", 1: "q1" },
      },
      outputs: {
        q0: { 0: "a", 1: "b" },
        q1: { 0: "b", 1: "b" },
      },
    },
  },
];

/** Return a fresh, editable copy of the example with the given id (or null). */
export function getExample(id) {
  const ex = EXAMPLES.find((e) => e.id === id);
  return ex ? cloneMachine(ex.machine) : null;
}
