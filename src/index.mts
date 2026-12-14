import editions from '../data/edition-mapping.json' with { type: "json" };
import stage3 from '../data/stage-3.json' with { type: "json" };

const stage3Group = { id: "stage3", name: "Stage 3", features: stage3 };
const groups = [stage3Group, ...editions.map(edition => ({ ...edition, id: String(edition.year) }))];
const groupIds = groups.map(group => group.id);
const latestEditionId = String(editions[0].year);
const BCD_URL = "https://unpkg.com/@mdn/browser-compat-data/data.json";
const EDGE_CHROMIUM_VERSION = "79";

type Edition = typeof editions[number];
type Feature = Edition["features"][number];
type ResolvedEdition = { id: string; name: string; features: ReturnType<typeof resolveFeature>[] };

interface SupportEntry {
    version_added: string | boolean | null;
    version_removed?: string | boolean;
    partial_implementation?: boolean;
    notes?: string | string[];
    flags?: unknown[];
    prefix?: string;
    alternative_name?: string;
}

type Support = SupportEntry | SupportEntry[];
interface Compatibility {
    mdn_url?: string;
    support: Record<string, Support | undefined>;
}

interface BcdData {
    javascript: unknown;
    __meta?: { version?: string };
}

interface Summary {
    state: "unknown" | "unsupported" | "partial" | "supported";
    text: string;
    notes: string;
    numericParts?: number[];
    tooltip?: string;
    parts?: BrowserSummary[];
}
type BrowserSummary = Summary & { browserId: string };

interface Column {
    id: string;
    label: string;
    browserIds: string[];
}

const columns: Column[] = [
    { id: "chrome", label: "Chrome", browserIds: ["chrome", "chrome_android"] },
    { id: "edge", label: "Edge", browserIds: ["edge"] },
    { id: "safari", label: "Safari", browserIds: ["safari", "safari_ios"] },
    { id: "firefox", label: "Firefox", browserIds: ["firefox", "firefox_android"] },
    { id: "nodejs", label: "Node.js", browserIds: ["nodejs"] },
];
const app = document.querySelector<HTMLDivElement>("#versions")!;
const filter = document.querySelector<HTMLInputElement>("#filter")!;
const hideUnknown = document.querySelector<HTMLInputElement>("#hideUnknown")!;
const showMobile = document.querySelector<HTMLInputElement>("#showMobile")!;
const reload = document.querySelector<HTMLButtonElement>("#reload")!;
const expandAll = document.querySelector<HTMLButtonElement>("#expandAll")!;
const collapseAll = document.querySelector<HTMLButtonElement>("#collapseAll")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;
const options = document.querySelector<HTMLDetailsElement>("#options")!;
const methodology = document.querySelector<HTMLDialogElement>("#methodology")!;
const specDate = document.querySelector<HTMLElement>("#specDate")!;
const bcdVersion = document.querySelector<HTMLSpanElement>("#bcdVersion")!;

let resolvedEditions: ResolvedEdition[] = [];
let expandedGroups = new Set<string>();
let editingSearch = false;
let rowPointerDown: { x: number; y: number } | null = null;

function restoreView() {
    const params = new URLSearchParams(location.search);
    editingSearch = false;
    const query = params.get("q") ?? "";
    if (filter.value !== query) app.scrollTop = 0;
    filter.value = query;
    showMobile.checked = params.get("mobile") !== "0";
    hideUnknown.checked = params.get("hideUnknown") !== "0";

    const expanded = params.get("expanded");
    const ids = expanded?.split(",").filter(id => groupIds.includes(id)) ?? [];
    if (expanded === "none") expandedGroups.clear();
    else if (expanded === "all") expandedGroups = new Set(groupIds);
    else if (ids.length) expandedGroups = new Set(ids);
    else expandedGroups = new Set(query.trim() ? groupIds : [latestEditionId]);

    const panel = params.get("panel");
    options.open = panel === "view";
    if (panel === "sources" && !methodology.open) methodology.showModal();
    if (panel !== "sources" && methodology.open) methodology.close();
    if (!panel && params.get("focus") === "search") filter.focus();
    render();
}

