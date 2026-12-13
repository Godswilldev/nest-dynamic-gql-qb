import type { SelectionTree } from "./selection-parser.util";

/**
 * GraphQL type name → the field names a role may select on that type, e.g.
 * `{ EnvironmentObject: ["id", "name", "services"], ServiceObject: ["name"] }`.
 * A type that is not listed allows no fields. Relations are fields too: a list or to-one relation must be listed on
 * its parent type, and its own fields on its type.
 */
export type FieldAllowlist = Readonly<Record<string, ReadonlyArray<string>>>;

/** Role name → that role's allowlist. Adding a role is configuration only. */
export type FieldAllowlistsByRole = Readonly<Record<string, FieldAllowlist>>;

/** The selection asks for a field the caller's allowlist does not include. Thrown before any query runs. */
export class FieldNotAllowedError extends Error {
  constructor(
    readonly graphqlTypeName: string,
    readonly fieldName: string,
  ) {
    // Both names come from the caller's own query, so naming them reveals nothing new.
    super(`Field ${graphqlTypeName}.${fieldName} is not allowed.`);
    this.name = "FieldNotAllowedError";
  }
}

export type MissingFieldAllowlistReason = "MISSING_ROLE" | "UNKNOWN_ROLE";

/**
 * Allowlists are in force but none applies to this call (no role, or a role without an allowlist). Thrown instead of
 * allowing everything. The message never echoes the role.
 */
export class MissingFieldAllowlistError extends Error {
  constructor(readonly reason: MissingFieldAllowlistReason) {
    super(reason === "MISSING_ROLE" ? "A role is required to select fields." : "No field allowlist exists for this role.");
    this.name = "MissingFieldAllowlistError";
  }
}

// Own properties only: "constructor", "toString" or "__proto__" must never count as a role, type or field.
function ownValue<TValue>(record: Readonly<Record<string, TValue>>, key: string): TValue | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

export function isFieldAllowed(allowlist: FieldAllowlist, graphqlTypeName: string, fieldName: string): boolean {
  return ownValue(allowlist, graphqlTypeName)?.includes(fieldName) ?? false;
}

/**
 * Picks the allowlist for one call. Enforcement is opt-in: with no allowlists configured and none passed, it returns
 * `undefined` (allow all, as before allowlists existed). Once allowlists are in play it fails closed.
 *
 * @throws MissingFieldAllowlistError when allowlists are configured and the role is missing or unknown, or when a
 *   role is given but no allowlists are configured (the caller expects enforcement that does not exist).
 */
export function resolveFieldAllowlist(params: {
  readonly role?: string;
  readonly fieldAllowlist?: FieldAllowlist;
  readonly fieldAllowlists?: FieldAllowlistsByRole;
}): FieldAllowlist | undefined {
  const { role, fieldAllowlist, fieldAllowlists } = params;
  if (fieldAllowlist) return fieldAllowlist;
  if (!fieldAllowlists) {
    if (role !== undefined) throw new MissingFieldAllowlistError("UNKNOWN_ROLE");
    return undefined;
  }
  if (role === undefined || role === "") throw new MissingFieldAllowlistError("MISSING_ROLE");
  const allowlist = ownValue(fieldAllowlists, role);
  if (!allowlist) throw new MissingFieldAllowlistError("UNKNOWN_ROLE");
  return allowlist;
}

/**
 * Checks every field of a selection against the allowlist: real field names (aliases cannot hide a field), every
 * possible type of a union or interface, and every nested to-one and list relation.
 *
 * @throws FieldNotAllowedError on the first field that is not allowed.
 */
export function assertSelectionAllowed(selection: SelectionTree, graphqlTypeName: string, allowlist: FieldAllowlist): void {
  for (const node of Object.values(selection)) {
    // __typename is GraphQL metadata, not data.
    if (node.name === "__typename") continue;
    if (!isFieldAllowed(allowlist, graphqlTypeName, node.name)) {
      throw new FieldNotAllowedError(graphqlTypeName, node.name);
    }
    for (const [childTypeName, childSelection] of Object.entries(node.fieldsByTypeName ?? {})) {
      assertSelectionAllowed(childSelection, childTypeName, allowlist);
    }
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates allowlist configuration at boot, so a typo fails fast instead of denying (or allowing) at request time.
 *
 * @throws TypeError naming the role and type whose entry is malformed.
 */
export function assertValidFieldAllowlists(fieldAllowlists: unknown): asserts fieldAllowlists is FieldAllowlistsByRole {
  if (!isPlainRecord(fieldAllowlists)) throw new TypeError("fieldAllowlists must be an object of role names to allowlists.");
  for (const [role, allowlist] of Object.entries(fieldAllowlists)) {
    if (role === "") throw new TypeError("fieldAllowlists: role names must not be empty.");
    if (!isPlainRecord(allowlist)) throw new TypeError(`fieldAllowlists.${role} must be an object of GraphQL type names to field lists.`);
    for (const [typeName, fields] of Object.entries(allowlist)) {
      if (!Array.isArray(fields) || !fields.every((field) => typeof field === "string" && field !== "")) {
        throw new TypeError(`fieldAllowlists.${role}.${typeName} must be an array of field names.`);
      }
    }
  }
}
