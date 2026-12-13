"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIST_PARENT_KEYS_PARAMETER = exports.LIST_ROW_NUMBER_ALIAS = exports.LIST_PARENT_KEY_ALIAS = void 0;
exports.buildQueryBuilderFromSelection = buildQueryBuilderFromSelection;
const graphql_entity_registry_1 = require("./graphql-entity.registry");
const graphql_entity_registry_2 = require("./graphql-entity.registry");
const list_relation_errors_1 = require("./list-relation.errors");
const field_allowlist_util_1 = require("./field-allowlist.util");
const list_relation_args_util_1 = require("./list-relation-args.util");
const ROOT_ALIAS_DEFAULT = "root";
const BASE_ROOT_PROPERTY_NAMES = ["id", "createdAt", "updatedAt", "deletedAt", "rowId"];
/** Raw-row alias of the parent key in a list relation's query. */
exports.LIST_PARENT_KEY_ALIAS = "__parent_key";
/** Raw-row alias of the per-parent row number in a paged list relation's query. */
exports.LIST_ROW_NUMBER_ALIAS = "__row_number";
/** Name of the parameter that receives the parent keys of a list relation's query. */
exports.LIST_PARENT_KEYS_PARAMETER = "parentKeys";
const LIST_ROOT_ALIAS = "list";
const JUNCTION_ALIAS = "junction";
function getBaseRootSelectProperties(meta, rootSelect) {
    const order = [...meta.primaryColumns.map((c) => c.propertyName)];
    if (rootSelect === "primary-keys")
        return order;
    for (const name of BASE_ROOT_PROPERTY_NAMES) {
        if (!order.includes(name) && meta.columns.some((c) => c.propertyName === name))
            order.push(name);
    }
    return order;
}
function isPlainObject(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}
function applyNestedWhere(qb, where, rootAlias, rootMeta, aliasMetaList, dataSource) {
    const rootColumnNames = new Set(rootMeta.columns.map((c) => c.propertyName));
    const rootWhere = {};
    const relationWheres = [];
    for (const [key, value] of Object.entries(where)) {
        if (rootColumnNames.has(key)) {
            rootWhere[key] = value;
        }
        else if (isPlainObject(value)) {
            const rel = rootMeta.relations.find((r) => r.propertyName === key);
            if (rel && (rel.isManyToOne || rel.isOneToOne))
                relationWheres.push({ relationKey: key, value: value });
        }
    }
    const hasRoot = Object.keys(rootWhere).length > 0;
    const hasNested = relationWheres.length > 0 && relationWheres.some((r) => Object.keys(r.value).length > 0);
    if (hasRoot) {
        qb.where(rootWhere);
    }
    else if (hasNested) {
        qb.where("1 = 1");
    }
    let paramIndex = 0;
    for (const { relationKey, value } of relationWheres) {
        const meta = aliasMetaList.find((a) => a.relationKey === relationKey && a.parentAlias === rootAlias);
        if (!meta)
            continue;
        const nestedEntity = rootMeta.relations.find((r) => r.propertyName === relationKey)?.type;
        if (typeof nestedEntity !== "function")
            continue;
        const nestedMeta = dataSource.getMetadata(nestedEntity);
        for (const [propName, val] of Object.entries(value)) {
            const col = nestedMeta.findColumnWithPropertyName(propName);
            if (!col)
                continue;
            const paramName = `where_${paramIndex++}`;
            if (val === null) {
                qb.andWhere(`${meta.alias}.${col.databaseName} IS NULL`);
            }
            else if (Array.isArray(val)) {
                qb.andWhere(`${meta.alias}.${col.databaseName} IN (:...${paramName})`, { [paramName]: val });
            }
            else {
                qb.andWhere(`${meta.alias}.${col.databaseName} = :${paramName}`, { [paramName]: val });
            }
        }
    }
}
function ensureJoinsForWhere(qb, where, rootAlias, metadata, aliasMetaList, dataSource, aliasCounterRef) {
    const existingRelationKeys = new Set(aliasMetaList.filter((a) => a.parentAlias === rootAlias).map((a) => a.relationKey));
    for (const [key, value] of Object.entries(where)) {
        if (!isPlainObject(value))
            continue;
        const relation = metadata.relations.find((r) => r.propertyName === key);
        if (!relation || !(relation.isManyToOne || relation.isOneToOne))
            continue;
        if (existingRelationKeys.has(key))
            continue;
        const nestedTypeName = relation.inverseEntityMetadata.name;
        const nestedEntity = graphql_entity_registry_2.GRAPHQL_ENTITY_REGISTRY.get(nestedTypeName) ?? relation.type;
        if (typeof nestedEntity !== "function")
            continue;
        const nestedAlias = `a${aliasCounterRef.current++}`;
        qb.leftJoin(`${rootAlias}.${key}`, nestedAlias);
        aliasMetaList.push({
            alias: nestedAlias,
            entityPropertyNames: [],
            relationKey: key,
            parentAlias: rootAlias,
        });
        existingRelationKeys.add(key);
    }
}
function singleJoinColumn(columns, field) {
    const [column, ...rest] = columns;
    if (!column || rest.length > 0) {
        throw new list_relation_errors_1.UnsupportedListRelationError(field, "only relations keyed by a single column can be loaded as lists");
    }
    return column;
}
function referencedColumnOf(joinColumn, field) {
    if (!joinColumn.referencedColumn) {
        throw new list_relation_errors_1.UnsupportedListRelationError(field, "the relation's join column does not reference a column");
    }
    return joinColumn.referencedColumn;
}
/**
 * Works out which columns link a list's children to their parents. The column pairing mirrors TypeORM's own
 * many-to-many join (SelectQueryBuilder.createJoinExpression): owner side uses `joinColumns`/`inverseJoinColumns`,
 * the inverse side uses the owner's columns swapped.
 */