function saveView(action: "search" | "focus" | "reload" | "change" = "change") {
    const url = new URL(location.href);
    const params = url.searchParams;
    function set(key: string, value: string) {
        if (value) params.set(key, value);
        else params.delete(key);
    }

    const ids = groupIds.filter(id => expandedGroups.has(id));
    const expanded = ids.length === groupIds.length ? "all" : ids.join(",") || "none";
    const defaultExpanded = filter.value.trim() ? "all" : latestEditionId;
    set("q", filter.value);
    set("expanded", expanded === defaultExpanded ? "" : expanded);
    set("mobile", showMobile.checked ? "" : "0");
    set("hideUnknown", hideUnknown.checked ? "" : "0");
    set("panel", methodology.open ? "sources" : options.open ? "view" : "");
    set("focus", action === "focus" ? "search" : "");
    set("reload", action === "reload" ? "1" : "");

    if (url.href === location.href) return;
    if (action === "reload" || (action === "search" && editingSearch)) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
    editingSearch = action === "search" || action === "focus";
}

function updateTable() {
    saveView();
    render();
}

window.addEventListener("popstate", restoreView);
document.querySelector<HTMLButtonElement>("#sources")!.addEventListener("click", () => {
    methodology.showModal();
    saveView();
});
// Native toggle and close events can arrive after a history restoration.
options.addEventListener("toggle", () => {
    if (options.open !== (new URLSearchParams(location.search).get("panel") === "view")) saveView();
});
methodology.addEventListener("close", () => {
    if (!methodology.open && new URLSearchParams(location.search).get("panel") === "sources") saveView();
});
document.addEventListener("click", event => {
    if (event.target instanceof Node && !options.contains(event.target)) options.open = false;
}, { capture: true });
document.addEventListener("keydown", event => {
    if (methodology.open) return;
    if (event.key === "Escape" && options.open) {
        options.open = false;
        options.querySelector("summary")?.focus();
    }
    if (event.key === "/" && event.target !== filter && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        options.open = false;
        filter.focus();
        saveView("focus");
    }
});
reload.addEventListener("click", () => {
    saveView("reload");
    load(true);
});
filter.addEventListener("blur", () => { editingSearch = false; });
filter.addEventListener("input", () => {
    app.scrollTop = 0;
    if (filter.value.trim()) expandedGroups = new Set(groupIds);
    saveView("search");
    render();
});
hideUnknown.addEventListener("change", updateTable);
showMobile.addEventListener("change", updateTable);
expandAll.addEventListener("click", () => { expandedGroups = new Set(groupIds); updateTable(); });
collapseAll.addEventListener("click", () => { expandedGroups.clear(); updateTable(); });
app.addEventListener("pointerdown", event => {
    const row = getParentRow(event);
    rowPointerDown = row ? { x: event.clientX, y: event.clientY } : null;
});
app.addEventListener("click", event => {
    const row = getParentRow(event);
    if (!row) return;
    if (event.detail && isSelectingText(event)) return;

    const group = row.dataset.toggleGroup!;
    toggleGroup(group);
    app.querySelector<HTMLButtonElement>(`[data-toggle-group="${CSS.escape(group)}"] button`)?.focus({ preventScroll: true });
});

restoreView();
// Only a fresh navigation or an explicit click should force a network refresh.
load(new URLSearchParams(location.search).get("reload") === "1");

