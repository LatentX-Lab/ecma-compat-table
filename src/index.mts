import editions from '../data/edition-mapping.json' with { type: "json" };
import stage3 from '../data/stage-3.json' with { type: "json" };
import supportOverrides from '../data/support-overrides.json' with { type: "json" };

const stage3Group = { id: "stage3", name: "Stage 3", features: stage3 };
const stage3SourceDate = "2026-12-02";
const stage3DateLabel = new Date(stage3SourceDate).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});
const groups = [stage3Group, ...editions.map(edition => ({ ...edition, id: String(edition.year) }))];
const groupIds = groups.map(group => group.id);
const latestEditionId = String(editions[0].year);
const BCD_URL = "https://unpkg.com/@mdn/browser-compat-data/data.json";
const EDGE_CHROMIUM_VERSION = "79";
const importAttributesPath = "javascript.statements.import.import_attributes";

// For features with multiple mapped paths, only these MDN pages cover the whole group.
const featureOverviews = new Set([
    "javascript.builtins.Temporal",
    importAttributesPath,
    "javascript.builtins.BigInt",
]);

type Edition = typeof editions[number];
type Feature = Edition["features"][number];
type ResolvedEdition = { id: string; name: string; features: ResolvedFeature[] };

interface SupportEntry {
    version_added: string | boolean | null;
    version_removed?: string | boolean;
    partial_implementation?: boolean;
    flags?: unknown[];
    prefix?: string;
    alternative_name?: string;
}

type Support = SupportEntry | SupportEntry[];
interface Compatibility {
    mdn_url?: string;
    description?: string;
    status?: { experimental?: boolean; standard_track?: boolean };
    support: Record<string, Support | undefined>;
}

interface BcdData {
    javascript: unknown;
    __meta?: { version?: string };
}

