// learn.js — the "Learn" tab: a short theory panel.
//
// The explanatory text is fixed, but the worked example at the end is CALCULATED with the real
// core functions (mealyToMoore, mooreToMealy, simulate), so the tables shown here can never
// disagree with what the simulator does.
//
//   createLearn(container, { onOpenExample(id) })
//     onOpenExample is called when the user clicks "Open in the simulator".

import { el } from "./dom.js";
import { getExample } from "../core/examples.js";
import { mealyToMoore, mooreToMealy } from "../core/convert.js";
import { simulate } from "../core/machine.js";

const WORKED_ID = "worked-example-mealy";
const WORKED_INPUT = "011";

export function createLearn(container, { onOpenExample } = {}) {
  const mealy = getExample(WORKED_ID);
  const toMoore = mealyToMoore(mealy);
  const moore = toMoore.machine;
  const back = mooreToMealy(moore);
  const runMealy = simulate(mealy, WORKED_INPUT);
  const runMoore = simulate(moore, WORKED_INPUT);

  container.append(
    el("article", { class: "learn-article" },
      el("h1", {}, "Mealy and Moore machines"),
      el("p", { class: "lead" },
        "Both are finite-state ", el("em", {}, "transducers"), ": they read an input string symbol by " +
        "symbol and write an output string. The only difference is ", el("strong", {}, "where the output comes from"), "."),

      // ---- 1. Definitions ----
      el("section", {},
        el("h2", {}, "1. Definitions"),
        el("div", { class: "learn-cards" },
          el("div", { class: "learn-card" },
            el("h3", {}, "Mealy machine"),
            el("p", {}, "M = (Q, Σ, Δ, δ, λ, q₀)"),
            el("p", {}, "Output depends on the ", el("strong", {}, "state and the input"), ": λ : Q × Σ → Δ."),
            el("p", {}, "Output is written on the ", el("strong", {}, "edges"), ", e.g. ", el("code", {}, "q0 —1/b→ q1"), "."),
            el("p", {}, "Input of length n → ", el("strong", {}, "n"), " output symbols.")),
          el("div", { class: "learn-card" },
            el("h3", {}, "Moore machine"),
            el("p", {}, "M = (Q, Σ, Δ, δ, λ, q₀)"),
            el("p", {}, "Output depends on the ", el("strong", {}, "state only"), ": λ : Q → Δ."),
            el("p", {}, "Output is written ", el("strong", {}, "inside the states"), ", e.g. ", el("code", {}, "q1 / b"), "."),
            el("p", {}, "Input of length n → ", el("strong", {}, "n + 1"), " output symbols (the start state prints first)."))),
        el("p", {},
          "In both, δ : Q × Σ → Q is the transition function, Σ the input alphabet, Δ the output alphabet " +
          "and q₀ the start state. In this simulator machines must be ", el("strong", {}, "complete"),
          ": every state has exactly one transition for every input symbol.")),

      // ---- 2. Equivalence ----
      el("section", {},
        el("h2", {}, "2. When are they equivalent? (the n vs n + 1 note)"),
        el("p", {},
          "A Moore machine prints λ(q₀) ", el("em", {}, "before reading anything"), ", so for an input w of length n it " +
          "outputs n + 1 symbols, while a Mealy machine outputs n. We therefore call a Mealy machine and a " +
          "Moore machine ", el("strong", {}, "equivalent"), " when, for every input w,"),
        el("p", { class: "learn-formula" }, "Moore output(w) without its first symbol  =  Mealy output(w)"),
        el("p", {},
          "The first Moore symbol (the ", el("em", {}, "initial output"), ") is shaded in the string tester and ignored by the " +
          "Verify panel. Verify checks every string up to a chosen length N; the unit tests also run an exact " +
          "product-machine check.")),

      // ---- 3. Moore → Mealy ----
      el("section", {},
        el("h2", {}, "3. Moore → Mealy (easy direction)"),
        el("ol", {},
          el("li", {}, "Keep the same states, start state and transitions."),
          el("li", {}, "Move each output from the state onto the edges that ", el("em", {}, "enter"), " it:"),
        ),
        el("p", { class: "learn-formula" }, "λ′(q, a) = λ(δ(q, a))"),
        el("p", {},
          "Reading a from q leads to δ(q, a), whose Moore output is printed — so the Mealy edge prints it directly. " +
          "The number of states never changes. Only the initial output λ(q₀) is lost, which is exactly the " +
          "symbol the equivalence definition ignores.")),

      // ---- 4. Mealy → Moore ----
      el("section", {},
        el("h2", {}, "4. Mealy → Moore (state splitting)"),
        el("p", {}, "A Moore state can print only one symbol, but a Mealy state may be entered by edges with different outputs. So:"),
        el("ol", {},
          el("li", {}, el("strong", {}, "Drop unreachable states"), " (nothing can ever enter them; they don't affect behaviour)."),
          el("li", {}, "For each state q, collect the distinct outputs o on the edges ", el("em", {}, "entering"), " q."),
          el("li", {}, "Create one Moore state ", el("code", {}, "q/o"), " per such output, with Moore output o. " +
            "If all incoming edges agree, q is simply kept as one state."),
          el("li", {}, el("strong", {}, "Start state with no incoming edge:"), " create ", el("code", {}, "q₀/ε"),
            " whose output is a default (the first output symbol). It is only the initial output, which is ignored anyway."),
          el("li", {}, "Transitions: every copy of q behaves like q, and the output chooses the copy of the target:"),
        ),
        el("p", { class: "learn-formula" }, "δ′((q, o), a) = ( δ(q, a), λ(q, a) )"),
        el("p", {},
          "Start state: a copy of q₀. If q₀ has incoming edges we pick the copy for its first incoming output " +
          "(any copy works, because the initial output is not compared). A Mealy machine with |Q| states and |Δ| " +
          "outputs gives at most |Q| × |Δ| (+1) Moore states.")),

      // ---- 5. Worked example ----
      el("section", {},
        el("h2", {}, "5. Worked example"),
        el("p", {}, "Mealy machine over Σ = {0, 1}, Δ = {a, b}, start q0:"),
        mealyTable(mealy),
        el("p", {}, "Applying Mealy → Moore, step by step (these are the simulator's own step explanations):"),
        el("ol", { class: "learn-steps" },
          toMoore.steps.filter((s) => s.kind !== "done").map((s) => el("li", {}, s.reason))),
        el("p", {}, "Resulting Moore machine (start ", el("code", {}, moore.start), "):"),
        mooreTable(moore),
        el("p", {}, `Running both machines on the input “${WORKED_INPUT}” (n = ${runMealy.input.length}):`),
        tapeTable(runMealy, runMoore),
        el("p", {},
          `The Moore machine prints ${runMoore.outputs.length} symbols; drop the shaded initial output and you get ` +
          `exactly the Mealy output “${runMealy.outputs.join("")}”. Converting the Moore machine back gives a ` +
          `Mealy machine with ${back.machine.states.length} states; it is equivalent to the original, and Minimize ` +
          `merges the copies again.`),
        el("button", { class: "btn primary", onclick: () => onOpenExample?.(WORKED_ID) },
          "Open this example in the simulator →")),

      // ---- 6. Minimisation ----
      el("section", {},
        el("h2", {}, "6. Minimisation (bonus)"),
        el("p", {},
          "Splitting can create states that behave identically. The Minimize toggle removes unreachable states and " +
          "merges equivalent ones by partition refinement: start by grouping states with the same outputs, then " +
          "keep splitting groups whose members go to different groups on some input, until nothing changes. " +
          "Each final group becomes one state, written {q1,q2}.")),
    ),
  );
}

