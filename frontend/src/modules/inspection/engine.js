/* The inspection forms: their entry screens, layouts, drawings and PDF
   writers. More than half of the app's code, so it is a download of its own.
   The router waits for it before it opens an Inspection screen, and people
   who have those screens get it quietly once they are signed in. */
let parts = null,
  loading = null;

export const engineReady = () => !!parts;

/* Its functions by name. Only for code that runs when it is known to be loaded. */
export const engine = () => parts;

export function loadEngine() {
  if (!loading)
    loading = import('./all.js')
      .then(async (all) => {
        await all.start();
        parts = all.parts;
      })
      .catch((e) => {
        loading = null; // offline the first time: ask again on the next visit
        throw e;
      });
  return loading;
}

export function warmEngine() {
  const go = () => loadEngine().catch(() => {});
  if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 1500);
}