interface Summary {
    state: "unknown" | "unsupported" | "partial" | "supported";
    text: string;
    removedIn?: string;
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
const hideSupported = document.querySelector<HTMLInputElement>("#hideSupported")!;
const showMobile = document.querySelector<HTMLInputElement>("#showMobile")!;
const reload = document.querySelector<HTMLButtonElement>("#reload")!;
const themeButton = document.querySelector<HTMLButtonElement>("#darkTheme")!;
const expandAll = document.querySelector<HTMLButtonElement>("#expandAll")!;
const collapseAll = document.querySelector<HTMLButtonElement>("#collapseAll")!;
const status = document.querySelector<HTMLSpanElement>("#status")!;
const options = document.querySelector<HTMLDetailsElement>("#options")!;
const methodology = document.querySelector<HTMLDialogElement>("#methodology")!;
const bcdVersion = document.querySelector<HTMLSpanElement>("#bcdVersion")!;

let resolvedEditions: ResolvedEdition[] = [];
let expandedGroups = new Set<string>();
let expandedFeatures = new Set<string>();
let editingSearch = false;
let rowPointerDown: { x: number; y: number } | null = null;
let stickyRows = new Map<HTMLTableRowElement, number>();

function restoreView() {
    const params = new URLSearchParams(location.search);
    editingSearch = false;
    const query = params.get("q") ?? "";
    filter.value = query;
    showMobile.checked = params.get("mobile") !== "0";
    hideUnknown.checked = params.get("hideUnknown") !== "0";
    hideSupported.checked = params.get("hideSupported") === "1";

    const expanded = params.get("expanded");
    const ids = expanded?.split(",").filter(id => groupIds.includes(id)) ?? [];
    if (expanded === "none") expandedGroups.clear();
    else if (expanded === "all") expandedGroups = new Set(groupIds);
    else if (ids.length) expandedGroups = new Set(ids);
    else expandedGroups = new Set(query.trim() ? groupIds : [latestEditionId]);

    restoreFeatures(params);
    const panel = params.get("panel");
    options.open = panel === "view";
    if (panel === "sources" && !methodology.open) methodology.showModal();
    if (panel !== "sources" && methodology.open) methodology.close();
    if (!panel && params.get("focus") === "search") filter.focus();
    else filter.blur();
    render();
}

function featureIds() {
    return resolvedEditions.flatMap(edition => edition.features.filter(feature => feature.expandable)
        .map(feature => feature.id));
}

function defaultFeatures() {
    const q = filter.value.trim().toLowerCase();
    if (!q) return new Set<string>();
    return new Set(resolvedEditions.flatMap(edition => edition.features
        .filter(feature => feature.expandable && matchesItem(feature, q))
        .map(feature => feature.id)));
}

function restoreFeatures(params: URLSearchParams) {
    const value = params.get("features");
    const ids = featureIds();
    const selected = value?.split(",").filter(id => ids.includes(id)) ?? [];
    if (value === "all") expandedFeatures = new Set(ids);
    else if (value === "none") expandedFeatures.clear();
    else expandedFeatures = selected.length ? new Set(selected) : defaultFeatures();
}

function saveView(action: "search" | "focus" | "change" = "change") {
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
    if (resolvedEditions.length) {
        const available = featureIds();
        const selected = available.filter(id => expandedFeatures.has(id));
        const defaults = defaultFeatures();
        const isDefault = selected.length === defaults.size && selected.every(id => defaults.has(id));
        set("features", isDefault ? "" : selected.length === available.length ? "all" : selected.join(",") || "none");
    }
    set("mobile", showMobile.checked ? "" : "0");
    set("hideUnknown", hideUnknown.checked ? "" : "0");
    set("hideSupported", hideSupported.checked ? "1" : "");
    params.delete("theme"); // Drop legacy overrides when generating a new link.
    set("panel", methodology.open ? "sources" : options.open ? "view" : "");
    set("focus", action === "focus" ? "search" : "");

    if (url.href === location.href) return;
    if (action === "search" && editingSearch) history.replaceState(null, "", url);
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
    if (!(event.target instanceof Node) || reload.contains(event.target) || themeButton.contains(event.target)) return;
    if (!options.contains(event.target)) options.open = false;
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
        // Save the table's scroll position in the previous entry before focus scrolls to search.
        saveView("focus");
        filter.focus();
    }
});
reload.addEventListener("click", () => load(true));
filter.addEventListener("blur", () => { editingSearch = false; });
filter.addEventListener("input", () => {
    if (filter.value.trim()) expandedGroups = new Set(groupIds);
    expandedFeatures = defaultFeatures();
    saveView("search");
    render();
});
hideUnknown.addEventListener("change", updateTable);
hideSupported.addEventListener("change", updateTable);
showMobile.addEventListener("change", updateTable);
expandAll.addEventListener("click", () => {
    expandedGroups = new Set(groupIds);
    expandedFeatures = new Set(featureIds());
    updateTable();
});
collapseAll.addEventListener("click", () => {
    expandedGroups.clear();
    expandedFeatures.clear();
    updateTable();
});
app.addEventListener("pointerdown", event => {
    const row = getParentRow(event);
    rowPointerDown = row ? { x: event.clientX, y: event.clientY } : null;
});
app.addEventListener("click", event => {
    const row = getParentRow(event);
    if (!row) return;
    if (event.detail && isSelectingText(event)) return;

    const feature = row.dataset.toggleFeature;
    const id = feature ?? row.dataset.toggleGroup!;
    const expanded = feature ? expandedFeatures : expandedGroups;
    const pinnedTop = stickyRows.has(row) ? row.getBoundingClientRect().top : undefined;
    if (expanded.has(id)) expanded.delete(id);
    else expanded.add(id);
    updateTable();
    const attribute = feature ? "data-toggle-feature" : "data-toggle-group";
    const updated = app.querySelector<HTMLTableRowElement>(`[${attribute}="${CSS.escape(id)}"]`)!;
    if (pinnedTop !== undefined) {
        // Keep the collapsed heading in reach after its children disappear.
        const delta = updated.getBoundingClientRect().top - pinnedTop;
        if (delta < 0) window.scrollBy(0, delta);
    }
    updated.querySelector("button")?.focus({ preventScroll: true });
});

window.addEventListener("scroll", updateStickyRows);
new ResizeObserver(updateStickyRows).observe(app);
restoreView();
load(false);

