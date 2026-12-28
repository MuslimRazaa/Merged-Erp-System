# Premier ERP front end (React + Vite)

```bash
cd frontend
npm install        # once
npm run dev        # http://localhost:5174, talks to the backend on port 5050
npm run build      # writes ../public/index.html and ../public/assets
```

The live server does not build. Run `npm run build` and commit `public/` together with the source.

| Folder | What is in it |
|---|---|
| `src/shell` | Login, sidebar and menu, top bar |
| `src/modals` | Every popup |
| `src/pages` | Screens written in JSX |
| `src/modules` | One file per area (HR, CRM, Inventory…): data, rules, PDFs, and the screens not yet in JSX |
| `src/ui` | Shared parts |

## Moving a screen to JSX

1. Write the component in `src/pages`, ending with `export function renderX() { showPage(<X />); }`.
2. Delete the old `renderX` from `src/modules` and import the new one in `src/modules/core/router.js`.
3. Compare it with the same screen at `/classic.html`.

Things to know:

- An imported `let` is read-only. Change it with its setter, for example `set_route('dashboard')`.
- Code that touches the page as the app starts goes in the file's `setup()`; `src/modules/index.js` runs those in order.
- A button that starts disabled uses `ref={startDisabled}`. With a `disabled` prop, React ignores its clicks even after other code enables it.

## The old page

`public/classic.html` is the ERP as it was before React, at `/classic.html`. If someone changes the old
`index.html` on another branch, git merges that change into `classic.html`; it must then be made in `src` as well.
