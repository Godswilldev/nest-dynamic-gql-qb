import type { DataSource, EntityManager, ObjectLiteral, SelectQueryBuilder } from "typeorm";
import {
  LIST_PARENT_KEY_ALIAS,
  LIST_PARENT_KEYS_PARAMETER,
  LIST_ROW_NUMBER_ALIAS,
  type AliasMeta,
  type BuildQueryResult,
  type ListRelationPlan,
} from "./query-builder-from-selection.util";
import { reshapeRawRowsToNested } from "./reshape-rows.util";

type Row = Record<string, unknown>;

const RANKED_ALIAS = "ranked";

function isRow(value: unknown): value is Row {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The relation keys leading from the root alias to `alias` (empty for the root). */
function pathToAlias(alias: string, aliasMetaList: ReadonlyArray<AliasMeta>): string[] {
  const byAlias = new Map(aliasMetaList.map((meta) => [meta.alias, meta]));
  const path: string[] = [];
  let current = byAlias.get(alias);
  while (current?.parentAlias !== undefined && current.relationKey !== undefined) {
    path.unshift(current.relationKey);
    current = byAlias.get(current.parentAlias);
  }
  return path;
}

/** Every object produced for `alias`, walking down to-one relations from the root rows. */
function objectsAtAlias(rows: ReadonlyArray<Row>, alias: string, aliasMetaList: ReadonlyArray<AliasMeta>): Row[] {
  let objects: Row[] = [...rows];
  for (const key of pathToAlias(alias, aliasMetaList)) {
    objects = objects.flatMap((object) => {
      const next = object[key];
      return isRow(next) ? [next] : [];
    });
  }
  return objects;
}

// Keys come back from the driver as numbers or strings depending on the column type; compare them as strings.
function keyOf(value: unknown): string | undefined {
  return value === null || value === undefined ? undefined : String(value);
}

/** Wraps a paged list query so `skip`/`take` count rows per parent (ROW_NUMBER is computed in the inner query). */
function pagedQuery(
  inner: SelectQueryBuilder<ObjectLiteral>,
  window: NonNullable<ListRelationPlan["window"]>,
  manager: DataSource | EntityManager,
): SelectQueryBuilder<ObjectLiteral> {
  // Subquery-in-FROM as documented by TypeORM ("Using subqueries"): getQuery() keeps named parameters, which the
  // outer builder binds after setParameters().
  const outer = manager
    .createQueryBuilder()
    .select("*")
    .from(`(${inner.getQuery()})`, RANKED_ALIAS)
    .setParameters(inner.getParameters());
  const rowNumber = `${outer.escape(RANKED_ALIAS)}.${outer.escape(LIST_ROW_NUMBER_ALIAS)}`;
  outer.where(`${rowNumber} > :listSkip`, { listSkip: window.skip });
  if (window.take !== undefined) outer.andWhere(`${rowNumber} <= :listLast`, { listLast: window.skip + window.take });
  return outer.orderBy(rowNumber, "ASC");
}

async function loadListRelation(
  rows: ReadonlyArray<Row>,
  aliasMetaList: ReadonlyArray<AliasMeta>,
  plan: ListRelationPlan,
  manager: DataSource | EntityManager,
): Promise<void> {
  const parents = objectsAtAlias(rows, plan.parentAlias, aliasMetaList);
  const parentKeys = [...new Set(parents.map((parent) => keyOf(parent[plan.parentKeyPropertyName])).filter((key) => key !== undefined))];

  const childrenByParentKey = new Map<string, Row[]>();
  if (parentKeys.length > 0) {
    const { query } = plan;
    query.qb.setParameter(LIST_PARENT_KEYS_PARAMETER, parentKeys);
    const statement = plan.window ? pagedQuery(query.qb, plan.window, manager) : query.qb;
    const rawRows = await statement.getRawMany<Row>();

    // Group before reshaping: with many-to-many the same child row can belong to several parents.
    const rawRowsByParentKey = new Map<string, Row[]>();
    for (const rawRow of rawRows) {
      const key = keyOf(rawRow[LIST_PARENT_KEY_ALIAS]);
      if (key === undefined) continue;
      const group = rawRowsByParentKey.get(key) ?? [];
      group.push(rawRow);
      rawRowsByParentKey.set(key, group);
    }

    const allChildren: Row[] = [];
    for (const [key, group] of rawRowsByParentKey) {
      const children = reshapeRawRowsToNested(group, query.aliasMetaList, query.rootAlias, query.rootPrimaryKeyNames);
      childrenByParentKey.set(key, children);
      allChildren.push(...children);
    }

    // Nested lists: one more query per nested list relation for all children of all parents together.
    await loadListRelations(allChildren, query, manager);
  }

  for (const parent of parents) {
    const key = keyOf(parent[plan.parentKeyPropertyName]);
    parent[plan.fieldName] = [...((key !== undefined && childrenByParentKey.get(key)) || [])];
  }
}

/**
 * Loads every list relation of `query` into `rows` (the reshaped result of `query`), one query per list relation,
 * recursively, then removes the key columns that were selected only to make those queries. Mutates `rows`.
 */
export async function loadListRelations(
  rows: ReadonlyArray<Row>,
  query: Pick<BuildQueryResult, "aliasMetaList" | "listRelations">,
  manager: DataSource | EntityManager,
): Promise<void> {
  if (query.listRelations.length === 0) return;

  // Sequential on purpose: an EntityManager may be bound to one QueryRunner (one connection), which runs one
  // statement at a time anyway.
  for (const plan of query.listRelations) {
    await loadListRelation(rows, query.aliasMetaList, plan, manager);
  }

  for (const meta of query.aliasMetaList) {
    const hidden = meta.hiddenPropertyNames ?? [];
    if (hidden.length === 0) continue;
    for (const object of objectsAtAlias(rows, meta.alias, query.aliasMetaList)) {
      for (const propertyName of hidden) delete object[propertyName];
    }
  }
}
