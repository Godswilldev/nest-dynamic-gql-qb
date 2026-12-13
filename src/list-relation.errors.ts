/**
 * A list relation's arguments (`take`, `skip`, `order`) are invalid. Thrown before any query runs.
 * The message names the field and the rule, never the offending value, so it is safe to show to a client.
 */
export class ListRelationArgumentError extends Error {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super(`Invalid arguments for list ${field}: ${reason}.`);
    this.name = "ListRelationArgumentError";
  }
}

/**
 * The selection asks for a list relation this library cannot load as one batched query (for example one keyed by a
 * composite key). Thrown before any query runs, instead of returning wrong or partial data.
 */
export class UnsupportedListRelationError extends Error {
  constructor(
    readonly field: string,
    readonly reason: string,
  ) {
    super(`List ${field} is not supported: ${reason}.`);
    this.name = "UnsupportedListRelationError";
  }
}
