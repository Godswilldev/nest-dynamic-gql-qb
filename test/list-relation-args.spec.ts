import {
  DEFAULT_MAX_LIST_TAKE,
  defaultListRelationArgsMapper,
  ListRelationArgumentError,
  parseListRelationArgs,
} from "../src";

const OPTIONS = { maxTake: DEFAULT_MAX_LIST_TAKE, field: "EnvironmentObject.services" };

describe("parseListRelationArgs", () => {
  it("returns no options when no list args are given", () => {
    expect(parseListRelationArgs({}, OPTIONS)).toEqual({});
  });

  it("treats null args as absent (GraphQL sends null for an explicitly null argument)", () => {
    expect(parseListRelationArgs({ take: null, skip: null, order: null }, OPTIONS)).toEqual({});
  });

  it("accepts a valid take, skip and order", () => {
    expect(parseListRelationArgs({ take: 10, skip: 5, order: { name: "DESC", id: "ASC" } }, OPTIONS)).toEqual({
      take: 10,
      skip: 5,
      order: { name: "DESC", id: "ASC" },
    });
  });

  it("accepts the null-prototype objects graphql-js builds for input objects", () => {
    const order: Record<string, unknown> = Object.create(null);
    order.name = "ASC";
    expect(parseListRelationArgs({ order }, OPTIONS)).toEqual({ order: { name: "ASC" } });
  });

  it("skips order fields whose direction is null (an optional input field sent as null)", () => {
    expect(parseListRelationArgs({ order: { name: null, port: "DESC" } }, OPTIONS)).toEqual({ order: { port: "DESC" } });
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "10", true])("rejects take = %p", (take) => {
    expect(() => parseListRelationArgs({ take }, OPTIONS)).toThrow(ListRelationArgumentError);
  });

  it("rejects take above maxTake", () => {
    expect(() => parseListRelationArgs({ take: DEFAULT_MAX_LIST_TAKE + 1 }, OPTIONS)).toThrow(ListRelationArgumentError);
  });

  it("honours a custom maxTake", () => {
    expect(parseListRelationArgs({ take: 500 }, { ...OPTIONS, maxTake: 500 })).toEqual({ take: 500 });
    expect(() => parseListRelationArgs({ take: 6 }, { ...OPTIONS, maxTake: 5 })).toThrow(ListRelationArgumentError);
  });

  it.each([0, -1, 2.5, Number.NaN])("refuses an invalid maxTake configuration (%p)", (maxTake) => {
    expect(() => parseListRelationArgs({}, { ...OPTIONS, maxTake })).toThrow(RangeError);
  });

  it.each([-1, 2.5, "1", Number.NaN])("rejects skip = %p", (skip) => {
    expect(() => parseListRelationArgs({ skip }, OPTIONS)).toThrow(ListRelationArgumentError);
  });

  it("accepts skip = 0", () => {
    expect(parseListRelationArgs({ skip: 0 }, OPTIONS)).toEqual({ skip: 0 });
  });

  it.each([["name"], [["name", "ASC"]], [42]])("rejects an order that is not an object (%p)", (order) => {
    expect(() => parseListRelationArgs({ order }, OPTIONS)).toThrow(ListRelationArgumentError);
  });

  it.each(["asc", "DROP", "", 1])("rejects order direction %p", (direction) => {
    expect(() => parseListRelationArgs({ order: { name: direction } }, OPTIONS)).toThrow(ListRelationArgumentError);
  });

  it.each(['name"; DROP TABLE services; --', "a.b", "1abc", "", "name desc"])("rejects order key %p", (key) => {
    expect(() => parseListRelationArgs({ order: { [key]: "ASC" } }, OPTIONS)).toThrow(ListRelationArgumentError);
  });

  it("names the field and keeps the message free of the offending value", () => {
    const attempt = () => parseListRelationArgs({ take: 1_000_000 }, OPTIONS);
    expect(attempt).toThrow(/EnvironmentObject\.services/);
    expect(attempt).not.toThrow(/1000000/);
  });
});

describe("defaultListRelationArgsMapper", () => {
  it("reads take, skip and order from the field's GraphQL arguments and ignores the rest", () => {
    expect(
      defaultListRelationArgsMapper(
        { take: 3, skip: 1, order: { name: "ASC" }, filter: "x" },
        { graphqlTypeName: "EnvironmentObject", fieldName: "services" },
      ),
    ).toEqual({ take: 3, skip: 1, order: { name: "ASC" } });
  });
});
