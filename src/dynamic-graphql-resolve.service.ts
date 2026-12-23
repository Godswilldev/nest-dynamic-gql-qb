import { DataSource, EntityManager } from "typeorm";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { GraphQLResolveInfo } from "graphql";
import { reshapeRawRowsToNested } from "./reshape-rows.util";
import { GRAPHQL_ENTITY_REGISTRY, type GraphqlEntityTarget } from "./graphql-entity.registry";
import { getSelectionTree, SelectionTree } from "./selection-parser.util";
import { loadListRelations } from "./list-relation-loader.util";
import { DYNAMIC_GRAPHQL_OPTIONS } from "./dynamic-graphql.constants";
import type { DynamicGraphqlModuleOptions } from "./auto-register-entities.util";
import { assertSelectionAllowed, resolveFieldAllowlist, type FieldAllowlist } from "./field-allowlist.util";
import type { ListRelationArgsMapper } from "./list-relation-args.util";
import { buildQueryBuilderFromSelection, NestedWhere } from "./query-builder-from-selection.util";

@Injectable()
export class DynamicGraphqlResolveService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() @Inject(DYNAMIC_GRAPHQL_OPTIONS) private readonly options: DynamicGraphqlModuleOptions | null = null,
  ) {}

  /**
   * Resolves a list of `entity` rows shaped by the GraphQL selection in `info`: one query for the root rows and its
   * to-one relations, plus one batched query per requested list relation (one-to-many, many-to-many), at any depth.
   *
   * @typeParam A - the resolver's args, passed to `where`.
   * @typeParam TResult - the row shape the caller expects (e.g. its GraphQL object type). Defaults to a plain record.
   * @throws ListRelationArgumentError when a list field's `take`, `skip` or `order` is invalid (before any query).
   * @throws UnsupportedListRelationError when a requested list relation cannot be batched (before any query).
   * @throws FieldNotAllowedError when the selection (or a list `order`) uses a field outside the caller's allowlist.
   * @throws MissingFieldAllowlistError when allowlists are configured and `role` is missing or unknown.
   */
  async resolveEntity<A = Record<string, unknown>, TResult extends object = Record<string, unknown>>(params: {
    args: A;
    take?: number;
    skip?: number;
    entity: GraphqlEntityTarget;
    returnTypeName?: string;
    graphqlTypeName: string;
    info: GraphQLResolveInfo;
    where: (args: A) => object;
    order?: Record<string, "ASC" | "DESC">;
    /** Override the selection tree. Useful when the resolver returns a wrapper type (e.g. { data: StudentObject[] }). */
    selectionTree?: SelectionTree;
    /**
     * Scoped EntityManager from a QueryRunner that has already set the correct
     * search_path (e.g. from TenantService.run()). Required for multi-tenant
     * schema isolation — omit only for non-tenant queries (public schema).
     */
    entityManager?: EntityManager;
    /** Reads `take`/`skip`/`order` for list relations from their field args. Default reads args with those names. */
    listRelationArgs?: ListRelationArgsMapper;
    /** Largest `take` a list relation accepts. Default 100. */
    maxListTake?: number;
    /** The caller's role; selects its allowlist from `forRoot({ fieldAllowlists })`. Required once those are configured. */
    role?: string;
    /** An allowlist for this call only; takes precedence over `role`. */
    fieldAllowlist?: FieldAllowlist;
  }): Promise<TResult[]> {
    const {
      info,
      take,
      args,
      skip,
      order,
      where,
      entity,
      returnTypeName,
      graphqlTypeName,
      entityManager,
      listRelationArgs,
      maxListTake,
      role,
      fieldAllowlist: callAllowlist,
      selectionTree: selectionTreeOverride,
    } = params;

    // Decided before anything else, so a caller without a usable allowlist never reaches the database.
    const fieldAllowlist = resolveFieldAllowlist({
      ...(role !== undefined && { role }),
      ...(callAllowlist && { fieldAllowlist: callAllowlist }),
      ...(this.options?.fieldAllowlists && { fieldAllowlists: this.options.fieldAllowlists }),
    });

    if (!GRAPHQL_ENTITY_REGISTRY.has(graphqlTypeName)) {
      GRAPHQL_ENTITY_REGISTRY.set(graphqlTypeName, entity);
    }

    const selectionTree = selectionTreeOverride ?? getSelectionTree(info, returnTypeName ?? graphqlTypeName);
    const hasSelection = selectionTree && Object.keys(selectionTree).length > 0;
    if (fieldAllowlist) assertSelectionAllowed(selectionTree, returnTypeName ?? graphqlTypeName, fieldAllowlist);

    const query = buildQueryBuilderFromSelection({
      graphqlTypeName,
      where: where(args) as unknown as NestedWhere,
      dataSource: entityManager ? undefined : this.dataSource,
      entityManager,
      entityClass: entity,
      selectionTree: hasSelection ? selectionTree : { id: { name: "id", alias: "id", args: {}, fieldsByTypeName: {} } },
      ...(listRelationArgs && { listRelationArgs }),
      ...(maxListTake !== undefined && { maxListTake }),
      ...(fieldAllowlist && { fieldAllowlist }),
    });
    const { qb, aliasMetaList, rootAlias, rootPrimaryKeyNames } = query;

    if (order && Object.keys(order).length > 0) {
      // Metadata is schema-agnostic; use connection from entityManager or fall back to dataSource
      const ds = entityManager?.connection ?? this.dataSource;
      const metadata = ds.getMetadata(entity);
      for (const [propOrColumn, dir] of Object.entries(order)) {
        const col = metadata.findColumnWithPropertyName(propOrColumn);
        const orderColumn = col ? `${rootAlias}.${col.databaseName}` : `${rootAlias}.${propOrColumn}`;
        // orderBy() replaces the whole ORDER BY; addOrderBy() appends, so every key applies in the order given.
        qb.addOrderBy(orderColumn, dir);
      }
    }
    if (take != null) qb.limit(Number(take));
    if (skip != null) qb.offset(Number(skip));
    const rawRows = await qb.getRawMany<Record<string, unknown>>();
    const rows = reshapeRawRowsToNested(rawRows, aliasMetaList, rootAlias, rootPrimaryKeyNames);
    await loadListRelations(rows, query, entityManager ?? this.dataSource);
    // The rows are plain objects built from the runtime selection, which TypeScript cannot relate to TResult. The
    // caller names the shape it selected; this is the library's one cast, so callers never need their own.
    return rows as TResult[];
  }
}
