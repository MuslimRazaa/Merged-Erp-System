# Premier ERP front end (React + Vite)

```bash
cd frontend
npm install        # once
npm run dev        # http://localhost:5174, talks to the backend on port 5050
npm run format     # one code style everywhere (prettier)
npm run build      # writes ../public/index.html and ../public/assets
```

The live server does not build. Run `npm run build` and commit `public/` together with the source.

| Folder | What is in it |
|---|---|
| `src/shell` | Login, sidebar and menu, top bar |
| `src/modals` | Every popup |
| `src/pages` | Dashboard, reports and the contract map |
| `src/modules` | One folder per area (HR, CRM, Inventory…): its screens, data, rules and PDFs |
| `src/ui` | Shared parts |

## Writing a screen

- `showPage(<X />)` draws the screen, `show(element, <X />)` fills one element, and `append` adds to it. Each call starts
  afresh, so nothing typed in the old copy stays behind.
- An imported `let` is read-only. Change it with its setter, for example `set_route('dashboard')`.
- Code that touches the page as the app starts goes in the file's `setup()`; `src/modules/index.js` runs those in order.
- A button that starts disabled uses `ref={startDisabled}`. With a `disabled` prop, React ignores its clicks even after
  other code enables it.
- JSX is always truthy. Write `list.length ? <List /> : 'Nothing here'`, not `<List /> || 'Nothing here'`.

## Keeping it fast

- **Reading a list:** `collRead(name)` returns one shared copy, parsed once. Never change what it returns; the
  development server freezes it, so a change throws. To change records, take your own copy with `coll(name)` and save it.
- **Inspection forms** are a separate download (`modules/inspection/all.js`). The router waits for it on Inspection
  screens. Elsewhere, call `await loadEngine()` first and use `engine().name`; a plain `import` of those files would put
  them back into the first download.
- **Drawings** for the PDFs load last (`loadDrawings()` in `printData.js`). Print through `irWith`, which waits for them.
- The service worker keeps every built file on the machine, so the app opens without internet.

## The old page

`public/classic.html` is the ERP as it was before React, at `/classic.html`. If someone changes the old
`index.html` on another branch, git merges that change into `classic.html`; it must then be made in `src` as well.
