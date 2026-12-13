"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UnsupportedListRelationError = exports.ListRelationArgumentError = void 0;
/**
 * A list relation's arguments (`take`, `skip`, `order`) are invalid. Thrown before any query runs.
 * The message names the field and the rule, never the offending value, so it is safe to show to a client.
 */
class ListRelationArgumentError extends Error {
    constructor(field, reason) {
        super(`Invalid arguments for list ${field}: ${reason}.`);
        this.field = field;
        this.reason = reason;
        this.name = "ListRelationArgumentError";
    }
}
exports.ListRelationArgumentError = ListRelationArgumentError;
/**
 * The selection asks for a list relation this library cannot load as one batched query (for example one keyed by a
 * composite key). Thrown before any query runs, instead of returning wrong or partial data.
 */
class UnsupportedListRelationError extends Error {
    constructor(field, reason) {
        super(`List ${field} is not supported: ${reason}.`);
        this.field = field;
        this.reason = reason;
        this.name = "UnsupportedListRelationError";
    }
}
exports.UnsupportedListRelationError = UnsupportedListRelationError;
//# sourceMappingURL=list-relation.errors.js.map