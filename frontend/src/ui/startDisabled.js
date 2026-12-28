/* A button that begins disabled and is enabled later by the screen's own
   code. It is set on the element, not as a prop: React ignores clicks on
   a button whose disabled prop is true, whatever the element says now. */
export function startDisabled(el) {
  if (el) el.disabled = true;
}
