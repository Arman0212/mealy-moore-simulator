// stepper.js — replays the `steps` produced by a conversion (or minimisation), one at a time.
//
//   const stepper = createStepper(container, { onStep });
//   stepper.setSteps(steps, colourFor)   // new list of steps; goes back to the overview
//   stepper.reset() / next() / prev() / togglePlay()
//
// onStep(step, index) is called whenever the current step changes. `step` is null when we are
// at the overview (index -1, before the first step), so the caller can clear all highlights.
// The stepper does NOT know anything about graphs or algorithms: it only shows each step's
// plain-English `reason` and tells main.js which step is current. main.js then lights up the
// graphs using step.highlight. (The algorithm itself is never recomputed here.)
//
// `colourFor(output)` (optional) returns the colour used for an output symbol in the graphs,
// so the log can show a matching colour key when a step colours edges by output.

import { el, clear } from "./dom.js";

const PLAY_DELAY_MS = 1800; // time each step stays on screen in Play mode

export function createStepper(container, { onStep = () => {} } = {}) {
  let steps = [];
  let index = -1; // -1 = overview (nothing highlighted)
  let timer = null; // setInterval handle while playing
  let colourFor = null;

  // --- Controls ---------------------------------------------------------------
  const btnReset = el("button", { class: "btn", title: "Back to the start (Home)", onclick: () => reset() }, "⏮ Reset");
  const btnPrev = el("button", { class: "btn", title: "Previous step (←)", onclick: () => prev() }, "◀ Prev");
  const btnPlay = el("button", { class: "btn primary", title: "Play / pause (Space)", onclick: () => togglePlay() }, "▶ Play");
  const btnNext = el("button", { class: "btn", title: "Next step (→)", onclick: () => next() }, "Next ▶");
  const counter = el("span", { class: "step-counter" });
  const list = el("ol", { class: "step-log" });
  const intro = el("p", { class: "step-intro" });

  container.append(
    el("div", { class: "stepper-controls" }, btnReset, btnPrev, btnPlay, btnNext),
    counter,
    intro,
    list,
  );

  // --- State changes ------------------------------------------------------------
  function go(i) {
    index = Math.max(-1, Math.min(steps.length - 1, i));
    render();
    onStep(index >= 0 ? steps[index] : null, index);
  }
  function next() {
    if (index < steps.length - 1) go(index + 1);
    else stop();
  }
  function prev() { stop(); go(index - 1); }
  function reset() { stop(); go(-1); }

  function play() {
    if (steps.length === 0) return;
    if (index >= steps.length - 1) go(-1); // at the end: start again from the top
    timer = setInterval(() => {
      if (index >= steps.length - 1) stop();
      else go(index + 1);
    }, PLAY_DELAY_MS);
    next(); // show the first step straight away
    renderButtons();
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    renderButtons();
  }
  function togglePlay() { timer ? stop() : play(); }

  // --- Rendering ---------------------------------------------------------------
  function renderButtons() {
    const none = steps.length === 0;
    btnReset.disabled = none || index === -1;
    btnPrev.disabled = none || index === -1;
    btnNext.disabled = none || index === steps.length - 1;
    btnPlay.disabled = none;
    btnPlay.textContent = timer ? "⏸ Pause" : "▶ Play";
  }

  /** Small colour key ("a ■  b ■") for steps that colour edges by their output. */
  function colourKey(step) {
    if (!colourFor) return null;
    const edges = [...step.highlight.original.edges, ...step.highlight.result.edges];
    const outputs = [...new Set(edges.map((e) => e.output).filter((o) => o !== undefined))];
    if (outputs.length < 2) return null; // one colour tells the student nothing
    return el("div", { class: "colour-key" },
      "Edge colours: ",
      outputs.map((o) => el("span", { class: "key-item" },
        el("span", { class: "swatch", style: `background:${colourFor(o)}` }), `output ${o}`)));
  }

  function render() {
    renderButtons();
    counter.textContent = steps.length
      ? (index === -1 ? `Overview · ${steps.length} steps` : `Step ${index + 1} of ${steps.length}`)
      : "";
    intro.hidden = index !== -1;
    clear(list);
    steps.forEach((s, i) => {
      const item = el("li", {
        class: `step-item${i === index ? " current" : ""}${i > index ? " future" : ""}`,
        title: "Jump to this step",
        onclick: () => { stop(); go(i); },
      },
        el("span", { class: "step-kind" }, s.kind.replace(/-/g, " ")),
        el("div", {}, s.reason),
        i === index ? colourKey(s) : null,
      );
      list.append(item);
    });
    list.querySelector(".current")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // Keyboard shortcuts (handy when presenting): ← / → / Space / Home, only while the stepper
  // is visible and the user is not typing in a form field.
  document.addEventListener("keydown", (ev) => {
    if (container.offsetParent === null || steps.length === 0) return; // hidden tab
    if (ev.target.closest?.("input, select, textarea, [contenteditable]")) return;
    // Space on a focused button already "clicks" it natively; don't also toggle Play.
    if (ev.key === " " && ev.target.closest?.("button")) return;
    if (ev.key === "ArrowRight") { stop(); next(); }
    else if (ev.key === "ArrowLeft") prev();
    else if (ev.key === " ") togglePlay();
    else if (ev.key === "Home") reset();
    else return;
    ev.preventDefault();
  });

  return {
    setSteps(newSteps, colourFn = null, introText = "") {
      stop();
      steps = newSteps ?? [];
      colourFor = colourFn;
      intro.textContent = introText || "Press Next (or →) to walk through the conversion. Click any step to jump to it.";
      index = -1;
      render();
    },
    reset, next, prev, togglePlay,
    stop,
    get index() { return index; },
  };
}
