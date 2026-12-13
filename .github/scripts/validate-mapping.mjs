import { readFile } from "node:fs/promises";

const mapping = new URL("../../data/edition-mapping.json", import.meta.url);
const bcdUrl = "https://unpkg.com/@mdn/browser-compat-data/data.json";

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isText(value) {
    return typeof value === "string" && value.trim() !== "" && value === value.trim();
}

export function validateMapping(source) {
    const editions = JSON.parse(source);
    const errors = [];
    const paths = new Map();

    function checkObject(value, location, fields) {
        if (!isObject(value)) {
            errors.push(`${location} must be an object`);
            return false;
        }
        for (const key of Object.keys(value)) {
            if (!fields.includes(key)) errors.push(`${location} has unexpected field "${key}"`);
        }
        return true;
    }

    function checkArray(value, location) {
        if (Array.isArray(value) && value.length) return true;
        errors.push(`${location} must be a non-empty array`);
        return false;
    }

    function checkPaths(values, row) {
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
        if (!Number.isInteger(year) || year < 1000 || year > 9999) {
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

        if (!checkArray(features, `${at}.features`)) continue;
        const names = new Set();
        for (const [j, feature] of features.entries()) {
            const row = `${at}.features[${j}]`;
            if (!checkObject(feature, row, ["name", "kind", "description", "paths"])) continue;
            for (const key of ["name", "kind", "description"]) {
                if (!isText(feature[key])) errors.push(`${row}.${key} must be a non-empty, trimmed string`);
            }
            if (names.has(feature.name)) errors.push(`${row}.name duplicates "${feature.name}" in ${name}`);
            names.add(feature.name);

            checkPaths(feature.paths, row);
        }
    }
    return { errors, paths };
}

export function validatePaths(paths, bcd) {
    if (!isObject(bcd?.javascript)) throw new Error("Missing javascript namespace in BCD");
    const errors = [];
    for (const [path, location] of paths) {
        let node = bcd;
        for (const key of path.split(".")) {
            if (!isObject(node) || !Object.hasOwn(node, key)) {
                node = undefined;
                break;
            }
            node = node[key];
        }
        if (!isObject(node?.__compat)) errors.push(`${location} has no BCD __compat record at ${path}`);
    }
    return errors;
}

async function loadBcd(file) {
    if (file) return JSON.parse(await readFile(file, "utf8"));
    const response = await fetch(bcdUrl, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${bcdUrl}`);
    return response.json();
}

async function main() {
    const { errors, paths } = validateMapping(await readFile(mapping, "utf8"));
    if (errors.length) return reportErrors(errors);

    const bcd = await loadBcd(process.argv[2]);
    const pathErrors = validatePaths(paths, bcd);
    if (pathErrors.length) return reportErrors(pathErrors);

    console.log(`Validated ${paths.size} paths against BCD ${bcd.__meta?.version ?? ""}`);
}

function reportErrors(errors) {
    for (const error of errors) console.error(`data/edition-mapping.json ${error}`);
    process.exitCode = 1;
}

if (import.meta.main) {
    try {
        await main();
    } catch (error) {
        console.error(`Mapping validation failed: ${error.message}`);
        process.exitCode = 1;
    }
}
