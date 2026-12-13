import type { Logger } from "typeorm";

/**
 * Records every SQL statement TypeORM sends, so tests can assert how many queries a request costs
 * and which columns each statement selects.
 */
export class QueryRecorder implements Logger {
  private readonly recorded: string[] = [];

  get queries(): ReadonlyArray<string> {
    return this.recorded;
  }

  reset(): void {
    this.recorded.length = 0;
  }

  logQuery(query: string): void {
    this.recorded.push(query);
  }

  logQueryError(): void {}
  logQuerySlow(): void {}
  logSchemaBuild(): void {}
  logMigration(): void {}
  log(): void {}
}

/** Column names in the outermost SELECT list that reads real columns (skips a `SELECT *` wrapper). */
export function selectedColumns(sql: string): ReadonlySet<string> {
  const selectLists = [...sql.matchAll(/SELECT (.+?) FROM /gs)].map((match) => match[1] ?? "");
  const selectList = selectLists.find((list) => list.trim() !== "*") ?? "";
  return new Set([...selectList.matchAll(/"[^"]+"\."([^"]+)"/g)].map((match) => match[1] ?? ""));
}

/** The statements that read from the given table (as the FROM target). */
export function queriesFrom(queries: ReadonlyArray<string>, table: string): ReadonlyArray<string> {
  return queries.filter((sql) => new RegExp(`FROM "${table}"`).test(sql));
}
