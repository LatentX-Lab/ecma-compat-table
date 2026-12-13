import assert from "node:assert/strict";
import test from "node:test";
import { validateMapping, validatePaths } from "./validate-mapping.mts";

const path = "javascript.builtins.Array.at";
const bcd = { javascript: { builtins: { Array: { at: { __compat: {} } } } } };
const feature = { name: "Array.at", kind: "Method", description: "Reads an element.", paths: [path] };
const edition = { name: "ES2022", year: 2022, features: [feature] };

function check(editions: unknown) {
    return validateMapping(JSON.stringify(editions, null, 4));
}

test("accepts a candidate followed by a published edition and checks records without runtime data", () => {
    const candidate = { name: "ES2023 (Candidate)", year: 2023, features: [{ ...feature, paths: [path + "Other"] }] };
    const { errors, paths } = check([candidate, edition]);
    assert.deepEqual(errors, []);
    assert.equal(paths.size, 2);
    assert.deepEqual(validatePaths(check([edition]).paths, bcd), []);
});

test("rejects malformed JSON, duplicate keys and incorrect formatting", () => {
    assert.throws(() => validateMapping("[}"), SyntaxError);
    const source = JSON.stringify([edition], null, 4);
    assert.deepEqual(validateMapping(source.replaceAll("\n", "\r\n") + "\r\n").errors, []);
    assert.match(validateMapping(source.replace('"year":', '"year": 2021,\n        "year":')).errors[0], /duplicate keys/);
    assert.match(validateMapping(JSON.stringify([edition])).errors[0], /four-space/);
});

test("rejects invalid edition fields, names and ordering", () => {
    assert.match(check({}).errors[0], /non-empty array/);
    assert.match(check([null]).errors[0], /must be an object/);
    assert.match(check([{ ...edition, extra: 1 }]).errors[0], /unexpected field/);
    assert.match(check([{ ...edition, year: "2022" }]).errors[0], /year/);
    assert.match(check([{ ...edition, name: "ES2021" }]).errors[0], /name/);
    assert.match(check([{ ...edition, name: "ES2022 Candidate" }]).errors[0], /name/);
    assert.match(check([{ ...edition, features: [] }]).errors[0], /features/);
    assert.match(check([edition, edition]).errors[0], /unique/);
    assert.match(check([edition, { ...edition, year: 2023, name: "ES2023" }]).errors[0], /descending/);
});

test("reports all invalid feature fields with their locations", () => {
    const invalid = { name: " ", kind: 1, typo: true, paths: ["css.properties.color", null, "javascript..at"] };
    const { errors } = check([{ ...edition, features: [invalid, { ...feature, paths: [] }] }]);
    assert.equal(errors.length, 8);
    for (const field of ["typo", "name", "kind", "description", "paths[0]", "paths[1]", "paths[2]"]) {
        assert.ok(errors.some(error => error.includes("$[0].features[0]") && error.includes(field)));
    }
    assert.match(errors.at(-1) ?? "", /features\[1\].paths/);
});

test("flags reused names within an edition and duplicate paths", () => {
    const { errors } = check([{ ...edition, features: [feature, feature] }]);
    assert.match(errors[0], /name duplicates/);
    assert.match(errors[1], /paths\[0\] duplicates/);
});

test("a valid path cannot mask missing paths or nodes without __compat", () => {
    const paths = [path, path + "Missing", "javascript.builtins.Array"];
    const result = check([{ ...edition, features: [{ ...feature, paths }] }]);
    assert.deepEqual(result.errors, []);
    const errors = validatePaths(result.paths, bcd);
    assert.equal(errors.length, 2);
    assert.match(errors[0], /paths\[1\].*atMissing/);
    assert.match(errors[1], /paths\[2\].*__compat.*Array$/);
    assert.throws(() => validatePaths(result.paths, {}), /namespace/);
});
