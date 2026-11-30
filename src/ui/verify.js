// verify.js — the "Verify" panel: check the original and converted machines on EVERY input
// word up to a chosen length N, using compareMachines from core/equivalence.js.
//
//   const verify = createVerify(container, { onTryCounterexample });
//   verify.setMachines(original, converted)
//
// If a counterexample is found, a button hands the word to the string tester
// (onTryCounterexample(text)) so the student can watch where the outputs split.

import { el, clear } from "./dom.js";
import { compareMachines } from "../core/equivalence.js";
import { MEALY, formatWord } from "../core/machine.js";

const MAX_WORDS = 300000; // guard so a big alphabet + big N cannot freeze the page

export function createVerify(container, { onTryCounterexample = () => {} } = {}) {
  let machines = { original: null, converted: null };

  const lenInput = el("input", { type: "number", min: "0", max: "12", value: "6", "aria-label": "Maximum length N", style: "width:5rem" });
  const btn = el("button", { class: "btn primary", onclick: () => verify() }, "Verify all strings");
  const out = el("div", { class: "verify-output" });

  container.append(
    el("p", { class: "hint" },
      "Runs both machines on every input word of length 0 … N and compares their outputs. ",
      "A Moore machine prints n+1 symbols for n inputs, so its first (initial) symbol is ignored."),
    el("div", { class: "field" },
      el("label", {}, "Maximum length N"),
      el("div", { class: "row" }, lenInput, btn)),
    out,
  );

  /** Number of words of length 0..n over k symbols: 1 + k + k² + … + kⁿ. */
  const wordCount = (k, n) => { let total = 0, p = 1; for (let i = 0; i <= n; i++) { total += p; p *= k; } return total; };

  function verify() {
    clear(out);
    const { original, converted } = machines;
    if (!original || !converted) return;
    const n = Math.max(0, Math.min(12, Math.floor(Number(lenInput.value) || 0)));
    lenInput.value = String(n);
    const count = wordCount(original.inputAlphabet.length, n);
    if (count > MAX_WORDS) {
      out.append(el("div", { class: "verdict bad" },
        `That would be ${count.toLocaleString()} words — too many. Choose a smaller N.`));
      return;
    }

    const r = compareMachines(original, converted, n);
    if (r.error) {
      out.append(el("div", { class: "verdict bad" }, r.error));
      return;
    }
    if (r.equivalent) {
      out.append(el("div", { class: "verdict ok" },
        el("strong", {}, "✅ Equivalent on all tested words"),
        el("div", {}, `Checked ${r.checked.toLocaleString()} words (every word of length 0 … ${n}); ` +
          "the outputs agreed on every one.")));
      return;
    }

    // Counterexample: show both full tapes, marking Moore's initial symbol.
    const c = r.counterexample;
    const tape = (m, outputs) => (m.type === MEALY
      ? formatWord(outputs)
      : `(${outputs[0]}) ${formatWord(outputs.slice(1))}`);
    const label = (m, which) => `${which} (${m.type === MEALY ? "Mealy" : "Moore"})`;
    out.append(el("div", { class: "verdict bad" },
      el("strong", {}, "❌ Counterexample found"),
      el("div", {}, "Shortest input where the outputs differ: ", el("code", {}, c.inputText)),
      el("ul", { class: "cex" },
        el("li", {}, `${label(original, "Original")}: `, el("code", {}, tape(original, c.outputA))),
        el("li", {}, `${label(converted, "Converted")}: `, el("code", {}, tape(converted, c.outputB)))),
      el("div", {}, `They first differ at output position ${c.position + 1}. (Moore initial output in brackets.)`),
      el("button", { class: "btn small", onclick: () => onTryCounterexample(c.inputText) },
        "Open in string tester")));
  }

  function render() {
    clear(out);
    const ready = Boolean(machines.original && machines.converted);
    btn.disabled = !ready;
    if (!ready) out.append(el("p", { class: "placeholder" }, "Make the machine valid to verify the conversion."));
  }

  render();

  return {
    setMachines(original, converted) {
      machines = { original, converted };
      render();
    },
    verify,
  };
}
