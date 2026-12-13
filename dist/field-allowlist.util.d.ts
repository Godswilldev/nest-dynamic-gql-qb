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
export declare class FieldNotAllowedError extends Error {
    readonly graphqlTypeName: string;
    readonly fieldName: string;
    constructor(graphqlTypeName: string, fieldName: string);
}
export type MissingFieldAllowlistReason = "MISSING_ROLE" | "UNKNOWN_ROLE";
/**
 * Allowlists are in force but none applies to this call (no role, or a role without an allowlist). Thrown instead of
 * allowing everything. The message never echoes the role.
 */
export declare class MissingFieldAllowlistError extends Error {
    readonly reason: MissingFieldAllowlistReason;
    constructor(reason: MissingFieldAllowlistReason);
}
export declare function isFieldAllowed(allowlist: FieldAllowlist, graphqlTypeName: string, fieldName: string): boolean;
/**
 * Picks the allowlist for one call. Enforcement is opt-in: with no allowlists configured and none passed, it returns
 * `undefined` (allow all, as before allowlists existed). Once allowlists are in play it fails closed.
 *
 * @throws MissingFieldAllowlistError when allowlists are configured and the role is missing or unknown, or when a
 *   role is given but no allowlists are configured (the caller expects enforcement that does not exist).
 */
export declare function resolveFieldAllowlist(params: {
    readonly role?: string;
    readonly fieldAllowlist?: FieldAllowlist;
    readonly fieldAllowlists?: FieldAllowlistsByRole;
}): FieldAllowlist | undefined;
/**
 * Checks every field of a selection against the allowlist: real field names (aliases cannot hide a field), every
 * possible type of a union or interface, and every nested to-one and list relation.
 *
 * @throws FieldNotAllowedError on the first field that is not allowed.
 */
export declare function assertSelectionAllowed(selection: SelectionTree, graphqlTypeName: string, allowlist: FieldAllowlist): void;
/**
 * Validates allowlist configuration at boot, so a typo fails fast instead of denying (or allowing) at request time.
 *
 * @throws TypeError naming the role and type whose entry is malformed.
 */
export declare function assertValidFieldAllowlists(fieldAllowlists: unknown): asserts fieldAllowlists is FieldAllowlistsByRole;
//# sourceMappingURL=field-allowlist.util.d.ts.map