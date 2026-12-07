# Orthodox NYC

Service times at the Orthodox churches of New York City's five boroughs, published at https://orthodoxnyc.org.

- `src/index.html` is the source: the main page and all of its data (every parish, its usual weekly services, dated services for the weeks ahead and the feasts of each day).
- `build.mjs` turns it into the published site in `docs/`: the main page plus a page for each parish, borough and jurisdiction, the sitemap and the search-engine tags. Run `node build.mjs` after any change to `src/index.html`.
- `slugs.json` keeps each parish's page address stable. Don't rename existing entries.
- `docs/` is what GitHub Pages serves, from the `main` branch.
- `assets-src/` makes the icons and the link-preview image (run once, not part of the weekly update).
