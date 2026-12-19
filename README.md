# ECMAScript Compatibility Table

A simplified ECMAScript compatibility table for developers who want a quick way to compare JavaScript language features against common runtimes.

![Live preview](https://raw.githubusercontent.com/LatentX-Lab/ecma-compat-table/preview-assets/preview.png)

https://latentx-lab.github.io/ecma-compat-table/

This project is designed to help when choosing TypeScript `target` and `lib` settings. Instead of reading many separate compatibility pages, you can open one table, expand an ECMAScript edition, and see which browser or Node.js version is needed for the features in that edition.

## What The Table Shows

The app groups JavaScript features by ECMAScript edition, such as ES2016, ES2020, ES2024, and newer candidate editions.

[Stage 3 proposals](https://github.com/tc39/proposals#stage-3) appear above the editions. They may change before standardization. Only proposals with specific MDN compatibility records are included.

Each edition can be expanded to show individual features. For each feature, the table shows support information for:

- Chrome
- Edge
- Safari
- Firefox
- Node.js

Parent edition rows summarize the highest minimum version required by the visible child features. For example, if one ES2022 feature requires a newer browser version than the others, the ES2022 row will show that newer required version.

Select **View → Hide fully supported rows** to see features and APIs with partial, unsupported, or unknown support in at least one visible runtime. Stage 3 and yearly editions stay visible even when the filter hides every feature in a group. In that case, the group retains its original version summary. Turn off **Show mobile versions** to ignore mobile-only gaps.

## Data Sources

**Spec snapshot** shows the date of the ECMA-262 draft current at the last edition mapping update. The date links to that revision and stays fixed when you reload data. The [live draft](https://tc39.es/ecma262/multipage/) may be newer.

The table loads [MDN Browser Compat Data](https://unpkg.com/@mdn/browser-compat-data/data.json) from Unpkg and displays the dataset version. Compatibility results can change as MDN updates the data.

The edition mapping was generated with GPT-5.5 using [TC39’s finished proposals](https://github.com/tc39/proposals/blob/HEAD/finished-proposals.md) and MDN Browser Compat Data.

## Limitations

- Compatibility data depends on the latest CDN copy of `@mdn/browser-compat-data`.
- Some ECMAScript features do not map cleanly to a single MDN Browser Compat Data path.
- The table is a simplified guide, not a complete replacement for reading TypeScript, TC39, runtime, or MDN documentation.
- TypeScript `target` and `lib` choices may also depend on bundlers, transpilers, polyfills, and your actual deployment environment.

## Contributing

See [CONTRIBUTE.md](CONTRIBUTE.md) to run the app locally, understand the project structure, validate the edition mapping, or preview a pull request.