async function load(force: boolean) {
    const cache = force ? "reload" : "default";
    reload.disabled = true;
    expandAll.disabled = true;
    collapseAll.disabled = true;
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

        // Only correct explicit negatives. Keep BCD versions and support histories intact.
        for (const { path, runtime, version } of supportOverrides) {
            const entry = getNode(bcd, path)?.__compat?.support?.[runtime];
            if (!Array.isArray(entry) && entry?.version_added === false) {
                entry.version_added = version;
            }
        }

        resolvedEditions = groups.map(edition => {
            const includeExperimental = edition === stage3Group || edition.name.endsWith(" (Candidate)");
            const features = edition.features
                .map(feature => resolveFeature(feature, bcd, includeExperimental))
                .filter(feature => feature !== null);
            return { ...edition, features };
        });

        restoreFeatures(new URLSearchParams(location.search));
        if (bcd.__meta?.version) bcdVersion.textContent = `v${bcd.__meta.version}`;
        render();
        expandAll.disabled = false;
        collapseAll.disabled = false;
    } catch {
        status.textContent = "MDN data unavailable";
        app.innerHTML = '<p class="empty error">Could not load compatibility data. Check your connection and use Reload data to retry.</p>';
    } finally {
        reload.disabled = false;
    }
}

type BcdNode = { __compat?: Compatibility } & Record<string, unknown>;

function itemName(path: string, compat: Compatibility) {
    const fallback = path.replace(/^javascript\.(builtins\.)?/, "");
    if (!compat.description) return fallback;
    // BCD labels contain inline HTML. Extract text in an inert template before highlighting.
    const template = document.createElement("template");
    template.innerHTML = compat.description;
    return template.content.textContent || fallback;
}

function resolveFeature(feature: Feature, bcd: BcdData, includeExperimental: boolean) {
    const compats: Compatibility[] = [];
    const moduleTypes: Compatibility[] = [];
    const items = new Map<string, { compat: Compatibility; url?: string }>();
    let excludedExperimental = false;
    let mdnUrl: string | undefined;
    for (const path of feature.paths) {
        const node = getNode(bcd, path);
        if (!node?.__compat) continue;
        const compat = node.__compat;
        if (!includeExperimental && compat.status?.experimental) {
            excludedExperimental = true;
            continue;
        }
        compats.push(compat);
        if (feature.paths.length === 1 || featureOverviews.has(path)) mdnUrl = compat.mdn_url;
        items.set(path, { compat, url: compat.mdn_url ?? items.get(path)?.url });

        // Include one level of MDN detail below each root, without flattening
        // entire namespaces such as Temporal or double-counting mapped children.
        if (feature.paths.some(parent => path.startsWith(parent + "."))) continue;
        for (const [key, child] of Object.entries(node)) {
            const detail = (child as BcdNode | null)?.__compat;
            if (!detail || (!includeExperimental && detail.status?.experimental)) continue;
            // BCD dates non-shared buffer operations to ES2021, after ES2017 shared memory.
            if (path === "javascript.builtins.Atomics" && key === "Atomic_operations_on_non_shared_buffers") continue;
            if (path === importAttributesPath && key.startsWith("type_") && detail.status?.standard_track) {
                moduleTypes.push(detail);
            }
            items.set(path + "." + key, { compat: detail, url: detail.mdn_url ?? compat.mdn_url });
        }
    }

    // Showing unresolved paths must not bring back an experimental feature.
    if (excludedExperimental && !compats.length) return null;

    const details = Array.from(items, ([path, { compat, url }]) => ({
        path, url, name: itemName(path, compat),
        support: Object.fromEntries(columns.map(column => [column.id, summarizeColumn([compat], column)])),
    }));
    const names = details.map(item => item.name);
    for (const item of details) {
        if (names.indexOf(item.name) !== names.lastIndexOf(item.name)) {
            const owner = item.path.split(".").slice(2, -1).join(".");
            item.name = `${owner} — ${item.name}`;
        }
    }
    return {
        ...feature,
        id: feature.paths[0].replace(/^javascript\./, ""),
        items: details,
        expandable: details.length > 1,
        mdnUrl,
        // Later additions on the same MDN page must not change edition minima.
        support: Object.fromEntries(
            columns.map(column => [column.id, summarizeColumn(compats, column, moduleTypes)])
        ),
    };
}

