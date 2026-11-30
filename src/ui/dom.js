// dom.js — tiny helper for building DOM elements without a framework.
//
//   el("button", { class: "btn", onclick: fn }, "Click me")
//
// - attributes starting with "on" become event listeners,
// - "class", "value", "checked", "disabled", "selected", "hidden" are set as properties,
// - other attributes are set with setAttribute,
// - children may be strings, nodes, arrays, or null/false (skipped).

const PROPS = new Set(["value", "checked", "disabled", "selected", "hidden", "title"]);

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs ?? {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key.startsWith("on") && typeof val === "function") {
      node.addEventListener(key.slice(2), val);
    } else if (key === "class") {
      node.className = val;
    } else if (key === "dataset") {
      Object.assign(node.dataset, val);
    } else if (PROPS.has(key)) {
      node[key] = val;
    } else {
      node.setAttribute(key, val === true ? "" : val);
    }
  }
  appendAll(node, children);
  return node;
}

function appendAll(node, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) appendAll(node, c);
    else node.append(c instanceof Node ? c : String(c));
  }
}

/** Remove all children of a node. */
export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}