async function loadSpecDate(cache: RequestCache) {
    specDate.textContent = "Loading…";
    try {
        // Use the date printed by TC39. HTTP Last-Modified can reflect a site rebuild.
        const res = await fetch(document.querySelector<HTMLAnchorElement>("#spec")!.href, { cache, signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error(res.statusText);
        const html = await res.text();
        const heading = html.match(/<h1\b[^>]*>\s*Draft ECMA-262\s*\/\s*([A-Za-z]+ \d{1,2}, \d{4})\s*<\/h1>/i);
        if (!heading) throw new Error("Missing ECMA-262 draft date");
        const [month, day, year] = heading[1].split(/,? /);
        const months = ["January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December"];
        const date = new Date(Date.UTC(Number(year), months.indexOf(month), Number(day)));
        const format: Intl.DateTimeFormatOptions = { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" };
        if (date.toLocaleDateString("en-US", format) !== heading[1]) throw new Error("Invalid draft date");
        specDate.textContent = date.toLocaleDateString("en-US", { ...format, month: "short" });
    } catch {
        specDate.textContent = "Date unavailable";
    }
}

async function load(force: boolean) {
    const cache = force ? "reload" : "default";
    const specRequest = loadSpecDate(cache);
    reload.disabled = true;
    status.textContent = force ? "Reloading compatibility data…" : "Loading compatibility data…";
    app.replaceChildren();
    resolvedEditions = [];
    bcdVersion.textContent = "";

    try {
        const url = force ? `${BCD_URL}?t=${Date.now()}` : BCD_URL;
        const res = await fetch(url, { cache });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);

        const bcd: BcdData = await res.json();
        if (!bcd.javascript) throw new Error("Missing JavaScript compatibility data");
        resolvedEditions = groups
            .map(edition => ({
                ...edition,
                features: edition.features.map(feature => resolveFeature(feature, bcd)),
            }));

        if (bcd.__meta?.version) bcdVersion.textContent = `v${bcd.__meta.version}`;
        render();
    } catch {
        status.textContent = "MDN data unavailable";
        app.innerHTML = '<p class="empty error">Could not load compatibility data. Check your connection and use Reload data to retry.</p>';
    } finally {
        await specRequest;
        reload.disabled = false;
    }
}

function resolveFeature(feature: Feature, bcd: BcdData) {
    const resolvedPaths: string[] = [];
    const compats: Compatibility[] = [];
    for (const path of feature.paths) {
        const compat = getCompatibility(bcd, path);
        if (!compat) continue;
        resolvedPaths.push(path);
        compats.push(compat);
    }

    return {
        ...feature,
        resolvedPaths,
        mdnUrl: compats.find(compat => compat.mdn_url)?.mdn_url ?? null,
        support: Object.fromEntries(
            columns.map(column => [column.id, aggregateCompatForColumn(compats, column)])
        ),
    };
}

function aggregateCompatForColumn(compats: Compatibility[], column: Column) {
    if (!compats.length) return summarizeColumn(null, column);

    const summaries = compats.map(compat => summarizeColumn(compat, column));
    return aggregateMaximum(summaries, column);
}

function summarizeColumn(compat: Compatibility | null, column: Column): Summary {
    const parts = column.browserIds.map(browserId => {
        const support = summarizeSupport(compat?.support?.[browserId], browserId);
        return { browserId, ...support };
    });

    if (column.browserIds.length === 1) return parts[0];

    return {
        state: aggregateState(parts),
        text: formatCombinedSupportText(parts),
        tooltip: formatCombinedSupportTooltip(parts),
        notes: parts.map(p => p.notes ? `${labelForBrowser(p.browserId)}: ${p.notes}` : "").filter(Boolean).join("; "),
        parts,
    };
}

function summarizeEdition(edition: ResolvedEdition) {
    return Object.fromEntries(columns.map(column => {
        const childSupports = edition.features.map(feature => feature.support[column.id]);
        return [column.id, aggregateMaximum(childSupports, column)];
    }));
}

function aggregateMaximum(items: Summary[], column: Pick<Column, "browserIds">): Summary {
    if (column.browserIds.length > 1) {
        const byBrowser = column.browserIds.map(browserId => {
            const childBrowserItems = items
                .map(item => item.parts?.find(p => p.browserId === browserId))
                .filter(item => item !== undefined);
            return { browserId, ...aggregateMaximum(childBrowserItems, { browserIds: [browserId] }) };
        });

        return {
            state: aggregateState(byBrowser),
            text: formatCombinedSupportText(byBrowser),
            tooltip: formatCombinedSupportTooltip(byBrowser),
            notes: "",
            parts: byBrowser,
        };
    }

    const usable = items.filter(item => item.numericParts?.length);
    if (!usable.length) {
        return {
            state: items.some(item => item.state === "unsupported") ? "unsupported" : "unknown",
            text: items.some(item => item.state === "unsupported") ? "No" : "Unknown",
            notes: "",
            numericParts: [],
        };
    }

    const max = usable.reduce((a, b) => compareVersions(a.text, b.text) >= 0 ? a : b);
    return {
        state: aggregateState(items),
        text: max.text,
        notes: "",
        numericParts: max.numericParts,
    };
}

function aggregateState(items: Summary[]): Summary["state"] {
    if (items.some(item => item.state === "unknown")) return "unknown";
    if (items.some(item => item.state === "unsupported")) return "unsupported";
    if (items.some(item => item.state === "partial")) return "partial";
    return "supported";
}

function formatCombinedSupportText(parts: BrowserSummary[]) {
    const [desktop, mobile] = parts;
    if (!showMobile.checked || !mobile || desktop.text === mobile.text) return desktop.text;
    return `${desktop.text} / ${mobile.text}`;
}

function formatCombinedSupportTooltip(parts: BrowserSummary[]) {
    const [desktop, mobile] = parts;
    if (!mobile) return "";

    return [
        `Desktop (${labelForBrowser(desktop.browserId)}): ${desktop.text}`,
        `Mobile (${labelForBrowser(mobile.browserId)}): ${mobile.text}`,
    ].join("\n");
}

function getCompatibility(root: unknown, path: string): Compatibility | undefined {
    let node = root;
    for (const key of path.split(".")) {
        if (!node || typeof node !== "object") return;
        node = (node as Record<string, unknown>)[key];
    }
    return (node as { __compat?: Compatibility } | null)?.__compat;
}

function summarizeSupport(value: Support | undefined, browserId: string): Summary {
    if (!value) return { state: "unknown", text: "Unknown", notes: "", numericParts: [] };

    const entries = normalizeSupportEntries(value, browserId);

    const usable = entries
        .filter(entry => entry?.version_added)
        .filter(entry => !entry.flags && !entry.prefix && !entry.alternative_name)
        .sort((a, b) => compareVersions(String(a.version_added), String(b.version_added)));

    const full = usable.find(entry => entry.partial_implementation !== true);
    const partial = usable.find(entry => entry.partial_implementation === true);
    const chosen = full ?? partial;

    if (!chosen) {
        const hasExplicitNo = entries.some(entry => entry?.version_added === false);
        return {
            state: hasExplicitNo ? "unsupported" : "unknown",
            text: hasExplicitNo ? "No" : "Unknown",
            notes: "",
            numericParts: [],
        };
    }

    const text = String(chosen.version_added);
    const notes = [
        chosen.partial_implementation ? "partial implementation" : "",
        chosen.version_removed ? `removed in ${chosen.version_removed}` : "",
        chosen.notes ? normalizeNotes(chosen.notes) : "",
    ].filter(Boolean).join("; ");

    return {
        state: chosen.partial_implementation ? "partial" : "supported",
        text,
        notes,
        numericParts: parseVersion(text),
    };
}

function normalizeSupportEntries(value: Support, browserId: string): SupportEntry[] {
    const entries = Array.isArray(value) ? value : [value];
    if (browserId !== "edge") return entries;

    return entries.map(entry => {
        if (!entry || entry.version_added === false) return entry;
        if (entry.version_added === true) return entry;

        const versionAdded = String(entry.version_added);
        const versionRemoved = entry.version_removed ? String(entry.version_removed) : null;

        if (versionRemoved && compareVersions(versionRemoved, EDGE_CHROMIUM_VERSION) <= 0) {
            return { ...entry, version_added: false };
        }

        if (compareVersions(versionAdded, EDGE_CHROMIUM_VERSION) < 0) {
            return { ...entry, version_added: EDGE_CHROMIUM_VERSION };
        }

        return entry;
    });
}

function compareVersions(a: string, b: string) {
    const pa = parseVersion(a);
    const pb = parseVersion(b);

    if (!pa.length && !pb.length) return String(a).localeCompare(String(b));
    if (!pa.length) return -1;
    if (!pb.length) return 1;

    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const delta = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (delta) return delta;
    }

    return String(a).localeCompare(String(b));
}

function parseVersion(value: string) {
    return String(value)
        .replace(/^≤/, "")
        .replace(/^preview$/i, "9999")
        .split(/[^\d]+/)
        .filter(Boolean)
        .map(Number);
}

function normalizeNotes(notes: string | string[]) {
    const flat = Array.isArray(notes) ? notes.join(" ") : String(notes);
    return flat.replace(/\s+/g, " ").trim();
}

function labelForBrowser(browserId: string) {
    switch (browserId) {
    case "chrome": return "Chrome";
    case "chrome_android": return "Chrome Android";
    case "edge": return "Edge";
    case "safari": return "Safari";
    case "safari_ios": return "Safari iOS";
    case "firefox": return "Firefox";
    case "firefox_android": return "Firefox Android";
    case "nodejs": return "Node";
    default: return browserId;
    }
}

function getVisibleEditions() {
    const q = filter.value.trim().toLowerCase();

    return resolvedEditions
        .map(edition => {
            const features = edition.features.filter(feature => {
                if (hideUnknown.checked && feature.resolvedPaths.length === 0) return false;
                const haystack = feature.name.toLowerCase();
                return !q || edition.name.toLowerCase().includes(q) || haystack.includes(q);
            });
            return { ...edition, features };
        })
        .filter(edition => edition.features.length > 0 || !q);
}

function render() {
    if (!resolvedEditions.length) return;
    const visibleEditions = getVisibleEditions();
    const count = visibleEditions.reduce((sum, edition) => sum + edition.features.length, 0);
    status.textContent = `${visibleEditions.length} group${visibleEditions.length === 1 ? "" : "s"} · ${count} feature${count === 1 ? "" : "s"}`;

    if (!visibleEditions.length) {
        app.innerHTML = '<p class="empty">No matching features. Try another name or change the view options.</p>';
        return;
    }

    app.innerHTML = `
    <table aria-label="Minimum supported versions by proposal stage, edition and feature">
        <thead>
            <tr>
                <th scope="col">Group / Feature</th>
                ${columns.map(c => `<th scope="col"><img src="./assets/${c.id}.${c.id === "nodejs" ? "svg" : "png"}" alt="" width="21" height="21">${escapeHtml(c.label)}</th>`).join("")}
            </tr>
        </thead>
        <tbody>
            ${visibleEditions.map(renderEditionBlock).join("")}
        </tbody>
    </table>`;
}

function toggleGroup(group: string) {
    if (expandedGroups.has(group)) expandedGroups.delete(group);
    else expandedGroups.add(group);
    updateTable();
}

function getParentRow(event: Event) {
    const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
    return target?.closest<HTMLTableRowElement>(".parent-row[data-toggle-group]") ?? null;
}

function isSelectingText(event: MouseEvent) {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim()) return true;
    if (!rowPointerDown) return false;

    const dx = Math.abs(event.clientX - rowPointerDown.x);
    const dy = Math.abs(event.clientY - rowPointerDown.y);
    return dx > 4 || dy > 4;
}

