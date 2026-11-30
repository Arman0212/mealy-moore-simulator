// machine.js — data model, validation and simulation for Mealy and Moore machines.
//
// This module is "pure": it never touches the DOM, so it can be unit-tested with
// `node --test` and reused by the UI.
//
// Data model (plain JSON objects, so they can be exported/imported directly):
//
//   Mealy: { type: "mealy", states, inputAlphabet, outputAlphabet, start,
//            transitions: { q: { a: q' } },     // δ(q, a) = q'
//            outputs:     { q: { a: o  } } }    // λ(q, a) = o   (output on the edge)
//
//   Moore: { type: "moore", ...same...,
//            outputs:     { q: o } }            // λ(q) = o      (output on the state)

export const MEALY = "mealy";
export const MOORE = "moore";

/** Deep copy a machine (machines are plain JSON, so this is safe). */
export function cloneMachine(machine) {
  return JSON.parse(JSON.stringify(machine));
}

/**
 * Check that a machine is well-formed and COMPLETE (deterministic, total).
 * Returns { valid: boolean, errors: string[] } with human-readable messages.
 */
export function validateMachine(m) {
  const errors = [];
  if (!m || typeof m !== "object") {
    return { valid: false, errors: ["Machine is missing or not an object."] };
  }
  if (m.type !== MEALY && m.type !== MOORE) {
    errors.push(`Machine type must be "mealy" or "moore" (got "${m.type}").`);
  }

  // --- Basic sets ---------------------------------------------------------
  const checkList = (list, name) => {
    if (!Array.isArray(list) || list.length === 0) {
      errors.push(`The ${name} must contain at least one element.`);
      return false;
    }
    const seen = new Set();
    for (const x of list) {
      if (typeof x !== "string" || x.trim() === "") {
        errors.push(`The ${name} contains an empty name.`);
      } else if (seen.has(x)) {
        errors.push(`The ${name} contains "${x}" more than once.`);
      }
      seen.add(x);
    }
    return true;
  };
  const statesOk = checkList(m.states, "set of states");
  const inputsOk = checkList(m.inputAlphabet, "input alphabet");
  const outputsOk = checkList(m.outputAlphabet, "output alphabet");
  if (!statesOk || !inputsOk || !outputsOk) return { valid: false, errors };

  const states = new Set(m.states);
  const outSet = new Set(m.outputAlphabet);

  if (!states.has(m.start)) {
    errors.push(`Start state "${m.start}" is not one of the states.`);
  }

  // --- Transitions δ: every state needs a target on every input symbol ----
  const delta = m.transitions || {};
  for (const q of m.states) {
    for (const a of m.inputAlphabet) {
      const target = delta[q] ? delta[q][a] : undefined;
      if (target === undefined || target === "") {
        errors.push(`Missing transition: δ(${q}, ${a}) is not defined.`);
      } else if (!states.has(target)) {
        errors.push(`Transition δ(${q}, ${a}) goes to unknown state "${target}".`);
      }
    }
  }

  // --- Outputs λ ----------------------------------------------------------
  const lambda = m.outputs || {};
  if (m.type === MEALY) {
    for (const q of m.states) {
      for (const a of m.inputAlphabet) {
        const o = lambda[q] ? lambda[q][a] : undefined;
        if (o === undefined || o === "") {
          errors.push(`Missing output: λ(${q}, ${a}) is not defined.`);
        } else if (!outSet.has(o)) {
          errors.push(`Output λ(${q}, ${a}) = "${o}" is not in the output alphabet.`);
        }
      }
    }
  } else if (m.type === MOORE) {
    for (const q of m.states) {
      const o = lambda[q];
      if (o === undefined || o === "" || typeof o !== "string") {
        errors.push(`Missing output: λ(${q}) is not defined.`);
      } else if (!outSet.has(o)) {
        errors.push(`Output λ(${q}) = "${o}" is not in the output alphabet.`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/** Throw an Error listing every validation problem (used by algorithms). */
export function assertValid(m) {
  const { valid, errors } = validateMachine(m);
  if (!valid) throw new Error("Invalid machine:\n- " + errors.join("\n- "));
}

/**
 * Turn user input into a list of input symbols.
 * - An array is returned as-is.
 * - A string containing spaces or commas is split on them ("10 11" -> ["10","11"]),
 *   which allows multi-character symbols.
 * - Otherwise the string is split into single characters ("101" -> ["1","0","1"]).
 */
export function tokenize(input) {
  if (Array.isArray(input)) return input.slice();
  const s = String(input ?? "").trim();
  if (s === "") return [];
  if (/[\s,]/.test(s)) return s.split(/[\s,]+/).filter((t) => t !== "");
  return s.split("");
}

/**
 * Run a machine on an input word.
 *
 * Returns {
 *   ok: boolean, error?: string,
 *   input:  [a1..an],
 *   path:   [q0, q1, ..., qn]               // n+1 states visited
 *   steps:  [{ from, symbol, to, output }]  // one per input symbol (output = λ emitted
 *                                           //   on that move: λ(q,a) for Mealy, λ(q') for Moore)
 *   outputs: [...]                          // Mealy: n symbols; Moore: n+1 (λ(q0) first)
 * }
 */
export function simulate(m, input) {
  const word = tokenize(input);
  const { valid, errors } = validateMachine(m);
  if (!valid) return { ok: false, error: errors[0], input: word, path: [], steps: [], outputs: [] };

  const alphabet = new Set(m.inputAlphabet);
  for (const a of word) {
    if (!alphabet.has(a)) {
      return {
        ok: false,
        error: `Symbol "${a}" is not in the input alphabet {${m.inputAlphabet.join(", ")}}.`,
        input: word, path: [], steps: [], outputs: [],
      };
    }
  }

  let q = m.start;
  const path = [q];
  const steps = [];
  // A Moore machine outputs λ(q0) before reading anything.
  const outputs = m.type === MOORE ? [m.outputs[q]] : [];

  for (const a of word) {
    const next = m.transitions[q][a];
    const out = m.type === MEALY ? m.outputs[q][a] : m.outputs[next];
    steps.push({ from: q, symbol: a, to: next, output: out });
    outputs.push(out);
    q = next;
    path.push(q);
  }
  return { ok: true, input: word, path, steps, outputs };
}

/** Set of states reachable from the start state (breadth-first search). */
export function reachableStates(m) {
  const seen = new Set([m.start]);
  const queue = [m.start];
  while (queue.length) {
    const q = queue.shift();
    for (const a of m.inputAlphabet) {
      const t = m.transitions[q]?.[a];
      if (t !== undefined && !seen.has(t)) {
        seen.add(t);
        queue.push(t);
      }
    }
  }
  return seen;
}

/** Every word over `alphabet` of length 0..maxLen, shortest first. */
export function allWords(alphabet, maxLen) {
  const result = [[]];
  let layer = [[]];
  for (let len = 1; len <= maxLen; len++) {
    const next = [];
    for (const w of layer) for (const a of alphabet) next.push([...w, a]);
    result.push(...next);
    layer = next;
  }
  return result;
}

/** Join a list of symbols for display: "abc" if all single-char, else "a b c". */
export function formatWord(symbols) {
  if (symbols.length === 0) return "ε";
  return symbols.every((s) => s.length === 1) ? symbols.join("") : symbols.join(" ");
}

/** Create an empty-but-valid starter machine of the given type. */
export function createBlankMachine(type = MEALY) {
  const m = {
    type,
    states: ["q0"],
    inputAlphabet: ["0", "1"],
    outputAlphabet: ["a", "b"],
    start: "q0",
    transitions: { q0: { 0: "q0", 1: "q0" } },
    outputs: type === MEALY ? { q0: { 0: "a", 1: "a" } } : { q0: "a" },
  };
  return m;
}

// ---------------------------------------------------------------------------
// JSON export / import
// ---------------------------------------------------------------------------

/** Pretty JSON for a machine (only the model's fields, in a fixed, readable order). */
export function machineToJSON(m) {
  const { type, states, inputAlphabet, outputAlphabet, start, transitions, outputs } = m;
  return JSON.stringify({ type, states, inputAlphabet, outputAlphabet, start, transitions, outputs }, null, 2);
}

/**
 * Parse machine JSON typed or uploaded by the user.
 * Returns { ok: true, machine } or { ok: false, error }.
 *
 * Only the SHAPE is checked here (right kinds of values, so the editor can show it).
 * The machine may still be incomplete — the editor then shows validateMachine()'s errors
 * live, exactly as if the user had typed it in. Numbers are turned into strings
 * ({"0": 1} → {"0": "1"}) because hand-written JSON often uses them for symbols.
 */
export function parseMachineJSON(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Not valid JSON: ${e.message}` };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "The file must contain one JSON object describing a machine." };
  }
  const type = String(data.type ?? "").toLowerCase();
  if (type !== MEALY && type !== MOORE) {
    return { ok: false, error: `"type" must be "mealy" or "moore" (got ${JSON.stringify(data.type)}).` };
  }
  const isScalar = (v) => typeof v === "string" || typeof v === "number";
  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

  const list = (key) => {
    const v = data[key] ?? [];
    if (!Array.isArray(v) || !v.every(isScalar)) throw new Error(`"${key}" must be a list of names.`);
    return [...new Set(v.map(String))];
  };
  try {
    const states = list("states");
    const inputAlphabet = list("inputAlphabet");
    const outputAlphabet = list("outputAlphabet");

    // transitions: { q: { a: q' } } — keep only scalar entries.
    const transitions = {};
    const rawT = data.transitions ?? {};
    if (!isObj(rawT)) throw new Error('"transitions" must be an object like { "q0": { "0": "q1" } }.');
    for (const [q, row] of Object.entries(rawT)) {
      if (!isObj(row)) throw new Error(`"transitions.${q}" must be an object like { "0": "q1" }.`);
      transitions[q] = {};
      for (const [a, to] of Object.entries(row)) if (isScalar(to)) transitions[q][a] = String(to);
    }

    // outputs: Mealy { q: { a: o } }, Moore { q: o }.
    const outputs = {};
    const rawO = data.outputs ?? {};
    if (!isObj(rawO)) throw new Error('"outputs" must be an object.');
    for (const [q, v] of Object.entries(rawO)) {
      if (type === MEALY) {
        if (!isObj(v)) throw new Error(`Mealy "outputs.${q}" must be an object like { "0": "a" }.`);
        outputs[q] = {};
        for (const [a, o] of Object.entries(v)) if (isScalar(o)) outputs[q][a] = String(o);
      } else {
        if (!isScalar(v)) throw new Error(`Moore "outputs.${q}" must be a single output symbol.`);
        outputs[q] = String(v);
      }
    }
    const start = isScalar(data.start) ? String(data.start) : states[0] ?? "";
    return { ok: true, machine: { type, states, inputAlphabet, outputAlphabet, start, transitions, outputs } };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
