import { Fragment } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal, flushSync } from 'react-dom';

const shown = new WeakMap(); // element -> { root, nodes, times }

/* Draws JSX into an element, at once: callers read the page on the very next
   line. Every call starts afresh (new key), so what was typed or changed by
   hand in the old copy does not linger. The nodes React made are put back
   first, because other code may have added or taken some away. */
export function show(el, node) {
  let now = shown.get(el);
  if (!now) {
    if (node == null) {
      el.textContent = '';
      return;
    }
    el.textContent = '';
    now = { root: createRoot(el), nodes: [], times: 0 };
    shown.set(el, now);
  }
  el.replaceChildren(...now.nodes);
  now.times += 1;
  flushSync(() => now.root.render(<Fragment key={now.times}>{node}</Fragment>));
  now.nodes = [...el.childNodes];
}

/* Adds JSX to what an element already holds. */
export function append(el, node, first) {
  const before = el.childNodes.length;
  const root = createRoot(document.createElement('div'));
  flushSync(() => root.render(createPortal(node, el)));
  if (first) el.prepend(...[...el.childNodes].slice(before));
}

/* The screen itself. */
export const showPage = (node) => show(document.getElementById('content'), node);
