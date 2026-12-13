"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultListRelationArgsMapper = exports.DEFAULT_MAX_LIST_TAKE = void 0;
exports.parseListRelationArgs = parseListRelationArgs;
const list_relation_errors_1 = require("./list-relation.errors");
/** Matches the page-size ceiling most APIs use; raise it per call with `maxListTake`. */
exports.DEFAULT_MAX_LIST_TAKE = 100;
/** Reads `take`, `skip` and `order` arguments from the list field. */
const defaultListRelationArgsMapper = (fieldArgs) => ({
    take: fieldArgs.take,
    skip: fieldArgs.skip,
    order: fieldArgs.order,
});
exports.defaultListRelationArgsMapper = defaultListRelationArgsMapper;
// Order keys become column lookups; anything that is not a plain identifier is refused before the lookup.
const ORDER_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
function isAbsent(value) {
    return value === null || value === undefined;
}
// graphql-js builds input objects with a null prototype, so a plain-object check must accept both prototypes.
function isRecord(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value))
        return false;
    const prototype = Object.getPrototypeOf(value);
    return prototype === null || prototype === Object.prototype;
}
function isSortDirection(value) {
    return value === "ASC" || value === "DESC";
}
/**
 * Validates list options taken from client-supplied GraphQL arguments.
 *
 * @throws ListRelationArgumentError when `take` is not an integer in 1..maxTake, `skip` is not a non-negative integer,
 *   or `order` is not an object of identifier keys to `ASC`/`DESC`.
 * @throws RangeError when `maxTake` itself is not a positive integer (a configuration error).
 */
function parseListRelationArgs(raw, options) {
    const { maxTake, field } = options;
    if (!Number.isInteger(maxTake) || maxTake < 1) {
        throw new RangeError(`maxListTake must be a positive integer (list ${field}).`);
    }
    let take;
    if (!isAbsent(raw.take)) {
        if (typeof raw.take !== "number" || !Number.isInteger(raw.take) || raw.take < 1 || raw.take > maxTake) {
            throw new list_relation_errors_1.ListRelationArgumentError(field, `take must be an integer from 1 to ${maxTake}`);
        }
        take = raw.take;
    }
    let skip;
    if (!isAbsent(raw.skip)) {
        if (typeof raw.skip !== "number" || !Number.isSafeInteger(raw.skip) || raw.skip < 0) {
            throw new list_relation_errors_1.ListRelationArgumentError(field, "skip must be a non-negative integer");
        }
        skip = raw.skip;
    }
    let order;
    if (!isAbsent(raw.order)) {
        if (!isRecord(raw.order)) {
            throw new list_relation_errors_1.ListRelationArgumentError(field, "order must be an object of field names to ASC or DESC");
        }
        order = {};
        for (const [key, direction] of Object.entries(raw.order)) {
            if (!ORDER_KEY_PATTERN.test(key)) {
                throw new list_relation_errors_1.ListRelationArgumentError(field, "order keys must be field names");
            }
            if (isAbsent(direction))
                continue;
            if (!isSortDirection(direction)) {
                throw new list_relation_errors_1.ListRelationArgumentError(field, "order directions must be ASC or DESC");
            }
            order[key] = direction;
        }
    }
    return {
        ...(take !== undefined && { take }),
        ...(skip !== undefined && { skip }),
        ...(order !== undefined && { order }),
    };
}
//# sourceMappingURL=list-relation-args.util.js.map