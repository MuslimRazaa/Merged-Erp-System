export { startDisabled } from './startDisabled.js';

/* A value as text; nothing for null and undefined. */
export const str = (v) => (v == null ? '' : String(v));

/* ref={on('change', fn)}: the browser's own event. React's onChange on a text
   or date box fires on every key; this one fires when the entry is finished. */
export const on = (type, fn) => (el) => {
  if (!el) return undefined;
  el.addEventListener(type, fn);
  return () => el.removeEventListener(type, fn);
};

/* "width:10px;color:red" as a style object, for styles put together at run time. */
export function css(text) {
  const style = {};
  for (const part of String(text || '').split(/;(?![^(]*\))/)) {
    const at = part.indexOf(':');
    if (at < 1) continue;
    const name = part.slice(0, at).trim();
    style[name.startsWith('--') ? name : name.replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = part
      .slice(at + 1)
      .trim();
  }
  return style;
}