function resolveListLink(relation, field) {
    if (relation.isOneToMany) {
        const childSide = relation.inverseRelation;
        if (!childSide)
            throw new list_relation_errors_1.UnsupportedListRelationError(field, "the one-to-many relation has no inverse side");
        const childForeignKeyColumn = singleJoinColumn(childSide.joinColumns, field);
        return { kind: "foreign-key", childForeignKeyColumn, parentKeyColumn: referencedColumnOf(childForeignKeyColumn, field) };
    }
    const junction = relation.junctionEntityMetadata;
    if (!junction)
        throw new list_relation_errors_1.UnsupportedListRelationError(field, "the many-to-many relation has no junction table");
    const owner = relation.isOwning ? relation : relation.inverseRelation;
    if (!owner)
        throw new list_relation_errors_1.UnsupportedListRelationError(field, "the many-to-many relation has no owning side");
    const ownerSideColumn = singleJoinColumn(owner.joinColumns, field);
    const otherSideColumn = singleJoinColumn(owner.inverseJoinColumns, field);
    const junctionParentColumn = relation.isOwning ? ownerSideColumn : otherSideColumn;
    const junctionChildColumn = relation.isOwning ? otherSideColumn : ownerSideColumn;
    return {
        kind: "junction",
        junction,
        junctionParentColumn,
        junctionChildColumn,
        parentKeyColumn: referencedColumnOf(junctionParentColumn, field),
        childKeyColumn: referencedColumnOf(junctionChildColumn, field),
    };
}
/** Maps `order` keys (GraphQL field names) to child columns; appends the primary key so the order is total. */
function resolveListOrder(order, childMeta, childTypeName, field, fieldAllowlist) {
    const resolved = [];
    for (const [key, direction] of Object.entries(order ?? {})) {
        // Sorting by a hidden field would leak its values through the order of the rows.
        if (fieldAllowlist && !(0, field_allowlist_util_1.isFieldAllowed)(fieldAllowlist, childTypeName, key))
            throw new field_allowlist_util_1.FieldNotAllowedError(childTypeName, key);
        const column = childMeta.findColumnWithPropertyName((0, graphql_entity_registry_1.getEntityPropertyName)(childTypeName, key));
        if (!column)
            throw new list_relation_errors_1.ListRelationArgumentError(field, `"${key}" is not a sortable field`);
        resolved.push({ column, direction });
    }
    for (const primaryColumn of childMeta.primaryColumns) {
        if (!resolved.some((entry) => entry.column === primaryColumn))
            resolved.push({ column: primaryColumn, direction: "ASC" });
    }
    return resolved;
}
function resolveDataSource(params) {
    const dataSource = params.entityManager?.connection ?? params.dataSource;
    if (!dataSource)
        throw new Error("buildQueryBuilderFromSelection: provide either dataSource or entityManager");
    return dataSource;
}
/**
 * Builds the query for the root of a selection: requested columns, `leftJoin`s for to-one relations, and a plan per
 * list relation (built recursively, so every list's arguments and shape are validated before any query runs).
 *
 * @throws ListRelationArgumentError when a list field's arguments are invalid.
 * @throws UnsupportedListRelationError when a list relation cannot be loaded as one batched query.
 */
