// edit.js — pure editing operations used by the machine editor (transition table).
//
// Every function takes a machine and returns a NEW machine (the input is never mutated),
// so the UI can simply do `machine = addState(machine, "q3")` and re-render.
// The result may be temporarily INVALID (e.g. a new state has no transitions yet);
// that is intentional — the editor shows validateMachine() errors live so the user
// can see what is still missing.

import { MEALY, MOORE, cloneMachine } from "./machine.js";

/** Pick a fresh name like q0, q1, q2 … that is not already used. */
export function freshName(existing, prefix = "q") {
  const used = new Set(existing);
  let i = 0;
  while (used.has(prefix + i)) i++;
  return prefix + i;
}

/** Clean up a user-typed name (trim spaces). Returns "" if nothing is left. */
function clean(name) {
  return String(name ?? "").trim();
}

/** Throw a readable error if `name` is empty or already in `list`. */
function checkNew(list, name, what) {
  if (name === "") throw new Error(`The ${what} name cannot be empty.`);
  if (list.includes(name)) throw new Error(`"${name}" is already a ${what}.`);
}

// --- States --------------------------------------------------------------------

/** Add a state. Its transitions/outputs start blank (the editor shows them as missing). */
export function addState(machine, name) {
  const m = cloneMachine(machine);
  name = clean(name) || freshName(m.states);
  checkNew(m.states, name, "state");
  m.states.push(name);
  m.transitions[name] = {};
  m.outputs[name] = m.type === MEALY ? {} : "";
  if (!m.states.includes(m.start)) m.start = name;
  return m;
}

/**
 * Remove a state. Transitions that pointed to it become blank (so validation
 * reports them). If it was the start state, the first remaining state becomes start.
 */
export function removeState(machine, name) {
  const m = cloneMachine(machine);
  m.states = m.states.filter((q) => q !== name);
  delete m.transitions[name];
  delete m.outputs[name];
  for (const q of m.states) {
    for (const a of m.inputAlphabet) {
      if (m.transitions[q]?.[a] === name) m.transitions[q][a] = "";
    }
  }
  if (m.start === name) m.start = m.states[0] ?? "";
  return m;
}

/** Rename a state everywhere it appears (state list, start, δ targets, keys). */
export function renameState(machine, oldName, newName) {
  newName = clean(newName);
  if (newName === oldName) return cloneMachine(machine);
  const m = cloneMachine(machine);
  checkNew(m.states, newName, "state");
  m.states = m.states.map((q) => (q === oldName ? newName : q));
  if (m.start === oldName) m.start = newName;
  m.transitions[newName] = m.transitions[oldName] ?? {};
  delete m.transitions[oldName];
  m.outputs[newName] = m.outputs[oldName] ?? (m.type === MEALY ? {} : "");
  delete m.outputs[oldName];
  for (const q of m.states) {
    for (const a of m.inputAlphabet) {
      if (m.transitions[q]?.[a] === oldName) m.transitions[q][a] = newName;
    }
  }
  return m;
}

export function setStart(machine, name) {
  const m = cloneMachine(machine);
  m.start = name;
  return m;
}

// --- Input symbols -------------------------------------------------------------

/** Add an input symbol (a new column in the table, initially blank). */
export function addInputSymbol(machine, symbol) {
  const m = cloneMachine(machine);
  symbol = clean(symbol);
  checkNew(m.inputAlphabet, symbol, "input symbol");
  m.inputAlphabet.push(symbol);
  return m;
}

/** Remove an input symbol and every transition/output on it. */
export function removeInputSymbol(machine, symbol) {
  const m = cloneMachine(machine);
  m.inputAlphabet = m.inputAlphabet.filter((a) => a !== symbol);
  for (const q of m.states) {
    if (m.transitions[q]) delete m.transitions[q][symbol];
    if (m.type === MEALY && m.outputs[q]) delete m.outputs[q][symbol];
  }
  return m;
}

// --- Output symbols ------------------------------------------------------------

export function addOutputSymbol(machine, symbol) {
  const m = cloneMachine(machine);
  symbol = clean(symbol);
  checkNew(m.outputAlphabet, symbol, "output symbol");
  m.outputAlphabet.push(symbol);
  return m;
}

/** Remove an output symbol; any λ that used it becomes blank. */
export function removeOutputSymbol(machine, symbol) {
  const m = cloneMachine(machine);
  m.outputAlphabet = m.outputAlphabet.filter((o) => o !== symbol);
  for (const q of m.states) {
    if (m.type === MEALY) {
      for (const a of Object.keys(m.outputs[q] ?? {})) {
        if (m.outputs[q][a] === symbol) m.outputs[q][a] = "";
      }
    } else if (m.outputs[q] === symbol) {
      m.outputs[q] = "";
    }
  }
  return m;
}

// --- Table cells ---------------------------------------------------------------

/** Set δ(q, a) = target. */
export function setTransition(machine, q, a, target) {
  const m = cloneMachine(machine);
  m.transitions[q] = { ...(m.transitions[q] ?? {}), [a]: target };
  return m;
}

/** Set an output. Mealy: λ(q, a) = o (pass the symbol a). Moore: λ(q) = o (a is ignored). */
export function setOutput(machine, q, a, o) {
  const m = cloneMachine(machine);
  if (m.type === MEALY) m.outputs[q] = { ...(m.outputs[q] ?? {}), [a]: o };
  else m.outputs[q] = o;
  return m;
}

/**
 * Change the machine TYPE in the editor (this is NOT a conversion — it only reshapes
 * the outputs table). Mealy → Moore: each state takes the output of its first outgoing
 * edge (or blank). Moore → Mealy: every edge out of q gets λ(q). The user then edits.
 */
export function changeType(machine, type) {
  if (machine.type === type) return cloneMachine(machine);
  const m = cloneMachine(machine);
  const outputs = {};
  for (const q of m.states) {
    if (type === MOORE) {
      const first = m.inputAlphabet.map((a) => m.outputs[q]?.[a]).find((o) => o);
      outputs[q] = first ?? "";
    } else {
      outputs[q] = {};
      for (const a of m.inputAlphabet) outputs[q][a] = m.outputs[q] ?? "";
    }
  }
  m.type = type;
  m.outputs = outputs;
  return m;
}
