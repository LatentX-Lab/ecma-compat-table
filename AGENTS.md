Before starting any task, fetch, read, and follow the [shared AGENTS.md](https://raw.githubusercontent.com/Soul-Master/agents-config/main/AGENTS.md).

- If the shared file cannot be loaded, inform the user.

# ECMAScript compatibility table

## Repository-wide coding rule

Always use TypeScript for application code, scripts, and tests. Use `.ts` or `.mts` for source files. When changing an existing JavaScript module, migrate it to TypeScript and update its callers or build steps. Keep generated JavaScript separate from source files. Edit the browser entry point in `src/index.mts`. Never commit generated JavaScript.

Keep Node.js scripts in `tools/`. Run `npm ci --ignore-scripts` and `npm run typecheck` from the repository root to type-check the tools and browser app. Run `npm run build` to generate the static site in `_site/`.

## Deep links

Keep view changes linkable. Exclude **Reload data** from deep links. Only the button should force a refresh, and it must preserve the current URL and browser history. Extend `saveView` and `restoreView` in `src/index.mts` when adding view controls. Use query parameters on the current URL so production and branch previews both work. Preserve unrelated parameters and the fragment. Keep outbound links as normal anchors.

| Parameter | Behavior |
| --- | --- |
| `q=Promise` | Search by feature or group. A search expands all matches by default. |
| `expanded=stage3,2025` | Open only the listed groups. Use stable years and `stage3`, or `all` / `none`. With no search or selection, open the newest edition. |
| `features=builtins.Set.union` | Expand features by comma-separated first BCD paths without `javascript.`, or `all` / `none`. Open the containing group with `expanded`. By default, a feature expands only when a child matches, even if the feature or edition also matches. |
| `mobile=0`, `hideUnknown=0` | Turn off the corresponding View checkboxes. Both default to checked. |
| `panel=view`, `panel=sources` | Open the View menu or Sources dialog. Clear the parameter on dismissal, including Escape. |
| `focus=search` | Focus search, as with the `/` shortcut. |

Use `history.pushState` for distinct views and `replaceState` for continued typing. Restore the URL on startup and `popstate` without writing a new history entry. Omit defaults when writing links and ignore invalid values when reading them.

After `npm run build`, run `node --test tools/test-deep-links.mts` with Puppeteer's Chrome installed or `PUPPETEER_EXECUTABLE_PATH` pointing to Chrome. Cover shared links, reloads, and Back and Forward when adding actions.

## Feature group names and links

Give each feature group one concise name that describes the shared API or proposal. For example, use `Iterator API` for the group containing `chunks()` and `windows()`, and `Deferring Module Evaluation` for the deferred imports group. Keep group names distinct within each edition.

Leave individual methods and syntax examples in the child rows or description. Do not list them in the group name with `and`, `&`, commas, slashes, or parentheses. Keep parentheses that belong to a method name, such as `Promise.try()`.

For Stage 3 and yearly editions, link a feature group name only when the MDN page covers the whole group. If the page documents just one item, show the group name as plain text and keep the item's own link. Never fall back to the first available item URL, even when other paths are unresolved.

When adding or changing a feature with multiple BCD paths, review the destination before including its overview path in `featureOverviews` in `src/index.mts`. A single mapped path can keep its own MDN page when it expands to show nested details.

## Refreshing the spec snapshot

1. Before editing `index.html`, read the previous commit SHA from `#spec` and the draft date from `#specDate`.
2. Read the date in the [ECMA-262 draft heading](https://tc39.es/ecma262/multipage/) and verify the corresponding full commit SHA in [tc39/ecma262](https://github.com/tc39/ecma262). If the date or matching revision is uncertain, keep the existing snapshot and report the uncertainty.
3. Review the [GitHub comparison](https://github.com/tc39/ecma262/compare) from the previous SHA to the verified SHA. Inspect the changed sections of `spec.html` and distinguish normative changes from editorial and tooling changes. There is no need to parse the entire spec. Use the edition sources below to decide which changes qualify for table rows.
4. Check the edition mapping using the rules below. Even if no rows change, update `#spec` to `https://github.com/tc39/ecma262/tree/<full SHA>` and both the visible text and `datetime` of `#specDate` to the **draft date** (e.g. `Dec 17, 2026` and `2026-12-17`). Never substitute the review date.

## Updating Stage 3 proposals

Use [TC39’s active Stage 3 list](https://github.com/tc39/proposals#stage-3) for proposal status and MDN Browser Compat Data for compatibility. Keep `data/stage-3.json` separate from yearly editions and use the feature fields defined below.

Include a proposal only when it has at least one verified, proposal-specific BCD path under `javascript`. Omit proposals without such paths. Never use an empty `paths` array or infer support from a broader API. Verify every path resolves to a `__compat` record with `npm run validate`.

1. Compare the entire active Stage 3 section with the existing file. Check previously omitted proposals for new BCD records and remove proposals that have left Stage 3.
2. Cross-check departures against TC39’s finished list. Move a finished proposal to its assigned edition only when both the year and specific BCD paths are verified. Flag missing years or paths for review and avoid duplicate entries across files.
3. Read the [latest commit affecting README.md](https://api.github.com/repos/tc39/proposals/commits?path=README.md&per_page=1) on the default branch of `tc39/proposals`. Set `stage3SourceDate` in `src/index.mts` to the UTC date from `commit.committer.date` (`YYYY-MM-DD`). This date tracks the entire file, including edits outside Stage 3. Never substitute the review date or a commit to another file. If verification fails, preserve the previous date and report the uncertainty.
4. Link the Stage 3 header to [TC39’s Stage 3 section](https://github.com/tc39/proposals#stage-3) with `renderName` so it shares the table’s external-link icon and styling. Keep the source date visible, preserve the `stage3` group ID and search label, and verify that following the link leaves the row expansion and table URL unchanged.

Run both workflows for a combined refresh. A Stage 3 review alone leaves the spec snapshot unchanged. A spec refresh alone leaves the Stage 3 source date unchanged. **Reload data** refreshes MDN data only and must preserve both dates.

## Updating the edition mapping

Apply these rules to `data/edition-mapping.json`. Keep mapping edits focused on verified changes. Leave either JSON file untouched when its entries are already current.

## Sources

Use only these two sources for yearly feature, edition, and compatibility decisions.

1. [TC39 finished proposals](https://github.com/tc39/proposals/blob/HEAD/finished-proposals.md) lists finished proposals and their expected publication years.
2. [MDN Browser Compat Data](https://unpkg.com/@mdn/browser-compat-data/data.json) provides the current `@mdn/browser-compat-data` paths and compatibility records used by the app.

Read the existing mapping to compare entries and preserve formatting. Do not use other references, including individual proposal repositories, to fill gaps in the two sources.

## JSON format

Keep the top-level array and the exact fields below. Use four-space indentation and valid JSON without comments.

| Object | Field | Type |
| --- | --- | --- |
| Edition | `name` | String |
| Edition | `year` | Number |
| Edition | `features` | Array of feature objects |
| Feature | `name` | String |
| Feature | `kind` | String |
| Feature | `description` | String |
| Feature | `paths` | Array of BCD path strings |

Sort editions by descending `year`. Keep feature names readable and stable. Write short, factual, neutral descriptions.

## Mapping rules

1. Compare the existing features with TC39’s finished proposals by edition. Add missing features, correct inaccurate entries, and move features when TC39 changes their expected year.
2. Label candidate editions with `(Candidate)`. An expected publication year alone does not confirm publication. If the year is missing or a status change is uncertain, flag it for manual review.
3. Use existing paths under `javascript` whenever possible. Choose the most specific entry for the syntax, operator, constructor, or method being tracked. Support for a parent API alone cannot establish support for a later change to that API.
4. When a feature exposes multiple public APIs, include the relevant BCD paths for each API.
5. Never invent a feature, edition, status, or path. Omit any unverified mapping and list the item and reason for manual review. Keep review notes outside the JSON.

## Validation

- Run `npm run validate` with Node.js 24 to check the mapping against live MDN data.
- Parse both complete JSON files and check field names, types, edition order, and candidate labels.
- Resolve every path against the downloaded `data.json` and verify that the resulting object has `__compat`. Check every path even if another path for the same feature resolves.
- Run the app locally. Expand Stage 3 and all editions and toggle **Hide unresolved BCD paths** to check for missing rows. A valid path can still lack support data for a particular runtime.
- Verify the snapshot link and both displayed dates, including after **Reload data**. Run the type check, build and deep-link tests described above.
- Review the diff for unrelated changes and formatting churn.

## Output

When returning the mapping in chat, return only the complete updated JSON file content. Omit Markdown fences, explanations, diffs, and review notes.

For repository edits, keep yearly features in `data/edition-mapping.json` and active proposals in `data/stage-3.json`. Summarize the snapshot diff, changes, omissions and validation results in the response or pull request description. Never add review fields to the JSON.
