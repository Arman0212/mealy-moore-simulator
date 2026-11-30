// io.js — browser-side file helpers: download a file, pick a file to upload, show a toast.
//
// All of this needs the DOM, so it lives in src/ui/. The JSON format itself
// (machineToJSON / parseMachineJSON) is pure and lives in src/core/machine.js.

import { el } from "./dom.js";

/** Save `href` (a data: or blob: URL) as a file called `filename`. */
function downloadUrl(href, filename) {
  const a = el("a", { href, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
}

/** Save some text (e.g. JSON) as a file. */
export function downloadText(filename, text, mime = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  downloadUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Save an image given as a data: URL (Cytoscape's cy.png() returns one). */
export function downloadDataUrl(filename, dataUrl) {
  downloadUrl(dataUrl, filename);
}

/** Ask the user to choose a file; resolves with its text (or null if they cancel). */
export function pickTextFile(accept = ".json,application/json") {
  return new Promise((resolve) => {
    const input = el("input", { type: "file", accept, style: "display:none" });
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      input.remove();
      resolve(file ? await file.text() : null);
    });
    input.addEventListener("cancel", () => { input.remove(); resolve(null); });
    document.body.append(input);
    input.click();
  });
}

/** Turn any text into a safe file-name part ("Detect 101" → "detect-101"). */
export function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "machine";
}

/** Show a short message in the bottom-right corner for a few seconds. */
let toastBox = null;
export function toast(message, kind = "info") {
  if (!toastBox) {
    toastBox = el("div", { class: "toast-box", role: "status", "aria-live": "polite" });
    document.body.append(toastBox);
  }
  const item = el("div", { class: `toast ${kind}` }, message);
  toastBox.append(item);
  setTimeout(() => item.remove(), kind === "error" ? 7000 : 3500);
}
