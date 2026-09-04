/**
 * dom.js - the entire view layer.
 *
 * There is no framework here on purpose. The project has no build step
 * available on this machine (see README), and the whole site is eight
 * articles plus four labels: a 30-line hyperscript helper renders it with
 * less indirection than a runtime would, and keeps every node stable, which
 * is what the Featured/Full layout transition needs later.
 */

/**
 * h('div.foo', { attr: value }, ...children) -> HTMLElement
 * Tag supports `tag.class.class` and `tag#id` shorthand.
 * Attributes starting with `--` are set as custom properties.
 */
export function h(tag, props = null, ...children) {
  const [name, ...rest] = tag.split(/(?=[.#])/);
  const el = document.createElement(name || 'div');

  for (const token of rest) {
    if (token[0] === '.') el.classList.add(token.slice(1));
    else el.id = token.slice(1);
  }

  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key.startsWith('--')) el.style.setProperty(key, value);
      else if (key === 'class') el.className += (el.className ? ' ' : '') + value;
      else if (key === 'text') el.textContent = value;
      else if (key === 'html') el.innerHTML = value;
      else if (key.startsWith('on')) el.addEventListener(key.slice(2).toLowerCase(), value);
      else el.setAttribute(key, value === true ? '' : String(value));
    }
  }

  append(el, children);
  return el;
}

function append(parent, children) {
  for (const child of children) {
    if (child == null || child === false) continue;
    if (Array.isArray(child)) append(parent, child);
    else parent.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
