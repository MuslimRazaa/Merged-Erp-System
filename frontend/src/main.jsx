import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import App from './App.jsx';
import { all, setupAll } from './modules/index.js';
import { shareWithPage } from './ui/shareWithPage.js';

shareWithPage(all);
// The frame has to be in the page before the modules' own start-up code runs.
flushSync(() => createRoot(document.getElementById('root')).render(<App />));
setupAll();
