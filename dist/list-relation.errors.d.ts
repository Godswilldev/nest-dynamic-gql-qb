/**
 * A list relation's arguments (`take`, `skip`, `order`) are invalid. Thrown before any query runs.
 * The message names the field and the rule, never the offending value, so it is safe to show to a client.
 */
export declare class ListRelationArgumentError extends Error {
    readonly field: string;
    readonly reason: string;
    constructor(field: string, reason: string);
}
/**
 * The selection asks for a list relation this library cannot load as one batched query (for example one keyed by a
 * composite key). Thrown before any query runs, instead of returning wrong or partial data.
 */
export declare class UnsupportedListRelationError extends Error {
    readonly field: string;
    readonly reason: string;
    constructor(field: string, reason: string);
}
//# sourceMappingURL=list-relation.errors.d.ts.map