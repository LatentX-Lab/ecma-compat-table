import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import puppeteer from "puppeteer";
import { createServer } from "vite";

test("table actions round-trip through shared links and browser history", async t => {
    const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const base = "https://example.test/project/preview/branch/";
    const errors: unknown[] = [];
    page.on("pageerror", error => errors.push(error));
    page.setDefaultTimeout(5000);

    // Serve the build under a nested path with grouped APIs, nested MDN entries and differing mobile support.
    const support = {
        chrome: [
            { version_added: "2", version_removed: "5", notes: "obsolete" },
            { version_added: "10" },
            { version_added: "6", version_removed: "9" },
        ],
        chrome_android: { version_added: "20" },
        edge: [{ version_added: "12", version_removed: "18" }, { version_added: "90" }],
        firefox: [{ version_added: "110", version_removed: "120" }, { version_added: "80", version_removed: "99" }],
        firefox_android: { version_added: "125" },
        nodejs: [
            { version_added: "18.0", version_removed: "19.0" },
            { version_added: "20.1", partial_implementation: true },
        ],
    };
    const reference = "https://developer.mozilla.org/docs/Web/JavaScript/Reference";
    const mdn = reference + "/Global_Objects/Set/union";
    const temporal = reference + "/Global_Objects/Temporal";
    const dynamicImport = reference + "/Operators/import";
    const experimental = { experimental: true, standard_track: true };
    const importSupport = {
        chrome: { version_added: "123" }, chrome_android: { version_added: "123" },
        edge: { version_added: "123" },
        safari: { version_added: "17.2" }, safari_ios: { version_added: "17.2" },
        firefox: { version_added: "138" }, firefox_android: { version_added: "138" },
        nodejs: { version_added: false },
    };
    const revisionNode: { version_added: boolean | string } = { version_added: false };
    const revisionSupport = { edge: { version_added: false }, nodejs: revisionNode };
    const fullSupport = { ...importSupport, nodejs: { version_added: "22" } };
    const bcd = { javascript: {
        builtins: {
            Function: { toString: { toString_revision: { __compat: { support: revisionSupport } } } },
            BigInt: {
                __compat: { support },
                abs: { __compat: { support, status: experimental } },
                asIntN: { __compat: { support, status: { experimental: false } } },
                toString: { __compat: { support } },
            },
            // Simulate a mapped feature flagged by a future BCD release.
            Array: { fromAsync: { __compat: { support, status: experimental } } },
            SharedArrayBuffer: { __compat: { support } },
            Atomics: {
                __compat: { support: {
                    edge: { version_added: false },
                    safari: { version_added: "15", notes: "<code>Atomics</code> requires COOP/COEP." },
                    safari_ios: { version_added: "15.1", notes: ["Requires COOP/COEP.", "See <a href='/'>details</a>."] },
                    nodejs: { version_added: "8", partial_implementation: true, notes: "Extra detail." },
                } },
                add: { __compat: { support } },
                Atomic_operations_on_non_shared_buffers: { __compat: { support } },
            },
            Iterator: {
                chunks: { __compat: { support, status: experimental } },
                windows: { __compat: { support } },
            },
            Temporal: {
                __compat: { support, mdn_url: temporal },
                Instant: { __compat: { support, mdn_url: temporal + "/Instant" } },
            },
            Promise: {
                try: { __compat: { support } },
                withResolvers: { __compat: { support: fullSupport } },
                any: { __compat: { support: { ...fullSupport, nodejs: { version_added: "22", partial_implementation: true } } } },
                allSettled: { __compat: { support: { ...fullSupport, edge: { version_added: null } } } },
                finally: { __compat: { support: { ...fullSupport, safari_ios: { version_added: false } } } },
            },
            AggregateError: { __compat: { support: fullSupport } },
            Set: {
                union: { __compat: { support, mdn_url: mdn } },
                intersection: { __compat: { support: {
                    chrome: { version_added: "30" },
                    firefox: { version_added: "50" },
                    firefox_android: { version_added: "60" },
                } } },
            },
        },
        statements: { import: { import_attributes: {
            __compat: { support: importSupport },
            type_css: { __compat: { status: { standard_track: true }, support: {
                chrome: { version_added: "123" }, chrome_android: { version_added: false },
                edge: { version_added: "130" },
                safari: { version_added: false }, safari_ios: { version_added: false },
                firefox: { version_added: "147", partial_implementation: true },
                firefox_android: { version_added: "147" },
                nodejs: { version_added: false },
            } } },
            type_experimental: { __compat: { status: experimental, support: { edge: { version_added: false } } } },
            type_nonstandard: { __compat: { status: { standard_track: false }, support: { edge: { version_added: false } } } },
        } } },
        operators: {
            import: {
                __compat: { support: fullSupport, mdn_url: dynamicImport },
                defer: { __compat: { support, status: experimental, mdn_url: dynamicImport + "/defer", description: "<code>import.defer()</code>" } },
                worker_support: { __compat: { support, description: "Available in workers" } },
            },
            logical_and_assignment: { __compat: { support, description: "<code>x &amp;&amp;= y</code>" } },
            logical_or_assignment: { __compat: { support, description: '<code>x ||= "&lt;fallback&gt;"</code>' } },
        },
    } };
    const requests: URL[] = [];
    let bcdStatus: number | Promise<number> = 200;
    await page.setRequestInterception(true);
    page.on("request", async request => {
        const url = new URL(request.url());
        if (request.resourceType() === "fetch") requests.push(url);
        if (url.hostname === "unpkg.com") {
            return request.respond({
                status: await bcdStatus,
                contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(bcd),
            });
        }
        if (!url.href.startsWith(base) || request.resourceType() === "image") return request.abort();
        const path = url.pathname.slice(new URL(base).pathname.length) || "index.html";
        const contentType = path.endsWith(".mjs") ? "text/javascript" : path.endsWith(".json") ? "application/json"
            : path.endsWith(".css") ? "text/css" : "text/html";
        return request.respond({ contentType, body: await readFile(`_site/${path}`) });
    });

    const param = (key: string) => new URL(page.url()).searchParams.get(key);
    const expanded = () => page.$$eval(".parent-row.expanded", rows => rows.map(row => row.getAttribute("data-toggle-group")));
    const ready = () => page.waitForSelector("#reload:enabled");
    const open = async (url: string) => { await page.goto(url); await ready(); };
    await open(base + "?other=keep#table");
    assert.deepEqual(requests.map(url => url.hostname), ["unpkg.com"]);
    const specDate = () => page.$eval("time#specDate", time => time.textContent);
    const snapshot = await specDate();
    const isoDate = await page.$eval("time#specDate", time => time.getAttribute("datetime")!);
    assert.equal(snapshot, new Date(isoDate).toLocaleDateString("en-US", {
        month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    }));
    assert.match(await page.$eval("a#spec", link => link.href), /^https:\/\/github\.com\/tc39\/ecma262\/tree\/[a-f0-9]{40}$/);
    const stage3Date = () => page.$eval('[data-toggle-group="stage3"] time', time => time.dateTime);
    const sourceDate = await stage3Date();
    assert.match(sourceDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(await page.$eval('[data-toggle-group="stage3"] .meta', label => label.textContent),
        "Source updated " + new Date(sourceDate).toLocaleDateString("en-US", {
            month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
        }));
    assert.equal(await page.$('.parent-row:not([data-toggle-group="stage3"]) time'), null);
    const initial = await expanded();
    assert.equal(initial.length, 1);
    await page.click("#collapseAll");
    assert.equal(param("expanded"), "none");
    await page.click('[data-toggle-group="stage3"] button');
    await page.click('[data-toggle-group="2025"] button');
    assert.equal(param("expanded"), "stage3,2025");
    assert.equal(param("other"), "keep");
    assert.equal(new URL(page.url()).hash, "#table");
    await page.reload();
    await ready();
    assert.equal(await specDate(), snapshot);
    assert.equal(await stage3Date(), sourceDate);
    assert.deepEqual(await expanded(), ["stage3", "2025"]);
    assert.equal(await page.$eval(".sub-feature td", cell => cell.textContent.trim()), "10 / 20");

    const versions = (row: string) => page.$$eval(row + " .version", cells =>
        cells.map(cell => [cell.textContent.trim(), cell.querySelector("i")?.getAttribute("aria-label")]));
    assert.deepEqual(await versions('[data-toggle-group="2025"] + tr'), [
        ["10 / 20", "supported"], ["90", "supported"], ["Unknown", "unknown"],
        ["No since 120 / 125", "unsupported"], ["20.1", "partial"],
    ]);

    await page.click("#expandAll");
    assert.equal(param("expanded"), "all");
    await page.keyboard.press("/");
    assert.equal(param("focus"), "search");
    await page.type("#filter", "Promise");
    assert.equal(param("q"), "Promise");
    await page.goBack();
    assert.equal(await page.$eval("input#filter", input => input.value), "");
    assert.equal(param("expanded"), "all");
    await page.goForward();
    assert.equal(await page.$eval("input#filter", input => input.value), "Promise");
    await page.click("#collapseAll");
    await page.reload();
    await ready();
    assert.deepEqual(await expanded(), []);
    await page.click("#expandAll");

    await page.click("#options summary");
    await page.click("#showMobile");
    await page.click("#hideUnknown");
    assert.equal(param("panel"), "view");
    assert.equal(param("mobile"), "0");
    assert.equal(param("hideUnknown"), "0");
    await page.reload();
    await ready();
    assert.ok(await page.$("#options[open]"));
    assert.ok(await page.$("#showMobile:not(:checked)"));
    assert.ok(await page.$("#hideUnknown:not(:checked)"));
    assert.ok((await page.$$(".sub-feature")).length > 1);
    assert.equal(await page.$eval('[data-toggle-group="2025"] + tr td', cell => cell.textContent.trim()), "10");
    await page.click("#sources");
    assert.equal(param("panel"), "sources");
    await page.goBack();
    assert.ok(await page.$("#options[open]"));
    assert.equal(await page.$("#methodology[open]"), null);
    await page.goForward();
    await page.waitForSelector("#methodology[open]");
    await page.reload();
    await ready();
    assert.ok(await page.$("#methodology[open]"));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !location.search.includes("panel="));
    assert.equal(param("q"), "Promise");

    for (const menuOpen of [false, true]) {
        if (menuOpen) {
            await page.click("#options summary");
            await page.waitForFunction(() => location.search.includes("panel=view"));
        }
        const url = page.url();
        const length = await page.evaluate(() => history.length);
        const before = requests.length;
        await page.click("#reload");
        await ready();
        assert.equal(await specDate(), snapshot);
        assert.equal(requests.length, before + 1);
        assert.ok(requests.at(-1)?.searchParams.has("t"));
        assert.equal(page.url(), url);
        assert.equal(await page.evaluate(() => history.length), length);
    }
    await open(base + "?q=Promise&reload=1");
    assert.equal(requests.at(-1)?.searchParams.has("t"), false);
    const count = requests.length;
    await page.click("#collapseAll");
    await page.goBack();
    assert.equal(requests.length, count);

    await open(base + "?expanded=bad&mobile=bad&panel=bad&hideSupported=bad");
    assert.deepEqual(await expanded(), initial);
    assert.ok(await page.$("#showMobile:checked"));
    assert.ok(await page.$("#hideSupported:not(:checked)"));
    await open(base + "?focus=search");
    assert.ok(await page.$("#filter:focus"));
    await page.type("#filter", "a+b & Ω");
    await page.reload();
    await ready();
    assert.equal(await page.$eval("input#filter", input => input.value), "a+b & Ω");

    await t.test("Hide fully supported rows follows visible runtimes, shared links and history", async () => {
        await open(base + "?q=Promise&panel=view&other=keep#table");
        const names = () => page.$$eval(".sub-feature .name", cells => cells.map(cell => cell.textContent));
        const matches = ["Promise.try()", "Promise.any()", "Promise.allSettled()", "Promise.prototype.finally()"];
        assert.ok((await names()).includes("Promise.withResolvers()"));
        await page.click("#hideSupported");
        assert.equal(param("hideSupported"), "1");
        assert.equal(param("other"), "keep");
        assert.equal(new URL(page.url()).hash, "#table");
        assert.deepEqual(await names(), matches);
        assert.equal(await page.$eval("#status", el => el.textContent), "4 groups · 4 features");
        assert.deepEqual(await page.$$eval(".compat-item .name", rows => rows.map(row => row.textContent)), ["Promise.any"]);
        assert.match(await page.$eval("[data-toggle-feature] .meta", el => el.textContent), /1 matching item$/);
        await page.goBack();
        assert.ok(await page.$("#hideSupported:not(:checked)"));
        assert.ok((await names()).includes("Promise.withResolvers()"));
        await page.goForward();
        assert.deepEqual(await names(), matches);
        await page.reload();
        await ready();
        assert.ok(await page.$("#hideSupported:checked"));
        assert.deepEqual(await names(), matches);
        await page.click("#showMobile");
        const url = page.url();
        await page.click("#reload");
        await ready();
        assert.equal(page.url(), url);
        assert.deepEqual(await names(), matches.slice(0, -1));
        await page.click("#hideSupported");
        assert.equal(param("hideSupported"), null);
        assert.ok((await names()).includes("Promise.withResolvers()"));
    });

    await t.test("support filtering keeps matching details and all top-level groups without a search", async () => {
        await open(base + "?hideSupported=1&q=workers");
        assert.ok(await page.$('[data-toggle-feature="operators.import"].expanded'));
        assert.deepEqual(await page.$$eval(".compat-item .name", rows => rows.map(row => row.textContent)), ["Available in workers"]);
        await open(base + "?hideSupported=1&q=AggregateError");
        assert.ok(await page.$("#versions .empty"));
        await open(base + "?expanded=all");
        const groups = () => page.$$eval(".parent-row", rows => rows.map(row => row.getAttribute("data-toggle-group")));
        const allGroups = await groups();
        const edition = '[data-toggle-group="2024"]';
        const summary = await versions(edition);
        assert.ok(await page.$(edition + " + .sub-feature"));
        await open(base + "?hideSupported=1&expanded=all");
        assert.deepEqual(await groups(), allGroups);
        assert.equal(await page.$(edition + " + .sub-feature"), null);
        assert.equal(await page.$eval(edition + " .count", el => el.textContent), "0 features");
        assert.deepEqual(await versions(edition), summary);
        assert.equal(await page.$(edition + " button"), null);
        assert.equal(await page.$(edition + ".expanded"), null);
        const filteredUrl = page.url();
        await page.click(edition + " td");
        assert.equal(page.url(), filteredUrl);
        await page.click("#options summary");
        await page.click("#hideSupported");
        assert.ok(await page.$(edition + ' button[aria-expanded="true"]'));
        assert.ok(await page.$(edition + " + .sub-feature"));
    });

    await t.test("bulk expansion waits for data on initial load, reload and retry", async () => {
        for (const initialLoad of [true, false]) {
            const response = Promise.withResolvers<number>();
            bcdStatus = response.promise;
            try {
                if (initialLoad) await page.goto(base);
                else await page.click("#reload");
                await page.waitForSelector("#reload:disabled");
                assert.ok(await page.$("#expandAll:disabled"));
                assert.ok(await page.$("#collapseAll:disabled"));
                await page.click("#expandAll");
                assert.equal(page.url(), base);
            } finally {
                response.resolve(initialLoad ? 200 : 503);
                bcdStatus = 200;
            }
            await ready();
        }
        assert.ok(await page.$(".error"));
        assert.ok(await page.$("#expandAll:disabled"));
        assert.ok(await page.$("#collapseAll:disabled"));
        await page.click("#reload");
        await ready();
        await page.click("#expandAll");
        assert.equal(param("features"), "all");
        assert.ok(await page.$(".compat-item"));
        await page.click("#collapseAll");
        assert.equal(param("expanded"), "none");
    });

    await t.test("search highlights literal operators without changing label text", async () => {
        for (const query of ["&", "&&=", "<fallback>", '"']) {
            await open(base + "?q=" + encodeURIComponent(query));
            assert.deepEqual(await page.$$eval(".compat-item .name", cells => cells.map(el => el.textContent)),
                ["x &&= y", 'x ||= "<fallback>"']);
            assert.deepEqual(await page.$$eval(".compat-item mark", marks => marks.map(el => el.textContent)),
                query.length === 1 ? [query, query] : [query]);
        }
    });

    await t.test("Back leaves shortcut search and restores the table scroll position", async () => {
        const url = base + "?expanded=all&features=all";
        await open(url);
        const top = await page.evaluate(() => {
            scrollTo(0, document.body.scrollHeight);
            return scrollY;
        });
        assert.ok(top > 0);
        await page.keyboard.press("/");
        assert.ok(await page.$("#filter:focus"));
        assert.ok(await page.evaluate(() => scrollY) < top);
        await page.goBack();
        assert.equal(page.url(), url);
        assert.equal(await page.$("#filter:focus"), null);
        await page.waitForFunction(y => scrollY === y, {}, top);
        await page.goForward();
        assert.ok(await page.$("#filter:focus"));
        await page.goBack();
        await page.keyboard.press("/");
        assert.equal(param("focus"), "search");
        assert.equal(param("q"), null);
        await page.keyboard.press("/");
        assert.equal(param("q"), "/");
    });

    await t.test("ES2017 keeps Atomics methods but excludes ES2021 non-shared buffer operations", async () => {
        await open(base + "?expanded=2017&features=builtins.SharedArrayBuffer");
        assert.ok(await page.$('[title="javascript.builtins.Atomics.add"]'));
        assert.equal(await page.$('[title="javascript.builtins.Atomics.Atomic_operations_on_non_shared_buffers"]'), null);
    });

    await t.test("Atomics shows versions and partial support without MDN notes", async () => {
        await open(base + "?expanded=2017&features=builtins.SharedArrayBuffer");
        const row = '.compat-item:has([title="javascript.builtins.Atomics"])';
        assert.deepEqual(await page.$$eval(row + " td", cells => cells.map(cell => cell.textContent.trim())),
            ["Unknown", "No", "15 / 15.1", "Unknown", "8"]);
        const states = await versions(row);
        assert.deepEqual(states[1], ["No", "unsupported"]);
        assert.deepEqual(states[4], ["8", "partial"]);
    });

    await t.test("ES2019 uses Node 12 for the toString revision until BCD supplies a version", async () => {
        await open(base + "?q=Function.prototype.toString+revision");
        const feature = await versions(".sub-feature");
        assert.deepEqual(feature[1], ["No", "unsupported"]);
        assert.deepEqual(feature[4], ["12.0.0", "supported"]);
        assert.deepEqual((await versions('[data-toggle-group="2019"]'))[4], ["12.0.0", "supported"]);

        revisionNode.version_added = "11.0.0";
        await page.click("#reload");
        await ready();
        assert.deepEqual((await versions(".sub-feature"))[4], ["11.0.0", "supported"]);
        revisionNode.version_added = false;
    });

    await t.test("child matches expand even when the feature or edition also matches", async () => {
        const toggle = '[data-toggle-feature="builtins.Set.union"] button';
        const isOpen = () => page.$eval(toggle, button => button.getAttribute("aria-expanded") === "true");
        await open(base);
        await page.type("#filter", "Set");
        assert.ok(await isOpen());
        assert.equal(param("features"), null);
        await page.click(toggle);
        assert.equal(param("features"), "none");
        await page.goBack();
        assert.ok(await isOpen());
        await page.goForward();
        assert.equal(await isOpen(), false);

        await open(base + "?q=s"); // Matches ES2025, New Set methods and Set.union.
        assert.ok(await isOpen());
        await page.reload();
        await ready();
        assert.ok(await isOpen());
        await open(base + "?q=New+Set+methods");
        assert.equal(await isOpen(), false);
    });

    await t.test("the Stage 3 source link leaves the table intact and its date survives refresh", async () => {
        await open(base + "?q=Stage+3");
        const url = page.url();
        const link = '[data-toggle-group="stage3"] a.feature-link';
        assert.deepEqual(await page.$eval(link, anchor => {
            // Exercise the row click handler without opening an external page.
            anchor.addEventListener("click", event => event.preventDefault(), { once: true });
            return [anchor.textContent, anchor.getAttribute("href"), anchor.getAttribute("target")];
        }), ["Stage 3", "https://github.com/tc39/proposals#stage-3", "_blank"]);
        await page.click(link);
        assert.equal(page.url(), url);
        assert.deepEqual(await expanded(), ["stage3"]);
        await page.click("#reload");
        await ready();
        assert.equal(await stage3Date(), sourceDate);
        assert.equal(await specDate(), snapshot);
    });

    await t.test("published editions exclude experimental features and details, even with unresolved paths shown", async () => {
        await open(base + "?q=BigInt&features=all");
        assert.deepEqual(await page.$$eval(".compat-item .name", cells => cells.map(el => el.textContent)),
            ["BigInt", "BigInt.asIntN", "BigInt.toString"]);
        for (const query of ["BigInt.abs", "Array.fromAsync"]) {
            await open(base + "?hideUnknown=0&q=" + query);
            assert.ok(await page.$("#versions .empty"));
        }
        await open(base + "?q=import.defer");
        assert.deepEqual(await expanded(), ["stage3"]);
        assert.equal(await page.$eval(".sub-feature .name", el => el.textContent), "Deferring Module Evaluation");
    });

    await t.test("standard module types affect import support independently for desktop and mobile", async () => {
        const feature = '[data-toggle-feature="statements.import.import_attributes"]';
        const edition = '[data-toggle-group="2025"]';
        await open(base + "?q=Import+attributes&features=all");
        assert.deepEqual(await versions(feature), [
            ["123", "partial"], ["123", "supported"], ["17.2", "partial"],
            ["138", "partial"], ["No", "unsupported"],
        ]);
        assert.deepEqual((await versions(edition))[2], ["17.2", "partial"]);
        assert.deepEqual((await versions(feature + " + tr"))[2], ["17.2", "supported"]);
        const css = '.compat-item:has([title="javascript.statements.import.import_attributes.type_css"])';
        assert.deepEqual((await versions(css))[2], ["No", "unsupported"]);
        await page.click("#options summary");
        await page.click("#showMobile");
        assert.deepEqual((await versions(feature))[0], ["123", "supported"]);
        assert.deepEqual((await versions(edition))[0], ["123", "supported"]);
    });

    await t.test("short group names keep individual methods searchable", async () => {
        for (const query of ["Iterator.prototype.chunks()", "windows()"]) {
            await open(base + "?q=" + encodeURIComponent(query));
            const row = '[data-toggle-feature="builtins.Iterator.chunks"]';
            assert.equal(await page.$eval(row + " .name", el => el.textContent), "Iterator API");
            assert.equal(await page.$eval(row + " .meta", el => el.textContent), "2 items");
            assert.deepEqual(await page.$$eval(".compat-item .name", cells => cells.map(el => el.textContent)),
                ["Iterator.chunks", "Iterator.windows"]);
        }
    });

    await t.test("group names link only to overview pages", async () => {
        await open(base + "?expanded=all&features=all");
        const href = (selector: string) => page.$eval(selector, row => row.querySelector("a")?.getAttribute("href"));
        assert.equal(await href('[data-toggle-feature="builtins.Set.union"]'), undefined);
        assert.equal(await href('[data-toggle-feature="builtins.Set.union"] + .compat-item'), mdn);
        assert.equal(await href('[data-toggle-feature="builtins.Temporal"]'), temporal);
        assert.equal(await href('[data-toggle-feature="builtins.Temporal"] + tr + tr'), temporal + "/Instant");
        assert.equal(await href('[data-toggle-feature="operators.import"]'), dynamicImport);
        // Only import.defer() resolves for the Stage 3 group. Its URL still belongs to the item.
        assert.equal(await href('[data-toggle-group="stage3"] + .sub-feature'), undefined);
    });

    await open(base + "?expanded=2025#table");
    const toggle = '[data-toggle-feature="builtins.Set.union"] button';
    const items = () => page.$$eval(".compat-item th", rows => rows.map(row => row.textContent.trim()));
    assert.equal(await page.$('[data-toggle-group="2025"] + tr button'), null);
    assert.equal(await page.$eval(toggle, button => button.getAttribute("aria-expanded")), "false");
    assert.deepEqual(await items(), []);
    await page.focus(toggle);
    await page.keyboard.press("Enter");
    assert.equal(param("features"), "builtins.Set.union");
    assert.ok(await page.$(toggle + ':focus[aria-expanded="true"]'));
    assert.deepEqual(await items(), ["Set.union", "Set.intersection"]);
    // Firefox 120 removed union. It must not inflate intersection's minimum of 50.
    assert.deepEqual((await versions('[data-toggle-feature="builtins.Set.union"]'))[3], ["50 / 125", "unsupported"]);
    assert.equal(await page.$eval(".compat-item td", cell => cell.textContent.trim()), "10 / 20");
    assert.equal(await page.$eval(".compat-item a", a => a.getAttribute("href")), mdn);
    assert.equal(await page.$eval(".compat-item + .compat-item td", td => td.textContent.trim()), "30 / Unknown");
    await page.reload();
    await ready();
    assert.equal((await items()).length, 2);
    await page.click(toggle);
    assert.deepEqual(await items(), []);
    await page.goBack();
    assert.equal((await items()).length, 2);
    await page.goForward();
    assert.deepEqual(await items(), []);
    await open(base + "?q=workers");
    assert.deepEqual(await items(), ["operators.import", "Available in workers"]);
    await page.click("[data-toggle-feature] button");
    assert.equal(param("features"), "none");
    await page.reload();
    await ready();
    assert.deepEqual(await items(), []);
    await page.click("#expandAll");
    assert.equal(param("features"), "all");
    await page.click("#collapseAll");
    assert.deepEqual(await items(), []);

    await t.test("Stage 3, years and expanded features stick only while their children scroll", async () => {
        const toggle = '[data-toggle-feature="builtins.Iterator.chunks"]';
        for (const width of [1280, 390]) {
            await page.setViewport({ width, height: 600 });
            await open(base + "?expanded=all&features=all&hideUnknown=0");
            const positions = await page.evaluate(async selector => {
                const header = document.querySelector("thead th")!;
                const stage = document.querySelector('[data-toggle-group="stage3"]')!;
                const feature = document.querySelector(selector)!;
                const year = feature.closest("tbody")!.rows[0];
                const rect = (element: Element) => element.getBoundingClientRect();
                document.querySelector("#versions")!.scrollLeft = 120;
                const scroll = async (y: number) => {
                    window.scrollTo(0, y);
                    await new Promise(requestAnimationFrame);
                };
                const stageY = rect(stage).top - rect(header).height + 20;
                const featureY = rect(feature).top - rect(header).height - rect(year).height + 20;
                await scroll(stageY);
                const stageGap = rect(stage).top - rect(header).bottom;
                await scroll(featureY);
                const pinned = {
                    stageGap,
                    stageGone: rect(stage).bottom <= rect(header).bottom,
                    headerTop: rect(header).top,
                    yearGap: rect(year).top - rect(header).bottom,
                    featureGap: rect(feature).top - rect(year).bottom,
                    leftGap: rect(feature.querySelector("th")!).left - rect(header).left,
                };
                const next = document.querySelector(selector + " ~ .sub-feature")!;
                await scroll(scrollY + rect(next).top - rect(year).bottom + 20);
                const featureGone = rect(feature).bottom <= rect(year).bottom;
                await scroll(featureY);
                return { ...pinned, featureGone, featureTop: rect(feature).top };
            }, toggle);
            const { featureTop, ...alignment } = positions;
            assert.deepEqual(alignment, {
                stageGap: 0, stageGone: true, headerTop: 0, yearGap: 0, featureGap: 0, leftGap: 0, featureGone: true,
            });
            await page.click(toggle + " button");
            assert.equal(await page.$eval(toggle + " button", button => button.getAttribute("aria-expanded")), "false");
            assert.ok(Math.abs(await page.$eval(toggle, row => row.getBoundingClientRect().top) - featureTop) < 1);
        }
        await page.setViewport({ width: 800, height: 600 });
    });

    await t.test("phone swipes keep labels visible and Sources stays inside the viewport", async t => {
        const original = page.viewport()!;
        t.after(async () => { await page.setViewport(original); });
        for (const width of [320, 375, 430]) {
            await page.setViewport({ width, height: 812, isMobile: true, hasTouch: true });
            await open(base + "?panel=sources");
            const fits = () => page.$eval("dialog", dialog => {
                const rect = dialog.getBoundingClientRect();
                const close = dialog.querySelector("button")!.getBoundingClientRect();
                const view = visualViewport!;
                return rect.left >= 0 && rect.right <= view.width && rect.top >= 0 && rect.bottom <= view.height
                    && close.right <= view.width && close.bottom <= view.height && dialog.scrollWidth <= dialog.clientWidth;
            });
            assert.ok(await fits(), `Shared Sources dialog fits at ${width}px`);
            await page.tap("dialog button");
            await page.waitForFunction(() => !location.search.includes("panel="));
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
            await page.tap("#sources");
            assert.ok(await fits(), `Tapped Sources dialog fits at ${width}px`);
            await page.tap("dialog button");
            await page.waitForFunction(() => !location.search.includes("panel="));
        }

        await page.touchscreen.touchStart(390, 620);
        for (let x = 360; x >= 30; x -= 30) await page.touchscreen.touchMove(x, 620);
        await page.touchscreen.touchEnd();
        await page.waitForFunction(() => document.querySelector("#versions")!.scrollLeft > 0);
        assert.equal(await page.evaluate(() => visualViewport!.pageLeft), 0);
        const aligned = await page.$eval("#versions", region => {
            region.scrollLeft = region.scrollWidth;
            const { left, right } = region.getBoundingClientRect();
            const labels = Array.from(region.querySelectorAll("th:first-child"));
            const last = region.querySelector("thead th:last-child")!.getBoundingClientRect();
            return labels.every(label => Math.abs(label.getBoundingClientRect().left - left) < 1)
                && Math.abs(last.left - labels[0].getBoundingClientRect().right) < 1 && last.right <= right + 1;
        });
        assert.ok(aligned, "Node.js and the pinned labels fit together");
        await page.focus("#versions");
        await page.keyboard.press("ArrowLeft");
        await page.waitForFunction(() => {
            const region = document.querySelector("#versions")!;
            return region.scrollLeft < region.scrollWidth - region.clientWidth;
        });
    });

    await t.test("Vite saves exactly one preference per manual theme toggle", async t => {
        const server = await createServer({ server: { host: "127.0.0.1", port: 0, hmr: false, watch: null } });
        t.after(() => server.close());
        await server.listen();
        const dev = await browser.newPage();
        t.after(() => dev.close());
        dev.setDefaultTimeout(5000);
        const url = server.resolvedUrls!.local[0];
        await dev.setRequestInterception(true);
        dev.on("request", request => request.url().startsWith(url) ? request.continue() : request.abort());
        await dev.evaluateOnNewDocument(() => {
            const writes: string[] = [];
            Object.assign(window, { themeWrites: writes });
            const setItem = Storage.prototype.setItem;
            Storage.prototype.setItem = function (key, value) {
                if (this === localStorage && key === "ecma-compat-table.theme") writes.push(value);
                setItem.call(this, key, value);
            };
        });
        const writes = () => dev.evaluate(() => Reflect.get(window, "themeWrites"));
        await dev.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
        await dev.goto(url);
        await dev.waitForSelector('html[data-theme="light"]');
        await dev.$eval("button#darkTheme", button => button.click());
        assert.deepEqual(await writes(), []);
        await dev.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
        await dev.waitForSelector('html[data-theme="dark"]');
        assert.deepEqual(await writes(), []);
        await dev.click("#darkTheme");
        assert.deepEqual(await writes(), ["light"]);
        assert.ok(await dev.$('html[data-theme="light"]'));
        await dev.keyboard.press("Space");
        assert.deepEqual(await writes(), ["light", "dark"]);
        await dev.reload();
        assert.deepEqual(await writes(), []);
    });

    await t.test("theme follows the system until overridden and stays out of links and history", async () => {
        const system = (value: "dark" | "light") => page.emulateMediaFeatures([{ name: "prefers-color-scheme", value }]);
        const table = base + "?other=keep#table";
        const checkTheme = async (theme: "light" | "dark") => {
            assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), theme);
            const button = "header #sources + button#darkTheme";
            assert.equal(await page.$eval(button, el => el.getAttribute("aria-pressed")), String(theme === "dark"));
            const icon = theme === "dark" ? ".sun" : ".moon";
            assert.ok(await page.$eval(button + " " + icon, el => el.getBoundingClientRect().width > 0));
        };
        await system("dark");
        await open(table);
        await checkTheme("dark");
        await system("light");
        await page.waitForSelector('#darkTheme[aria-pressed="false"]');
        await checkTheme("light");
        const historyInfo = () => page.evaluate(() => ({ length: history.length, state: history.state }));
        const initialHistory = await historyInfo();
        await page.focus("#darkTheme");
        await page.keyboard.press("Space");
        await checkTheme("dark");
        assert.equal(page.url(), table);
        assert.deepEqual(await historyInfo(), initialHistory);
        await page.reload();
        await ready();
        await checkTheme("dark");

        await open(base + "?theme=light");
        await checkTheme("dark");
        await page.click("#options summary");
        await page.waitForFunction(() => location.search.includes("panel=view"));
        assert.equal(param("theme"), null);
        const menuUrl = page.url();
        const menuHistory = await historyInfo();
        await page.click("#darkTheme");
        await checkTheme("light");
        assert.ok(await page.$("#options[open]"));
        assert.equal(page.url(), menuUrl);
        assert.deepEqual(await historyInfo(), menuHistory);
        await page.goBack();
        await checkTheme("light");
        await page.goForward();
        await checkTheme("light");
        await system("dark");
        await open(base + "?theme=dark");
        await checkTheme("light");

        await page.evaluate(() => localStorage.setItem("ecma-compat-table.theme", "invalid"));
        await open(table);
        await checkTheme("dark");
        await page.evaluate(() => {
            Storage.prototype.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); };
        });
        await page.click("#darkTheme");
        await checkTheme("light");

        await page.evaluateOnNewDocument(() => {
            Object.defineProperty(window, "localStorage", {
                get() { throw new DOMException("Blocked", "SecurityError"); },
            });
        });
        await page.reload();
        await ready();
        for (const width of [320, 375, 390, 1280]) {
            await page.setViewport({ width, height: 800 });
            assert.ok(await page.$eval("header nav", nav => nav.scrollWidth <= nav.clientWidth), `Header fits at ${width}px`);
        }
        await checkTheme("dark");
        await page.click("#darkTheme");
        await checkTheme("light");
        await page.reload();
        await ready();
        await checkTheme("dark");
        await page.evaluateOnNewDocument(() => {
            Object.defineProperty(window, "matchMedia", { value: undefined });
        });
        await page.reload();
        await ready();
        await checkTheme("light");
        await page.click("#darkTheme");
        await checkTheme("dark");
    });
    assert.deepEqual(errors, []);
});
