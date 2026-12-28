import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';

const shown = new Map();   // element -> { host, root }

/* Puts a component into an element that the older screens also write to with
   innerHTML. The component gets a holder of its own; when an older screen has
   since replaced it, the old one is closed and a new holder is made. Drawn at
   once, because callers read the page on the very next line. */
export function show(el, node) {
  for (const [key, was] of shown) {
    if (was.host.parentNode !== key || !key.isConnected) { was.root.unmount(); shown.delete(key); }
  }
  let now = shown.get(el);
  if (!now) {
    el.textContent = '';
    const host = document.createElement('div');
    host.style.display = 'contents';
    el.appendChild(host);
    now = { host, root: createRoot(host) };
    shown.set(el, now);
  }
  flushSync(() => now.root.render(node));
}

/* The screen itself. */
export const showPage = (node) => show(document.getElementById('content'), node);
