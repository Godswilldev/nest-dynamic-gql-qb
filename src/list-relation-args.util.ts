import { ListRelationArgumentError } from "./list-relation.errors";

export type SortDirection = "ASC" | "DESC";

/** Validated options for one list relation. `take` and `skip` apply per parent, not to the whole batch. */
export interface ListRelationArgs {
  readonly take?: number;
  readonly skip?: number;
  /** Keys are GraphQL field names of the list's element type; they are mapped to columns and checked against them. */
  readonly order?: Readonly<Record<string, SortDirection>>;
}

/** What a mapper extracts from a list field's GraphQL arguments. Always validated by `parseListRelationArgs`. */
export interface RawListRelationArgs {
  readonly take?: unknown;
  readonly skip?: unknown;
  readonly order?: unknown;
}

export interface ListRelationField {
  /** The GraphQL type that declares the list field, e.g. `EnvironmentObject`. */
  readonly graphqlTypeName: string;
  /** The list field's name, e.g. `services`. */
  readonly fieldName: string;
}

/** Turns a list field's GraphQL arguments into list options, for schemas that name them differently. */
export type ListRelationArgsMapper = (fieldArgs: Readonly<Record<string, unknown>>, field: ListRelationField) => RawListRelationArgs;

/** Matches the page-size ceiling most APIs use; raise it per call with `maxListTake`. */
export const DEFAULT_MAX_LIST_TAKE = 100;

/** Reads `take`, `skip` and `order` arguments from the list field. */
export const defaultListRelationArgsMapper: ListRelationArgsMapper = (fieldArgs) => ({
  take: fieldArgs.take,
  skip: fieldArgs.skip,
  order: fieldArgs.order,
});

// Order keys become column lookups; anything that is not a plain identifier is refused before the lookup.
const ORDER_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

function isAbsent(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

// graphql-js builds input objects with a null prototype, so a plain-object check must accept both prototypes.
function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

function isSortDirection(value: unknown): value is SortDirection {
  return value === "ASC" || value === "DESC";
}

/**
 * Validates list options taken from client-supplied GraphQL arguments.
 *
 * @throws ListRelationArgumentError when `take` is not an integer in 1..maxTake, `skip` is not a non-negative integer,
 *   or `order` is not an object of identifier keys to `ASC`/`DESC`.
 * @throws RangeError when `maxTake` itself is not a positive integer (a configuration error).
 */
export function parseListRelationArgs(
  raw: RawListRelationArgs,
  options: { readonly maxTake: number; readonly field: string },
): ListRelationArgs {
  const { maxTake, field } = options;
  if (!Number.isInteger(maxTake) || maxTake < 1) {
    throw new RangeError(`maxListTake must be a positive integer (list ${field}).`);
  }

  let take: number | undefined;
  if (!isAbsent(raw.take)) {
    if (typeof raw.take !== "number" || !Number.isInteger(raw.take) || raw.take < 1 || raw.take > maxTake) {
      throw new ListRelationArgumentError(field, `take must be an integer from 1 to ${maxTake}`);
    }
    take = raw.take;
  }

  let skip: number | undefined;
  if (!isAbsent(raw.skip)) {
    if (typeof raw.skip !== "number" || !Number.isSafeInteger(raw.skip) || raw.skip < 0) {
      throw new ListRelationArgumentError(field, "skip must be a non-negative integer");
    }
    skip = raw.skip;
  }

  let order: Record<string, SortDirection> | undefined;
  if (!isAbsent(raw.order)) {
    if (!isRecord(raw.order)) {
      throw new ListRelationArgumentError(field, "order must be an object of field names to ASC or DESC");
    }
    order = {};
    for (const [key, direction] of Object.entries(raw.order)) {
      if (!ORDER_KEY_PATTERN.test(key)) {
        throw new ListRelationArgumentError(field, "order keys must be field names");
      }
      if (isAbsent(direction)) continue;
      if (!isSortDirection(direction)) {
        throw new ListRelationArgumentError(field, "order directions must be ASC or DESC");
      }
      order[key] = direction;
    }
  }

  return {
    ...(take !== undefined && { take }),
    ...(skip !== undefined && { skip }),
    ...(order !== undefined && { order }),
  };
}