function renderEditionBlock(edition: ResolvedEdition) {
    const isExpanded = expandedGroups.has(edition.id);
    const support = summarizeEdition(edition);

    return `
    ${renderParentRow(edition, support, isExpanded)}
    ${isExpanded ? edition.features.map(feature => renderFeatureRow(feature)).join("") : ""}
    `;
}

function renderParentRow(edition: ResolvedEdition, support: Record<string, Summary>, isExpanded: boolean) {
    const badge = edition.name === stage3Group.name ? "Proposals"
        : edition.name.endsWith(" (Candidate)") ? "Candidate" : "";
    const name = edition.name.replace(/ \(Candidate\)$/, "");
    return `<tr class="parent-row${isExpanded ? " expanded" : ""}" data-toggle-group="${escapeHtml(edition.id)}">
    <th scope="row">
        <div class="tree-cell">
            <button class="twisty" type="button" aria-expanded="${isExpanded}" aria-label="${isExpanded ? "Collapse" : "Expand"} ${escapeHtml(edition.name)}">
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
            </button>
            ${escapeHtml(name)}
            ${badge ? `<span class="candidate">${badge}</span>` : ""}
            <span class="count">${edition.features.length} feature${edition.features.length === 1 ? "" : "s"}</span>
        </div>
    </th>
    ${columns.map(c => renderSupportCell(support[c.id])).join("")}
    </tr>`;
}

