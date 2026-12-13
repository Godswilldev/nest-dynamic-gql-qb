export type SortDirection = "ASC" | "DESC";
/** Validated options for one list relation. `take` and `skip` apply per parent, not to the whole batch. */
export interface ListRelationArgs {
    readonly take?: number;
    readonly skip?: number;
    /** Keys are GraphQL field names of the list's element type; they are mapped to columns and checked against them. */
    readonly order?: Readonly<Record<string, SortDirection>>;
}
/** What a mapper extracts from a list field's GraphQL arguments. Always validated by `parseListRelationArgs`. */
export interface RawListRelationArgs {
    readonly take?: unknown;
    readonly skip?: unknown;
    readonly order?: unknown;
}
export interface ListRelationField {
    /** The GraphQL type that declares the list field, e.g. `EnvironmentObject`. */
    readonly graphqlTypeName: string;
    /** The list field's name, e.g. `services`. */
    readonly fieldName: string;
}
/** Turns a list field's GraphQL arguments into list options, for schemas that name them differently. */
export type ListRelationArgsMapper = (fieldArgs: Readonly<Record<string, unknown>>, field: ListRelationField) => RawListRelationArgs;
/** Matches the page-size ceiling most APIs use; raise it per call with `maxListTake`. */
export declare const DEFAULT_MAX_LIST_TAKE = 100;
/** Reads `take`, `skip` and `order` arguments from the list field. */
export declare const defaultListRelationArgsMapper: ListRelationArgsMapper;
/**
 * Validates list options taken from client-supplied GraphQL arguments.
 *
 * @throws ListRelationArgumentError when `take` is not an integer in 1..maxTake, `skip` is not a non-negative integer,
 *   or `order` is not an object of identifier keys to `ASC`/`DESC`.
 * @throws RangeError when `maxTake` itself is not a positive integer (a configuration error).
 */
export declare function parseListRelationArgs(raw: RawListRelationArgs, options: {
    readonly maxTake: number;
    readonly field: string;
}): ListRelationArgs;
//# sourceMappingURL=list-relation-args.util.d.ts.map