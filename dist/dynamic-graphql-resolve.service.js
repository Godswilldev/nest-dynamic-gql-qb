"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DynamicGraphqlResolveService = void 0;
const typeorm_1 = require("typeorm");
const common_1 = require("@nestjs/common");
const reshape_rows_util_1 = require("./reshape-rows.util");
const graphql_entity_registry_1 = require("./graphql-entity.registry");
const selection_parser_util_1 = require("./selection-parser.util");
const list_relation_loader_util_1 = require("./list-relation-loader.util");
const dynamic_graphql_constants_1 = require("./dynamic-graphql.constants");
const field_allowlist_util_1 = require("./field-allowlist.util");
const query_builder_from_selection_util_1 = require("./query-builder-from-selection.util");
let DynamicGraphqlResolveService = class DynamicGraphqlResolveService {
    constructor(dataSource, options = null) {
        this.dataSource = dataSource;
        this.options = options;
    }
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
    async resolveEntity(params) {
        const { info, take, args, skip, order, where, entity, returnTypeName, graphqlTypeName, entityManager, listRelationArgs, maxListTake, role, fieldAllowlist: callAllowlist, selectionTree: selectionTreeOverride, } = params;
        // Decided before anything else, so a caller without a usable allowlist never reaches the database.
        const fieldAllowlist = (0, field_allowlist_util_1.resolveFieldAllowlist)({
            ...(role !== undefined && { role }),
            ...(callAllowlist && { fieldAllowlist: callAllowlist }),
            ...(this.options?.fieldAllowlists && { fieldAllowlists: this.options.fieldAllowlists }),
        });
        if (!graphql_entity_registry_1.GRAPHQL_ENTITY_REGISTRY.has(graphqlTypeName)) {
            graphql_entity_registry_1.GRAPHQL_ENTITY_REGISTRY.set(graphqlTypeName, entity);
        }
        const selectionTree = selectionTreeOverride ?? (0, selection_parser_util_1.getSelectionTree)(info, returnTypeName ?? graphqlTypeName);
        const hasSelection = selectionTree && Object.keys(selectionTree).length > 0;
        if (fieldAllowlist)
            (0, field_allowlist_util_1.assertSelectionAllowed)(selectionTree, returnTypeName ?? graphqlTypeName, fieldAllowlist);
        const query = (0, query_builder_from_selection_util_1.buildQueryBuilderFromSelection)({
            graphqlTypeName,
            where: where(args),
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
        if (take != null)
            qb.limit(Number(take));
        if (skip != null)
            qb.offset(Number(skip));
        const rawRows = await qb.getRawMany();
        const rows = (0, reshape_rows_util_1.reshapeRawRowsToNested)(rawRows, aliasMetaList, rootAlias, rootPrimaryKeyNames);
        await (0, list_relation_loader_util_1.loadListRelations)(rows, query, entityManager ?? this.dataSource);
        // The rows are plain objects built from the runtime selection, which TypeScript cannot relate to TResult. The
        // caller names the shape it selected; this is the library's one cast, so callers never need their own.
        return rows;
    }
};
exports.DynamicGraphqlResolveService = DynamicGraphqlResolveService;
exports.DynamicGraphqlResolveService = DynamicGraphqlResolveService = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Optional)()),
    __param(1, (0, common_1.Inject)(dynamic_graphql_constants_1.DYNAMIC_GRAPHQL_OPTIONS)),
    __metadata("design:paramtypes", [typeorm_1.DataSource, Object])
], DynamicGraphqlResolveService);
//# sourceMappingURL=dynamic-graphql-resolve.service.js.map