function renderFeatureRow(feature: ReturnType<typeof resolveFeature>) {
    const query = filter.value.trim();
    const featureName = highlightMatches(feature.name, query).replaceAll(".", ".<wbr>");
    const featureTooltip = escapeHtml(`${feature.kind}\n${feature.description}`);
    const nameMarkup = feature.mdnUrl
        ? `<a class="name feature-link" href="${escapeHtml(feature.mdnUrl)}" target="_blank" rel="noreferrer" title="${featureTooltip}">${featureName}</a>`
        : `<span class="name" title="${featureTooltip}">${featureName}</span>`;

    return `<tr class="sub-feature">
    <th scope="row">
        ${nameMarkup}
        <span class="meta">${escapeHtml(feature.kind)}</span>
    </th>
    ${columns.map(c => renderSupportCell(feature.support[c.id])).join("")}
    </tr>`;
}

function renderSupportCell(support: Summary) {
    const state = support.parts && !showMobile.checked ? support.parts[0].state : support.state;
    const text = support.parts ? formatCombinedSupportText(support.parts) : support.text;
    const tooltip = support.parts && showMobile.checked ? formatCombinedSupportTooltip(support.parts) : state;

    return `<td>
        <span class="version ${state}" title="${escapeHtml(tooltip)}">
            <i class="${state}" role="img" aria-label="${state}"></i>${escapeHtml(text)}
        </span>
        ${support.notes ? `<div class="notes">${escapeHtml(support.notes)}</div>` : ""}
    </td>`;
}

function highlightMatches(value: string, query: string) {
    const text = String(value);
    const normalizedQuery = String(query ?? "").trim();
    if (!normalizedQuery) return escapeHtml(text);

    const escapedText = escapeHtml(text);
    const terms = [...new Set(normalizedQuery.split(/\s+/).map(term => term.trim()).filter(Boolean))];
    if (!terms.length) return escapedText;

    const pattern = terms.map(escapeRegExp).sort((a, b) => b.length - a.length).join("|");
    return escapedText.replace(new RegExp(`(${pattern})`, "gi"), "<mark class=\"highlight\">$1</mark>");
}

function escapeRegExp(value: string) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(value: string) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}
