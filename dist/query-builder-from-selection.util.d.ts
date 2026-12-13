import { DataSource, EntityTarget, ObjectLiteral } from "typeorm";
import type { SelectionTree } from "./selection-parser.util";
import { SelectQueryBuilder } from "typeorm/query-builder/SelectQueryBuilder";
export interface AliasMeta {
    alias: string;
    relationKey?: string;
    parentAlias?: string;
    entityPropertyNames: string[];
}
export interface BuildQueryResult {
    rootAlias: string;
    qb: SelectQueryBuilder<ObjectLiteral>;
    aliasMetaList: AliasMeta[];
    rootPrimaryKeyNames: string[];
}
export type NestedWhereValue = string | number | boolean | null | unknown[] | {
    [key: string]: NestedWhereValue;
};
export type NestedWhere = {
    [key: string]: NestedWhereValue;
};
export declare function buildQueryBuilderFromSelection<T extends ObjectLiteral>(params: {
    dataSource: DataSource;
    entityClass: EntityTarget<T>;
    graphqlTypeName: string;
    selectionTree: SelectionTree;
    rootAlias?: string;
    where?: NestedWhere;
}): BuildQueryResult;
//# sourceMappingURL=query-builder-from-selection.util.d.ts.map