function buildQueryBuilderFromSelection(params) {
    const { entityClass, graphqlTypeName, selectionTree, rootAlias = ROOT_ALIAS_DEFAULT, where = {}, rootSelect = "base-columns", listRelationArgs = list_relation_args_util_1.defaultListRelationArgsMapper, maxListTake = list_relation_args_util_1.DEFAULT_MAX_LIST_TAKE, fieldAllowlist, } = params;
    // Resolve the effective DataSource — EntityManager.connection is the underlying DataSource.
    // Metadata operations (getMetadata, relation lookups) are schema-agnostic and safe to run
    // against the global DataSource even in multi-tenant mode.
    const dataSource = resolveDataSource(params);
    // T only types the caller's entity; rows are read raw, so the builder works over ObjectLiteral
    // (TypeORM's SelectQueryBuilder<T> is invariant in T).
    const target = entityClass;
    const metadata = dataSource.getMetadata(target);
    // When entityManager is provided, create the QB through it so the query executes
    // on the QueryRunner's connection (which has search_path already set).
    const repo = params.entityManager ? params.entityManager.getRepository(target) : dataSource.getRepository(target);
    const qb = repo.createQueryBuilder(rootAlias);
    qb.select([]);
    const aliasMetaList = [];
    const listRelations = [];
    const aliasCounterRef = { current: 0 };
    const columnByProp = new Map(metadata.columns.map((c) => [c.propertyName, c]));
    const relationByProp = new Map(metadata.relations.map((r) => [r.propertyName, r]));
    function planListRelation(plan) {
        const { relation, parentAlias, parentTypeName, fieldName, fieldNode } = plan;
        const field = `${parentTypeName}.${fieldName}`;
        const link = resolveListLink(relation, field);
        const args = (0, list_relation_args_util_1.parseListRelationArgs)(listRelationArgs(fieldNode.args ?? {}, { graphqlTypeName: parentTypeName, fieldName }), {
            maxTake: maxListTake,
            field,
        });
        const childMeta = relation.inverseEntityMetadata;
        const childTypeName = Object.keys(fieldNode.fieldsByTypeName ?? {})[0] ?? childMeta.name;
        const childTree = (fieldNode.fieldsByTypeName?.[childTypeName] ?? {});
        const order = resolveListOrder(args.order, childMeta, childTypeName, field, fieldAllowlist);
        const child = buildQueryBuilderFromSelection({
            // The relation decides the table; the GraphQL type name only drives field-name mapping.
            entityClass: childMeta.target,
            graphqlTypeName: childTypeName,
            selectionTree: childTree,
            rootAlias: LIST_ROOT_ALIAS,
            rootSelect: "primary-keys",
            ...(params.entityManager ? { entityManager: params.entityManager } : { dataSource }),
            listRelationArgs,
            maxListTake,
            ...(fieldAllowlist && { fieldAllowlist }),
        });
        const childQb = child.qb;
        const junctionAlias = childQb.escape(JUNCTION_ALIAS);
        let parentKeyExpression;
        if (link.kind === "foreign-key") {
            parentKeyExpression = `${LIST_ROOT_ALIAS}.${link.childForeignKeyColumn.databaseName}`;
        }
        else {
            // Joined by metadata name: a schema-qualified table path ("schema.table") would be read as "alias.relation".
            childQb.innerJoin(link.junction.name, JUNCTION_ALIAS, `${junctionAlias}.${childQb.escape(link.junctionChildColumn.databaseName)} = ${LIST_ROOT_ALIAS}.${link.childKeyColumn.databaseName}`);
            parentKeyExpression = `${junctionAlias}.${childQb.escape(link.junctionParentColumn.databaseName)}`;
        }
        childQb.addSelect(parentKeyExpression, exports.LIST_PARENT_KEY_ALIAS);
        childQb.andWhere(`${parentKeyExpression} IN (:...${exports.LIST_PARENT_KEYS_PARAMETER})`);
        const isPaged = args.take !== undefined || args.skip !== undefined;
        if (isPaged) {
            const orderSql = order.map(({ column, direction }) => `${LIST_ROOT_ALIAS}.${column.databaseName} ${direction}`).join(", ");
            childQb.addSelect(`ROW_NUMBER() OVER (PARTITION BY ${parentKeyExpression} ORDER BY ${orderSql})`, exports.LIST_ROW_NUMBER_ALIAS);
        }
        else {
            for (const { column, direction } of order)
                childQb.addOrderBy(`${LIST_ROOT_ALIAS}.${column.databaseName}`, direction);
        }
        return {
            fieldName,
            field,
            parentAlias,
            parentKeyPropertyName: link.parentKeyColumn.propertyName,
            query: child,
            ...(isPaged && { window: { skip: args.skip ?? 0, ...(args.take !== undefined && { take: args.take }) } }),
        };
    }
    function addSelectionsAndJoins(alias, meta, tree, gqlTypeName, relationKey, parentAlias) {
        const entityPropertyNames = [];
        const hiddenPropertyNames = [];
        aliasMetaList.push({
            alias,
            entityPropertyNames,
            hiddenPropertyNames,
            ...(relationKey && { relationKey }),
            ...(parentAlias && { parentAlias }),
        });
        const colMap = meta === metadata ? columnByProp : new Map(meta.columns.map((c) => [c.propertyName, c]));
        const relMap = meta === metadata ? relationByProp : new Map(meta.relations.map((r) => [r.propertyName, r]));
        const isRoot = parentAlias === undefined;
        if (isRoot) {
            const baseProps = getBaseRootSelectProperties(meta, rootSelect);
            for (const propName of baseProps) {
                const column = colMap.get(propName);
                if (column) {
                    const outputKey = `${alias}_${propName}`;
                    qb.addSelect(`${alias}.${column.databaseName}`, outputKey);
                    entityPropertyNames.push(propName);
                }
            }
        }
        const listKeyPropertyNames = [];
        for (const [fieldName, fieldNode] of Object.entries(tree)) {
            const propName = (0, graphql_entity_registry_1.getEntityPropertyName)(gqlTypeName, fieldName);
            if (isRoot && entityPropertyNames.includes(propName))
                continue;
            const column = colMap.get(propName);
            const relation = relMap.get(propName);
            if (column) {
                const dbName = column.databaseName;
                const outputKey = `${alias}_${propName}`;
                qb.addSelect(`${alias}.${dbName}`, outputKey);
                entityPropertyNames.push(propName);
            }
            else if (relation && (relation.isManyToOne || relation.isOneToOne)) {
                const nestedTypeName = relation.inverseEntityMetadata.name;
                const nestedEntity = graphql_entity_registry_2.GRAPHQL_ENTITY_REGISTRY.get(nestedTypeName) ?? relation.type;
                if (typeof nestedEntity !== "function")
                    continue;
                const nestedMeta = dataSource.getMetadata(nestedEntity);
                const nestedAlias = `a${aliasCounterRef.current++}`;
                qb.leftJoin(`${alias}.${propName}`, nestedAlias);
                const nestedTree = fieldNode?.fieldsByTypeName
                    ? fieldNode.fieldsByTypeName[Object.keys(fieldNode.fieldsByTypeName)[0]]
                    : {};
                addSelectionsAndJoins(nestedAlias, nestedMeta, nestedTree, nestedTypeName, fieldName, alias);
            }
            else if (relation && (relation.isOneToMany || relation.isManyToMany)) {
                // Lists never join into this query: a join would multiply rows and break LIMIT/OFFSET on the root.
                const plan = planListRelation({ relation, parentAlias: alias, parentTypeName: gqlTypeName, fieldName, fieldNode });
                listRelations.push(plan);
                listKeyPropertyNames.push(plan.parentKeyPropertyName);
            }
        }
        for (const propName of listKeyPropertyNames) {
            if (entityPropertyNames.includes(propName))
                continue;
            const column = colMap.get(propName);
            if (!column) {
                throw new list_relation_errors_1.UnsupportedListRelationError(`${gqlTypeName}`, `its key "${propName}" is not a column of the parent`);
            }
            qb.addSelect(`${alias}.${column.databaseName}`, `${alias}_${propName}`);
            entityPropertyNames.push(propName);
            hiddenPropertyNames.push(propName);
        }
    }
    addSelectionsAndJoins(rootAlias, metadata, selectionTree, graphqlTypeName);
    if (Object.keys(where).length > 0) {
        ensureJoinsForWhere(qb, where, rootAlias, metadata, aliasMetaList, dataSource, aliasCounterRef);
        applyNestedWhere(qb, where, rootAlias, metadata, aliasMetaList, dataSource);
    }
    const rootPrimaryKeyNames = metadata.primaryColumns.map((c) => c.propertyName);
    return { qb, aliasMetaList, rootAlias, rootPrimaryKeyNames, listRelations };
}
//# sourceMappingURL=query-builder-from-selection.util.js.map