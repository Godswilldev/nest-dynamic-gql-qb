import type { DataSource, EntityManager } from "typeorm";
import { type BuildQueryResult } from "./query-builder-from-selection.util";
type Row = Record<string, unknown>;
/**
 * Loads every list relation of `query` into `rows` (the reshaped result of `query`), one query per list relation,
 * recursively, then removes the key columns that were selected only to make those queries. Mutates `rows`.
 */
export declare function loadListRelations(rows: ReadonlyArray<Row>, query: Pick<BuildQueryResult, "aliasMetaList" | "listRelations">, manager: DataSource | EntityManager): Promise<void>;
export {};
//# sourceMappingURL=list-relation-loader.util.d.ts.map