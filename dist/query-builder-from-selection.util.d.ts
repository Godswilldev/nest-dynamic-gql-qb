import { DataSource, EntityManager, EntityTarget, ObjectLiteral } from "typeorm";
import type { SelectionTree } from "./selection-parser.util";
import { SelectQueryBuilder } from "typeorm/query-builder/SelectQueryBuilder";
import { type FieldAllowlist } from "./field-allowlist.util";
import { type ListRelationArgsMapper } from "./list-relation-args.util";
export interface AliasMeta {
    alias: string;
    relationKey?: string;
    parentAlias?: string;
    entityPropertyNames: string[];
    /** Selected only to key a list relation's batched query, not requested; removed from the result after loading. */
    hiddenPropertyNames?: string[];
}
/** Per-parent paging of a list relation, applied with ROW_NUMBER() so `take` counts rows per parent. */
export interface ListRelationWindow {
    readonly skip: number;
    readonly take?: number;
}
/**
 * One list relation (one-to-many or many-to-many) found in the selection. It is loaded by one extra query, after the
 * query that produces its parents, filtered by `<parent key> IN (:...parentKeys)`.
 */
export interface ListRelationPlan {
    /** Where the loaded array is put on each parent object (the GraphQL field name). */
    readonly fieldName: string;
    /** `<ParentGraphqlType>.<field>`, for error messages. */
    readonly field: string;
    /** The alias (in the parent query) whose objects own this list. */
    readonly parentAlias: string;
    /** The parent entity property whose value each child row is keyed by. */
    readonly parentKeyPropertyName: string;
    /** The child query, with the parent-keys parameter still unbound. Its own list relations nest inside it. */
    readonly query: BuildQueryResult;
    /** Set when the list has `take` or `skip`. */
    readonly window?: ListRelationWindow;
}
export interface BuildQueryResult {
    rootAlias: string;
    qb: SelectQueryBuilder<ObjectLiteral>;
    aliasMetaList: AliasMeta[];
    rootPrimaryKeyNames: string[];
    /** List relations in the selection; each costs one more query, whatever the number of parent rows. */
    listRelations: ListRelationPlan[];
}
export type NestedWhereValue = string | number | boolean | null | unknown[] | {
    [key: string]: NestedWhereValue;
};
export type NestedWhere = {
    [key: string]: NestedWhereValue;
};
/** Which columns the root alias always selects in addition to the requested ones. */
export type RootSelect = "base-columns" | "primary-keys";
/** Raw-row alias of the parent key in a list relation's query. */
export declare const LIST_PARENT_KEY_ALIAS = "__parent_key";
/** Raw-row alias of the per-parent row number in a paged list relation's query. */
export declare const LIST_ROW_NUMBER_ALIAS = "__row_number";
/** Name of the parameter that receives the parent keys of a list relation's query. */
export declare const LIST_PARENT_KEYS_PARAMETER = "parentKeys";
interface BuildQueryOptions<T extends ObjectLiteral> {
    entityClass: EntityTarget<T>;
    graphqlTypeName: string;
    selectionTree: SelectionTree;
    rootAlias?: string;
    where?: NestedWhere;
    /**
     * Provide either dataSource or entityManager.
     * entityManager takes precedence and should be used for multi-tenant setups
     * where a QueryRunner has already set the correct search_path.
     */
    dataSource?: DataSource;
    entityManager?: EntityManager;
    /** Default `base-columns` (backward compatible). List relation queries use `primary-keys`. */
    rootSelect?: RootSelect;
    /** Reads list options from a list field's GraphQL args. Default reads `take`, `skip` and `order`. */
    listRelationArgs?: ListRelationArgsMapper;
    /** Upper bound for `take` on any list relation. Default {@link DEFAULT_MAX_LIST_TAKE}. */
    maxListTake?: number;
    /** When set, list `order` keys must be allowed fields. (Selections are checked by `assertSelectionAllowed`.) */
    fieldAllowlist?: FieldAllowlist;
}
/**
 * Builds the query for the root of a selection: requested columns, `leftJoin`s for to-one relations, and a plan per
 * list relation (built recursively, so every list's arguments and shape are validated before any query runs).
 *
 * @throws ListRelationArgumentError when a list field's arguments are invalid.
 * @throws UnsupportedListRelationError when a list relation cannot be loaded as one batched query.
 */
export declare function buildQueryBuilderFromSelection<T extends ObjectLiteral>(params: BuildQueryOptions<T>): BuildQueryResult;
export {};
//# sourceMappingURL=query-builder-from-selection.util.d.ts.map