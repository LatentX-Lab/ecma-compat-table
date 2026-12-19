# Contributing to the ECMAScript Compatibility Table

For an overview of the table, see the [README](README.md).

## How To Run

Use Node.js 24 LTS (24.2 or newer within 24.x). From the repository root, run

```sh
npm start
```

`npm start` installs dependencies with lifecycle scripts disabled and starts Vite. Open the local URL printed by Vite. Changes to source files appear in the browser without a manual build. The browser fetches compatibility data from Unpkg.

If dependencies are already installed, use `npm run dev` to skip the install step.

## Development tools

`npm run typecheck` checks Node tools and browser code separately with strict TypeScript and an ES2025 target.

To preview the static site, run `npm run build` and then `npx http-server _site -p 8000`. TypeScript emits ES2025 modules into `_site/src/`. All build output stays in the ignored `_site/` directory. The project’s `.npmrc` enforces the Node.js version range in `package.json` during installation.

The preview workflow installs Chrome separately and runs `npm run capture-preview` to generate the README screenshot.

## What This Repo Contains

- `index.html` - the static page, source links and methodology.
- `src/styles.css` - responsive layout and light and dark themes.
- `assets/` - local artwork, browser icons from [Browser Logos](https://github.com/alrra/browser-logos) and Node.js and GitHub icons from [Devicon](https://github.com/devicons/devicon/tree/v2.17.0) ([license](assets/devicon-LICENSE.txt)). Logos belong to their respective owners.
- `src/index.mts` - the browser-side TypeScript that loads compatibility data and renders the table.
- `data/stage-3.json` - active TC39 Stage 3 proposals. Omit proposals without a verified, proposal-specific BCD path. Move finished proposals to their assigned edition when updating the mapping.
- `data/edition-mapping.json` - the ECMAScript editions, feature groups, descriptions, and MDN Browser Compat Data paths used by the table.
- `data/support-overrides.json` - verified corrections to individual runtime support records.
- `AGENTS.md` - instructions for updating `data/edition-mapping.json` with an LLM using TC39 and MDN Browser Compat Data sources.

## How It Works

1. The browser loads the edition mapping, Stage 3 proposals, and support overrides.
2. The app downloads the latest MDN Browser Compat Data from Unpkg and applies the overrides.
3. Each configured feature path is resolved inside the MDN data.
4. Support versions are summarized for each runtime column.
5. The table renders editions as expandable parent rows with feature rows underneath.

## Add a support override

Append one object to [data/support-overrides.json](data/support-overrides.json) per BCD path and runtime. Use the full `javascript.` path, the BCD runtime ID (such as `nodejs` or `safari_ios`), a verified numeric version string, and a reason describing the evidence. Run `npm run validate` to check the entries against BCD.

Overrides apply only to a single support record with `version_added: false`. Missing records, unknown values, version numbers, and arrays of support records stay unchanged. Remove an override once MDN supplies the corrected version.

## Validate the edition mapping

When refreshing the edition mapping, record the date from the [ECMA-262 draft heading](https://tc39.es/ecma262/multipage/) in both the text and `datetime` of `#specDate` in `index.html`. Point `#spec` to the corresponding commit in [tc39/ecma262](https://github.com/tc39/ecma262). Keep the snapshot unchanged for MDN data refreshes and Stage 3 edits.

Review the diff between the previous and new snapshot commits. After checking the [active Stage 3 proposals](https://github.com/tc39/proposals#stage-3) against MDN data, set `stage3SourceDate` in `src/index.mts` to the UTC committer date (`YYYY-MM-DD`) of the [latest change to TC39’s README.md](https://api.github.com/repos/tc39/proposals/commits?path=README.md&per_page=1). The Stage 3 header links to that file and shows its update date even when the change affected another section.

Check the mapping against the latest MDN data.

```sh
npm run validate
```

The validator checks four-space JSON formatting, exact fields, non-empty values, descending years, edition labels, duplicate feature names within an edition, and duplicate paths across both files. It then downloads the same MDN data as the app and checks every JavaScript path for a `__compat` record. A missing runtime version is allowed. Confirm publication status and feature coverage separately using [AGENTS.md](AGENTS.md).

GitHub Actions runs `npm run build` and `npm run validate` on pull requests and pushes to `main`. If Unpkg is unavailable, the live check fails. To validate offline, pass a saved copy of MDN's `data.json` as the final argument.

```sh
npm run validate -- /path/to/data.json
```

## Pull request previews

Set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.
Run **Publish GitHub Pages** from `main` once to publish the site and discover existing PRs.

After validation succeeds, same-repository pull requests targeting `main` get a link in a
PR comment. For example, `ui/new-table` publishes at
`https://latentx-lab.github.io/ecma-compat-table/preview/ui/new-table/`.
Each deployment rebuilds production from `main` and previews from clean merges with
the current `main`. Closing or merging a PR removes its preview on the next deployment.
A pending or failed validation can temporarily remove a preview during another deployment.

Only trusted contributors should have branch write access. Previews share the production
origin. Forks, Dependabot PRs, merge conflicts and hidden branch path segments are skipped.
Pages compiles browser TypeScript with the compiler and configuration from `main` and copies the HTML, CSS, assets and data.
The validation workflow also uploads a `preview-site` artifact for each PR. Extract it and serve the directory with `npx http-server`.
The separate `preview-assets` branch still holds the README screenshot.
