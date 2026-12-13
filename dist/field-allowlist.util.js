"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MissingFieldAllowlistError = exports.FieldNotAllowedError = void 0;
exports.isFieldAllowed = isFieldAllowed;
exports.resolveFieldAllowlist = resolveFieldAllowlist;
exports.assertSelectionAllowed = assertSelectionAllowed;
exports.assertValidFieldAllowlists = assertValidFieldAllowlists;
/** The selection asks for a field the caller's allowlist does not include. Thrown before any query runs. */
class FieldNotAllowedError extends Error {
    constructor(graphqlTypeName, fieldName) {
        // Both names come from the caller's own query, so naming them reveals nothing new.
        super(`Field ${graphqlTypeName}.${fieldName} is not allowed.`);
        this.graphqlTypeName = graphqlTypeName;
        this.fieldName = fieldName;
        this.name = "FieldNotAllowedError";
    }
}
exports.FieldNotAllowedError = FieldNotAllowedError;
/**
 * Allowlists are in force but none applies to this call (no role, or a role without an allowlist). Thrown instead of
 * allowing everything. The message never echoes the role.
 */
class MissingFieldAllowlistError extends Error {
    constructor(reason) {
        super(reason === "MISSING_ROLE" ? "A role is required to select fields." : "No field allowlist exists for this role.");
        this.reason = reason;
        this.name = "MissingFieldAllowlistError";
    }
}
exports.MissingFieldAllowlistError = MissingFieldAllowlistError;
// Own properties only: "constructor", "toString" or "__proto__" must never count as a role, type or field.
function ownValue(record, key) {
    return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}
function isFieldAllowed(allowlist, graphqlTypeName, fieldName) {
    return ownValue(allowlist, graphqlTypeName)?.includes(fieldName) ?? false;
}
/**
 * Picks the allowlist for one call. Enforcement is opt-in: with no allowlists configured and none passed, it returns
 * `undefined` (allow all, as before allowlists existed). Once allowlists are in play it fails closed.
 *
 * @throws MissingFieldAllowlistError when allowlists are configured and the role is missing or unknown, or when a
 *   role is given but no allowlists are configured (the caller expects enforcement that does not exist).
 */
function resolveFieldAllowlist(params) {
    const { role, fieldAllowlist, fieldAllowlists } = params;
    if (fieldAllowlist)
        return fieldAllowlist;
    if (!fieldAllowlists) {
        if (role !== undefined)
            throw new MissingFieldAllowlistError("UNKNOWN_ROLE");
        return undefined;
    }
    if (role === undefined || role === "")
        throw new MissingFieldAllowlistError("MISSING_ROLE");
    const allowlist = ownValue(fieldAllowlists, role);
    if (!allowlist)
        throw new MissingFieldAllowlistError("UNKNOWN_ROLE");
    return allowlist;
}
/**
 * Checks every field of a selection against the allowlist: real field names (aliases cannot hide a field), every
 * possible type of a union or interface, and every nested to-one and list relation.
 *
 * @throws FieldNotAllowedError on the first field that is not allowed.
 */
function assertSelectionAllowed(selection, graphqlTypeName, allowlist) {
    for (const node of Object.values(selection)) {
        // __typename is GraphQL metadata, not data.
        if (node.name === "__typename")
            continue;
        if (!isFieldAllowed(allowlist, graphqlTypeName, node.name)) {
            throw new FieldNotAllowedError(graphqlTypeName, node.name);
        }
        for (const [childTypeName, childSelection] of Object.entries(node.fieldsByTypeName ?? {})) {
            assertSelectionAllowed(childSelection, childTypeName, allowlist);
        }
    }
}
function isPlainRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
/**
 * Validates allowlist configuration at boot, so a typo fails fast instead of denying (or allowing) at request time.
 *
 * @throws TypeError naming the role and type whose entry is malformed.
 */
function assertValidFieldAllowlists(fieldAllowlists) {
    if (!isPlainRecord(fieldAllowlists))
        throw new TypeError("fieldAllowlists must be an object of role names to allowlists.");
    for (const [role, allowlist] of Object.entries(fieldAllowlists)) {
        if (role === "")
            throw new TypeError("fieldAllowlists: role names must not be empty.");
        if (!isPlainRecord(allowlist))
            throw new TypeError(`fieldAllowlists.${role} must be an object of GraphQL type names to field lists.`);
        for (const [typeName, fields] of Object.entries(allowlist)) {
            if (!Array.isArray(fields) || !fields.every((field) => typeof field === "string" && field !== "")) {
                throw new TypeError(`fieldAllowlists.${role}.${typeName} must be an array of field names.`);
            }
        }
    }
}
//# sourceMappingURL=field-allowlist.util.js.map