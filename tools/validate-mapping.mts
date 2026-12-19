import { readFile } from "node:fs/promises";

const mapping = new URL("../data/edition-mapping.json", import.meta.url);
const stage3 = new URL("../data/stage-3.json", import.meta.url);
const overrides = new URL("../data/support-overrides.json", import.meta.url);
const bcdUrl = "https://unpkg.com/@mdn/browser-compat-data/data.json";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isText(value: unknown): value is string {
    return typeof value === "string" && value.trim() !== "" && value === value.trim();
}

export function validateMapping(source: string, stageSource?: string) {
    const editions: unknown = JSON.parse(source);
    const errors: string[] = [];
    const paths = new Map<string, string>();

    function checkObject(value: unknown, location: string, fields: string[]): value is JsonObject {
        if (!isObject(value)) {
            errors.push(`${location} must be an object`);
            return false;
        }
        for (const key of Object.keys(value)) {
            if (!fields.includes(key)) errors.push(`${location} has unexpected field "${key}"`);
        }
        return true;
    }

    function checkArray(value: unknown, location: string): value is unknown[] {
        if (Array.isArray(value) && value.length) return true;
        errors.push(`${location} must be a non-empty array`);
        return false;
    }

    function checkPaths(values: unknown, row: string) {
        if (!checkArray(values, `${row}.paths`)) return;
        for (const [k, path] of values.entries()) {
            const location = `${row}.paths[${k}]`;
            if (!isText(path) || !/^javascript(?:\.[^.\s]+)+$/.test(path)) {
                errors.push(`${location} must be a path under javascript`);
            } else if (paths.has(path)) {
                errors.push(`${location} duplicates ${path} at ${paths.get(path)}`);
            } else {
                paths.set(path, location);
            }
        }
    }

    if (source.replaceAll("\r\n", "\n").replace(/\n$/, "") !== JSON.stringify(editions, null, 4)) {
        errors.push("Use four-space JSON formatting without duplicate keys");
    }
    if (!checkArray(editions, "$")) return { errors, paths };

    let previousYear = Infinity;
    let seenPublished = false;
    for (const [i, edition] of editions.entries()) {
        const at = `$[${i}]`;
        if (!checkObject(edition, at, ["name", "year", "features"])) continue;

        const { name, year, features } = edition;
        if (typeof year !== "number" || !Number.isInteger(year) || year < 1000 || year > 9999) {
            errors.push(`${at}.year must be a four-digit integer`);
        } else {
            if (year >= previousYear) errors.push(`${at}.year must be unique and in descending order`);
            previousYear = year;
            if (name === `ES${year}`) {
                seenPublished = true;
            } else if (name !== `ES${year} (Candidate)`) {
                errors.push(`${at}.name must be "ES${year}" or "ES${year} (Candidate)"`);
            } else if (seenPublished) {
                errors.push(`${at}.name lists a candidate after a published edition`);
            }
        }

        checkFeatures(features, `${at}.features`, name);
    }

    if (stageSource !== undefined) {
        const proposals: unknown = JSON.parse(stageSource);
        if (stageSource.replaceAll("\r\n", "\n").replace(/\n$/, "") !== JSON.stringify(proposals, null, 4)) {
            errors.push("stage-3.json must use four-space JSON formatting without duplicate keys");
        }
        checkFeatures(proposals, "stage-3.json", "Stage 3");
    }

    function checkFeatures(features: unknown, at: string, name: unknown) {
        if (!checkArray(features, at)) return;
        const names = new Set<string>();
        for (const [j, feature] of features.entries()) {
            const row = `${at}[${j}]`;
            if (!checkObject(feature, row, ["name", "kind", "description", "paths"])) continue;
            for (const key of ["name", "kind", "description"]) {
                if (!isText(feature[key])) errors.push(`${row}.${key} must be a non-empty, trimmed string`);
            }
            if (isText(feature.name)) {
                if (names.has(feature.name)) errors.push(`${row}.name duplicates "${feature.name}" in ${name}`);
                names.add(feature.name);
            }

            checkPaths(feature.paths, row);
        }
    }
    return { errors, paths };
}

function getCompat(bcd: unknown, path: string) {
    let node = bcd;
    for (const key of path.split(".")) {
        if (!isObject(node) || !Object.hasOwn(node, key)) return;
        node = node[key];
    }
    if (isObject(node) && isObject(node.__compat)) return node.__compat;
}

export function validatePaths(paths: ReadonlyMap<string, string>, bcd: unknown) {
    if (!isObject(bcd) || !isObject(bcd.javascript)) throw new Error("Missing javascript namespace in BCD");
    const errors: string[] = [];
    for (const [path, location] of paths) {
        if (!getCompat(bcd, path)) {
            errors.push(`${location} has no BCD __compat record at ${path}`);
        }
    }
    return errors;
}

export function validateOverrides(entries: unknown, bcd: unknown) {
    if (!Array.isArray(entries)) return ["support-overrides.json must be an array"];
    const errors: string[] = [];
    const seen = new Set<string>();
    for (const [i, entry] of entries.entries()) {
        const at = `support-overrides.json[${i}]`;
        if (!isObject(entry) || !isText(entry.path) || !entry.path.startsWith("javascript.")
            || !isText(entry.runtime) || !isText(entry.version) || !/^\d+(\.\d+)*$/.test(entry.version)
            || !isText(entry.reason) || Object.keys(entry).length !== 4) {
            errors.push(`${at} must contain only a JavaScript path, runtime, numeric version string and reason`);
            continue;
        }
        const { path, runtime } = entry;
        const target = `${path} (${runtime})`;
        if (seen.has(target)) errors.push(`${at} duplicates ${target}`);
        seen.add(target);
        const support = getCompat(bcd, path)?.support;
        if (!isObject(support) || !Object.hasOwn(support, runtime)) {
            errors.push(`${at} has no BCD support record for ${target}`);
        }
    }
    return errors;
}

async function loadBcd(file?: string): Promise<unknown> {
    if (file) return JSON.parse(await readFile(file, "utf8"));
    const response = await fetch(bcdUrl, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${bcdUrl}`);
    return response.json();
}

async function main() {
    const { errors, paths } = validateMapping(await readFile(mapping, "utf8"), await readFile(stage3, "utf8"));
    if (errors.length) return reportErrors(errors);

    const bcd = await loadBcd(process.argv[2]);
    const entries: unknown = JSON.parse(await readFile(overrides, "utf8"));
    errors.push(...validatePaths(paths, bcd), ...validateOverrides(entries, bcd));
    if (errors.length) return reportErrors(errors);

    const version = isObject(bcd) && isObject(bcd.__meta) ? bcd.__meta.version : undefined;
    console.log(`Validated ${paths.size} paths against BCD${isText(version) ? " " + version : ""}`);
}

function reportErrors(errors: string[]) {
    for (const error of errors) console.error(`Mapping error: ${error}`);
    process.exitCode = 1;
}

if (import.meta.main) {
    try {
        await main();
    } catch (error) {
        console.error(`Mapping validation failed: ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
    }
}