// ---------- small table builders ----------

/** Mealy transition table: one row per state, one column per input, cells "target / output". */
function mealyTable(m) {
  return el("table", { class: "learn-table" },
    el("thead", {}, el("tr", {}, el("th", {}, "state"), m.inputAlphabet.map((a) => el("th", {}, `on ${a}`)))),
    el("tbody", {}, m.states.map((q) =>
      el("tr", {},
        el("th", {}, q === m.start ? `→ ${q}` : q),
        m.inputAlphabet.map((a) => el("td", {}, `${m.transitions[q][a]} / ${m.outputs[q][a]}`))))));
}

/** Moore transition table: one row per state, one column per input, plus the state's output. */
function mooreTable(m) {
  return el("table", { class: "learn-table" },
    el("thead", {}, el("tr", {}, el("th", {}, "state"), m.inputAlphabet.map((a) => el("th", {}, `on ${a}`)), el("th", {}, "output"))),
    el("tbody", {}, m.states.map((q) =>
      el("tr", {},
        el("th", {}, q === m.start ? `→ ${q}` : q),
        m.inputAlphabet.map((a) => el("td", {}, m.transitions[q][a])),
        el("td", {}, m.outputs[q])))));
}

/** Aligned output tapes: column 0 is "before any input" (only Moore prints there). */
function tapeTable(runMealy, runMoore) {
  const n = runMealy.input.length;
  const cols = [...Array(n + 1).keys()];
  return el("table", { class: "learn-table tape" },
    el("thead", {}, el("tr", {}, el("th", {}, "input"), cols.map((i) => el("th", {}, i === 0 ? "start" : runMealy.input[i - 1])))),
    el("tbody", {},
      el("tr", {}, el("th", {}, "Mealy output"), cols.map((i) => el("td", {}, i === 0 ? "—" : runMealy.outputs[i - 1]))),
      el("tr", {}, el("th", {}, "Moore output"),
        cols.map((i) => el("td", { class: i === 0 ? "initial" : null }, runMoore.outputs[i])))));
}
