import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Nav from './Nav.jsx';

let root = null;

/* Updated in place, not drawn afresh: the sidebar keeps its scroll position. */
export function drawMenu() {
  if (!root) root = createRoot(document.getElementById('nav'));
  flushSync(() => root.render(<Nav />));
}
