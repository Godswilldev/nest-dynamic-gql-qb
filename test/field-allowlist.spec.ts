import type { ResolveTree } from "graphql-parse-resolve-info";
import {
  assertSelectionAllowed,
  assertValidFieldAllowlists,
  FieldNotAllowedError,
  MissingFieldAllowlistError,
  resolveFieldAllowlist,
  type FieldAllowlist,
  type SelectionTree,
} from "../src";

/** Builds a ResolveTree node the way graphql-parse-resolve-info does: keyed by alias, carrying the real field name. */
function field(name: string, children: Record<string, SelectionTree> = {}, alias = name): ResolveTree {
  return { name, alias, args: {}, fieldsByTypeName: children };
}

function tree(...nodes: ResolveTree[]): SelectionTree {
  return Object.fromEntries(nodes.map((node) => [node.alias, node]));
}

const VIEWER: FieldAllowlist = {
  EnvironmentObject: ["id", "name", "country", "services"],
  CountryObject: ["name"],
  ServiceObject: ["name", "deployments"],
  DeploymentObject: ["commitSha"],
};

describe("assertSelectionAllowed", () => {
  it("accepts a selection made only of allowed fields, at every depth", () => {
    const selection = tree(
      field("name"),
      field("country", { CountryObject: tree(field("name")) }),
      field("services", { ServiceObject: tree(field("name"), field("deployments", { DeploymentObject: tree(field("commitSha")) })) }),
    );
    expect(() => assertSelectionAllowed(selection, "EnvironmentObject", VIEWER)).not.toThrow();
  });

  it("rejects a disallowed root field", () => {
    expect(() => assertSelectionAllowed(tree(field("name"), field("kind")), "EnvironmentObject", VIEWER)).toThrow(
      FieldNotAllowedError,
    );
  });

  it("rejects a disallowed field on a to-one relation", () => {
    const selection = tree(field("country", { CountryObject: tree(field("code")) }));
    expect(() => assertSelectionAllowed(selection, "EnvironmentObject", VIEWER)).toThrow(FieldNotAllowedError);
  });

  it("rejects a disallowed field inside a list relation", () => {
    const selection = tree(field("services", { ServiceObject: tree(field("port")) }));
    expect(() => assertSelectionAllowed(selection, "EnvironmentObject", VIEWER)).toThrow(FieldNotAllowedError);
  });

  it("rejects a disallowed relation nested inside a list relation", () => {
    const selection = tree(field("services", { ServiceObject: tree(field("environment", { EnvironmentObject: tree(field("id")) })) }));
    expect(() => assertSelectionAllowed(selection, "EnvironmentObject", VIEWER)).toThrow(FieldNotAllowedError);
  });

  it("rejects every field of a type the allowlist does not mention", () => {
    expect(() => assertSelectionAllowed(tree(field("label")), "TagObject", VIEWER)).toThrow(FieldNotAllowedError);
  });

  it("checks the real field name, so an alias cannot smuggle a disallowed field", () => {
    expect(() => assertSelectionAllowed(tree(field("kind", {}, "name")), "EnvironmentObject", VIEWER)).toThrow(
      FieldNotAllowedError,
    );
  });

  it("checks every possible type of a union or interface selection", () => {
    const selection = tree(
      field("country", { CountryObject: tree(field("name")), RegionObject: tree(field("name")) }),
    );
    expect(() => assertSelectionAllowed(selection, "EnvironmentObject", VIEWER)).toThrow(FieldNotAllowedError);
  });

  it("always allows __typename, which carries no data", () => {
    expect(() => assertSelectionAllowed(tree(field("__typename"), field("name")), "EnvironmentObject", VIEWER)).not.toThrow();
  });

  it("does not treat inherited object keys as allowlist entries", () => {
    expect(() => assertSelectionAllowed(tree(field("toString")), "EnvironmentObject", VIEWER)).toThrow(FieldNotAllowedError);
    expect(() => assertSelectionAllowed(tree(field("name")), "constructor", VIEWER)).toThrow(FieldNotAllowedError);
  });

  it("names the type and field in the error (both come from the client's own query)", () => {
    expect(() => assertSelectionAllowed(tree(field("kind")), "EnvironmentObject", VIEWER)).toThrow(/EnvironmentObject\.kind/);
  });

  it("accepts an empty selection", () => {
    expect(() => assertSelectionAllowed({}, "EnvironmentObject", VIEWER)).not.toThrow();
  });
});

describe("resolveFieldAllowlist", () => {
  const configured = { VIEWER, EXTERNAL_VIEWER: { EnvironmentObject: ["name"] } };

  it("enforces nothing when no allowlist is configured and no role is given (backward compatible)", () => {
    expect(resolveFieldAllowlist({})).toBeUndefined();
  });

  it("returns the role's allowlist", () => {
    expect(resolveFieldAllowlist({ role: "VIEWER", fieldAllowlists: configured })).toBe(VIEWER);
  });

  it("supports a new role by configuration alone", () => {
    expect(resolveFieldAllowlist({ role: "EXTERNAL_VIEWER", fieldAllowlists: configured })).toEqual({ EnvironmentObject: ["name"] });
  });

  it.each([undefined, ""])("fails closed when allowlists are configured but the role is %p", (role) => {
    expect(() => resolveFieldAllowlist({ ...(role !== undefined && { role }), fieldAllowlists: configured })).toThrow(
      MissingFieldAllowlistError,
    );
  });

  it.each(["ADMIN", "viewer", "constructor", "__proto__", "toString"])("fails closed for unknown role %p", (role) => {
    expect(() => resolveFieldAllowlist({ role, fieldAllowlists: configured })).toThrow(MissingFieldAllowlistError);
  });

  it("fails closed when a role is given but no allowlists are configured", () => {
    expect(() => resolveFieldAllowlist({ role: "VIEWER" })).toThrow(MissingFieldAllowlistError);
  });

  it("uses a per-call allowlist over the configured ones", () => {
    const perCall: FieldAllowlist = { EnvironmentObject: ["id"] };
    expect(resolveFieldAllowlist({ fieldAllowlist: perCall, role: "VIEWER", fieldAllowlists: configured })).toBe(perCall);
    expect(resolveFieldAllowlist({ fieldAllowlist: perCall })).toBe(perCall);
  });

  it("does not echo the role in its error message", () => {
    expect(() => resolveFieldAllowlist({ role: "SECRET_ROLE", fieldAllowlists: configured })).not.toThrow(/SECRET_ROLE/);
  });
});

describe("assertValidFieldAllowlists", () => {
  it("accepts well-formed allowlists", () => {
    expect(() => assertValidFieldAllowlists({ VIEWER })).not.toThrow();
  });

  it.each([
    ["a role mapped to a non-object", { VIEWER: "all" }],
    ["a type mapped to a non-array", { VIEWER: { EnvironmentObject: "name" } }],
    ["a non-string field name", { VIEWER: { EnvironmentObject: ["name", 3] } }],
    ["an empty role name", { "": VIEWER }],
  ])("rejects %s at boot", (_case, allowlists) => {
    expect(() => assertValidFieldAllowlists(allowlists)).toThrow(TypeError);
  });
});
