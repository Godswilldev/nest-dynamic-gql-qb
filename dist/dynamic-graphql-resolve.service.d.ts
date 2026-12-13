import { DataSource, EntityManager } from "typeorm";
import { GraphQLResolveInfo } from "graphql";
import { type GraphqlEntityTarget } from "./graphql-entity.registry";
import { SelectionTree } from "./selection-parser.util";
import type { ListRelationArgsMapper } from "./list-relation-args.util";
export declare class DynamicGraphqlResolveService {
    private readonly dataSource;
    constructor(dataSource: DataSource);
    /**
     * Resolves a list of `entity` rows shaped by the GraphQL selection in `info`: one query for the root rows and its
     * to-one relations, plus one batched query per requested list relation (one-to-many, many-to-many), at any depth.
     *
     * @typeParam A - the resolver's args, passed to `where`.
     * @typeParam TResult - the row shape the caller expects (e.g. its GraphQL object type). Defaults to a plain record.
     * @throws ListRelationArgumentError when a list field's `take`, `skip` or `order` is invalid (before any query).
     * @throws UnsupportedListRelationError when a requested list relation cannot be batched (before any query).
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
    }): Promise<TResult[]>;
}
//# sourceMappingURL=dynamic-graphql-resolve.service.d.ts.map