function summarizeColumn(compats: Compatibility[], column: Column, moduleTypes: Compatibility[] = []): Summary {
    const parts = column.browserIds.map(browserId => {
        const summaries = compats.map(compat => summarizeSupport(compat.support?.[browserId], browserId));
        const support = aggregateMaximum(summaries, { browserIds: [browserId] });
        // Module types affect completeness, while the version tracks the import syntax.
        if (support.state === "supported" && moduleTypes.some(type => {
            const { state } = summarizeSupport(type.support?.[browserId], browserId);
            return state === "unsupported" || state === "partial";
        })) support.state = "partial";
        return { browserId, ...support };
    });

    if (column.browserIds.length === 1) return parts[0];

    return {
        state: aggregateState(parts),
        text: formatCombinedSupportText(parts),
        tooltip: formatCombinedSupportTooltip(parts),
        parts,
    };
}

function summarizeEdition(features: ResolvedFeature[]) {
    return Object.fromEntries(columns.map(column => {
        const childSupports = features.map(feature => feature.support[column.id]);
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
            parts: byBrowser,
        };
    }

    const usable = items.filter(item => item.numericParts?.length);
    if (!usable.length) {
        if (items.length === 1) return items[0];
        // Removal versions never count toward a minimum supported version.
        const removal = latestRemoval(items.map(item => item.removedIn));
        if (removal) return removal;
        return {
            state: items.some(item => item.state === "unsupported") ? "unsupported" : "unknown",
            text: items.some(item => item.state === "unsupported") ? "No" : "Unknown",
            numericParts: [],
        };
    }

    const max = usable.reduce((a, b) => compareVersions(a.text, b.text) >= 0 ? a : b);
    return {
        state: aggregateState(items),
        text: max.text,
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

function getNode(root: unknown, path: string): BcdNode | undefined {
    let node = root;
    for (const key of path.split(".")) {
        if (!node || typeof node !== "object") return;
        node = (node as Record<string, unknown>)[key];
    }
    return node as BcdNode | undefined;
}

function latestRemoval(versions: (string | boolean | undefined)[]): Summary | undefined {
    const removedIn = versions.filter(version => typeof version === "string").sort(compareVersions).at(-1);
    if (removedIn) return { state: "unsupported", text: `No since ${removedIn}`, removedIn };
}

function summarizeSupport(value: Support | undefined, browserId: string): Summary {
    if (!value) return { state: "unknown", text: "Unknown", numericParts: [] };

    const entries = normalizeSupportEntries(value, browserId);

    const usable = entries.filter(entry =>
        entry?.version_added && !entry.flags && !entry.prefix && !entry.alternative_name
    );
    const active = usable.filter(entry => !entry.version_removed)
        .sort((a, b) => compareVersions(String(b.version_added), String(a.version_added)));
    const chosen = active.find(entry => !entry.partial_implementation) ?? active[0];

    if (!chosen) {
        const removal = latestRemoval(usable.map(entry => entry.version_removed));
        if (removal) return removal;
        const hasExplicitNo = usable.length > 0 || entries.some(entry => entry?.version_added === false);
        return {
            state: hasExplicitNo ? "unsupported" : "unknown",
            text: hasExplicitNo ? "No" : "Unknown",
            numericParts: [],
        };
    }

    const text = chosen.version_added === true ? "Yes" : String(chosen.version_added);

    return {
        state: chosen.partial_implementation ? "partial" : "supported",
        text,
        numericParts: parseVersion(text),
    };
}

function normalizeSupportEntries(value: Support, browserId: string): SupportEntry[] {
    const entries = Array.isArray(value) ? value : [value];
    if (browserId !== "edge") return entries;

    return entries.map(entry => {
        if (typeof entry?.version_added !== "string") return entry;

        const versionAdded = entry.version_added;
        const versionRemoved = entry.version_removed;

        if (typeof versionRemoved === "string" && compareVersions(versionRemoved, EDGE_CHROMIUM_VERSION) <= 0) {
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

type ResolvedFeature = NonNullable<ReturnType<typeof resolveFeature>>;

function matchesItem(feature: ResolvedFeature, q: string) {
    // BCD labels can abbreviate Iterator.prototype.chunks() to Iterator.chunks.
    const method = q.replace(".prototype.", ".").replace(/\(\)$/, "");
    return feature.items.some(item => item.name.toLowerCase().includes(q)
        || (method !== q && item.path.toLowerCase().endsWith("." + method)));
}

function visibleState(support: Summary) {
    return support.parts && !showMobile.checked ? support.parts[0].state : support.state;
}

function hasSupportGap(row: { support: Record<string, Summary> }) {
    return columns.some(column => visibleState(row.support[column.id]) !== "supported");
}

function getVisibleEditions() {
    const q = filter.value.trim().toLowerCase();

    return resolvedEditions
        .map(edition => {
            const features: ResolvedFeature[] = [];
            const matchesGroup = edition.name.toLowerCase().includes(q);
            const available = hideUnknown.checked ? edition.features.filter(feature => feature.items.length) : edition.features;
            for (const feature of available) {
                let visible = feature;
                if (hideSupported.checked) {
                    // Later MDN details can have gaps even when the mapped feature is fully supported.
                    const items = feature.items.filter(hasSupportGap);
                    if (!items.length && !hasSupportGap(feature)) continue;
                    visible = { ...feature, items };
                }
                if (matchesGroup || feature.name.toLowerCase().includes(q) || matchesItem(visible, q)) {
                    features.push(visible);
                }
            }
            // Keep the group's versions when the support filter hides every child.
            return { ...edition, features, summaryFeatures: features.length ? features : available };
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
        ${visibleEditions.map(renderEditionBlock).join("")}
    </table>`;
    updateStickyRows();
}

// Sticky table rows are constrained by the whole table. Move each heading out
// with its last child, leaving room for the next heading at the same level.
function updateStickyRows() {
    const table = app.querySelector("table");
    if (!table) {
        stickyRows.clear();
        return;
    }
    // Horizontal overflow makes the table region the sticky container, while the page scrolls vertically.
    const offset = getComputedStyle(app).overflowX === "auto" ? Math.max(0, -app.getBoundingClientRect().top) : 0;
    const header = table.tHead!;
    const headerHeight = header.getBoundingClientRect().height;
    const body = Array.from(table.tBodies).find(section => section.getBoundingClientRect().bottom > headerHeight);
    const positions = new Map<HTMLTableRowElement, number>();
    if (body && body.rows.length > 1) {
        const group = body.rows[0];
        const groupHeight = group.getBoundingClientRect().height;
        positions.set(group, offset + Math.min(headerHeight, body.getBoundingClientRect().bottom - groupHeight));

        const featureTop = headerHeight + groupHeight;
        for (const feature of body.querySelectorAll<HTMLTableRowElement>(".sub-feature.expanded")) {
            let last: Element = feature;
            while (last.nextElementSibling?.classList.contains("compat-item")) last = last.nextElementSibling;
            const bottom = last.getBoundingClientRect().bottom;
            if (bottom <= featureTop) continue;
            positions.set(feature, offset + Math.min(featureTop, bottom - feature.getBoundingClientRect().height));
            break;
        }
    }

    header.style.top = `${offset}px`;
    for (const row of stickyRows.keys()) {
        if (!positions.has(row)) row.style.removeProperty("top");
    }
    for (const [row, top] of positions) {
        if (stickyRows.get(row) !== top) row.style.top = `${top}px`;
    }
    stickyRows = positions;
}

function getParentRow(event: Event) {
    const target = event.target instanceof Element ? event.target : event.target instanceof Node ? event.target.parentElement : null;
    if (target?.closest("a")) return null;
    return target?.closest<HTMLTableRowElement>("tr:has(button.twisty)") ?? null;
}

function isSelectingText(event: MouseEvent) {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.toString().trim()) return true;
    if (!rowPointerDown) return false;

    const dx = Math.abs(event.clientX - rowPointerDown.x);
    const dy = Math.abs(event.clientY - rowPointerDown.y);
    return dx > 4 || dy > 4;
}

function renderEditionBlock(edition: ResolvedEdition & { summaryFeatures: ResolvedFeature[] }) {
    const isExpanded = edition.features.length > 0 && expandedGroups.has(edition.id);
    const support = summarizeEdition(edition.summaryFeatures);

    return `
    <tbody>
        ${renderParentRow(edition, support, isExpanded)}
        ${isExpanded ? edition.features.map(feature => renderFeatureRow(feature)).join("") : ""}
    </tbody>`;
}

function renderParentRow(edition: ResolvedEdition, support: Record<string, Summary>, isExpanded: boolean) {
    const isStage3 = edition.id === stage3Group.id;
    const badge = isStage3 ? "Proposals"
        : edition.name.endsWith(" (Candidate)") ? "Candidate" : "";
    const name = edition.name.replace(/ \(Candidate\)$/, "");
    return `<tr class="parent-row${isExpanded ? " expanded" : ""}" data-toggle-group="${escapeHtml(edition.id)}">
    <th scope="row">
        <div class="tree-cell">
            ${edition.features.length ? renderToggle(edition.name, isExpanded) : ""}
            ${isStage3 ? renderName(name, "https://github.com/tc39/proposals#stage-3", "TC39 Stage 3 proposals") : escapeHtml(name)}
            ${badge ? `<span class="candidate">${badge}</span>` : ""}
            ${isStage3 ? `<span class="meta">Source updated <time datetime="${stage3SourceDate}">${stage3DateLabel}</time></span>` : ""}
            <span class="count">${edition.features.length} feature${edition.features.length === 1 ? "" : "s"}</span>
        </div>
    </th>
    ${columns.map(c => renderSupportCell(support[c.id])).join("")}
    </tr>`;
}

function renderToggle(name: string, isExpanded: boolean) {
    return `<button class="twisty" type="button" aria-expanded="${isExpanded}" aria-label="${isExpanded ? "Collapse" : "Expand"} ${escapeHtml(name)}">
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>
            </button>`;
}

function renderName(name: string, url: string | null | undefined, tooltip: string) {
    const label = highlightMatches(name, filter.value.trim()).replaceAll(".", ".<wbr>");
    return url
        ? `<a class="name feature-link" href="${escapeHtml(url)}" target="_blank" rel="noreferrer" title="${escapeHtml(tooltip)}">${label}</a>`
        : `<span class="name" title="${escapeHtml(tooltip)}">${label}</span>`;
}

function renderFeatureRow(feature: ResolvedFeature) {
    const count = feature.items.length;
    const expandable = feature.expandable && count > 0;
    const open = expandable && expandedFeatures.has(feature.id);
    const itemLabel = hideSupported.checked ? "matching item" : "item";
    const itemCount = expandable ? `${count} ${itemLabel}${count === 1 ? "" : "s"}` : "";
    const meta = [feature.kind === feature.name ? "" : feature.kind, itemCount]
        .filter(Boolean).join(" · ");
    return `<tr class="sub-feature${open ? " expanded" : ""}"${expandable ? ` data-toggle-feature="${escapeHtml(feature.id)}"` : ""}>
    <th scope="row">
        ${expandable ? renderToggle(feature.name, open) : ""}
        ${renderName(feature.name, feature.mdnUrl, feature.kind + "\n" + feature.description)}
        ${meta ? `<span class="meta">${escapeHtml(meta)}</span>` : ""}
    </th>
    ${columns.map(c => renderSupportCell(feature.support[c.id])).join("")}
    </tr>
    ${open ? feature.items.map(item => `<tr class="compat-item">
        <th scope="row">${renderName(item.name, item.url, item.path)}</th>
        ${columns.map(c => renderSupportCell(item.support[c.id])).join("")}
    </tr>`).join("") : ""}`;
}

function renderSupportCell(support: Summary) {
    const state = visibleState(support);
    const text = support.parts ? formatCombinedSupportText(support.parts) : support.text;
    const tooltip = support.parts && showMobile.checked ? formatCombinedSupportTooltip(support.parts) : state;

    return `<td>
        <span class="version ${state}" title="${escapeHtml(tooltip)}">
            <i class="${state}" role="img" aria-label="${state}"></i>${escapeHtml(text)}
        </span>
    </td>`;
}

function highlightMatches(text: string, query: string) {
    if (!query) return escapeHtml(text);
    const terms = [...new Set(query.split(/\s+/))];
    const pattern = terms.map(escapeRegExp).sort((a, b) => b.length - a.length).join("|");
    // The captured matches occupy odd indices. Escape each piece after splitting the original text.
    return text.split(new RegExp(`(${pattern})`, "i"))
        .map((part, i) => i % 2 ? `<mark class="highlight">${escapeHtml(part)}</mark>` : escapeHtml(part))
        .join("");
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
