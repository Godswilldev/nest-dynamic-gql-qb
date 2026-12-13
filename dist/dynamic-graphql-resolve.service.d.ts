import { DataSource, EntityManager } from "typeorm";
import { GraphQLResolveInfo } from "graphql";
import { type GraphqlEntityTarget } from "./graphql-entity.registry";
import { SelectionTree } from "./selection-parser.util";
import type { DynamicGraphqlModuleOptions } from "./auto-register-entities.util";
import { type FieldAllowlist } from "./field-allowlist.util";
import type { ListRelationArgsMapper } from "./list-relation-args.util";
export declare class DynamicGraphqlResolveService {
    private readonly dataSource;
    private readonly options;
    constructor(dataSource: DataSource, options?: DynamicGraphqlModuleOptions | null);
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
    resolveEntity<A = Record<string, unknown>, TResult extends object = Record<string, unknown>>(params: {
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
    }): Promise<TResult[]>;
}
//# sourceMappingURL=dynamic-graphql-resolve.service.d.ts.map