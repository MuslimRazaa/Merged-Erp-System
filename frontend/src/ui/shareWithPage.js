/* Some screens are named in data (customList, editModal, rowPdf in modules.jsx)
   and looked up on window, as are functions called from the console, so every
   module's exports are made visible there. Reading gives the live value,
   and assigning goes through the module's own setter. */
export function shareWithPage(modules) {
  for (const mod of modules) {
    for (const name of Object.keys(mod)) {
      if (name === 'setup' || name.startsWith('set_')) continue;
      Object.defineProperty(window, name, {
        configurable: true,
        enumerable: false,
        get: () => mod[name],
        set: (value) => {
          const set = mod['set_' + name];
          if (!set) throw new Error(name + ' cannot be changed from the page: it has no setter.');
          set(value);
        },
      });
    }
  }
}
