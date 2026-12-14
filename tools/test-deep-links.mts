import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import puppeteer from "puppeteer";

test("table actions round-trip through shared links and browser history", async t => {
    const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const base = "https://example.test/project/preview/branch/";
    const errors: unknown[] = [];
    page.on("pageerror", error => errors.push(error));
    page.setDefaultTimeout(5000);

    // Serve the build under a nested path with grouped APIs, nested MDN entries and differing mobile support.
    const support = { chrome: { version_added: "10" }, chrome_android: { version_added: "20" } };
    const mdn = "https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Set/union";
    const bcd = { javascript: {
        builtins: {
            Promise: { try: { __compat: { support } } },
            Set: {
                union: { __compat: { support, mdn_url: mdn } },
                intersection: { __compat: { support: { chrome: { version_added: "30" } } } },
            },
        },
        operators: { import: {
            __compat: { support },
            defer: { __compat: { support, description: "<code>import.defer()</code>" } },
        } },
    } };
    const requests: URL[] = [];
    await page.setRequestInterception(true);
    page.on("request", async request => {
        const url = new URL(request.url());
        if (url.hostname === "unpkg.com") {
            requests.push(url);
            return request.respond({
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
    assert.deepEqual(await expanded(), ["stage3", "2025"]);
    assert.equal(await page.$eval(".sub-feature td", cell => cell.textContent.trim()), "10 / 20");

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

    await open(base + "?expanded=bad&mobile=bad&panel=bad");
    assert.deepEqual(await expanded(), initial);
    assert.ok(await page.$("#showMobile:checked"));
    await open(base + "?focus=search");
    assert.ok(await page.$("#filter:focus"));
    await page.type("#filter", "a+b & Ω");
    await page.reload();
    await ready();
    assert.equal(await page.$eval("input#filter", input => input.value), "a+b & Ω");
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
    await open(base + "?q=import.defer");
    assert.deepEqual(await items(), ["operators.import", "import.defer()"]);
    await page.click("[data-toggle-feature] button");
    assert.equal(param("features"), "none");
    await page.reload();
    await ready();
    assert.deepEqual(await items(), []);
    await page.click("#expandAll");
    assert.equal(param("features"), "all");
    await page.click("#collapseAll");
    assert.deepEqual(await items(), []);
    assert.deepEqual(errors, []);
});
