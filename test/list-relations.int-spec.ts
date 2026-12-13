import type { GraphQLError } from "graphql";
import { ListRelationArgumentError, UnsupportedListRelationError } from "../src";
import { seedCountry, seedEnvironments, seedTags, tagEnvironment } from "./support/fixture.factory";
import { createGraphqlHarness, type GraphqlHarness } from "./support/graphql.harness";
import { queriesFrom, selectedColumns } from "./support/query.recorder";
import { truncateAll } from "./support/test-data-source";
import { Region } from "./fixtures/region.entity";
import { Service } from "./fixtures/service.entity";

/** Integration tests against a real Postgres (DATABASE_URL); run in CI, see README "Testing". */
describe("list relations (one-to-many and many-to-many) as batched queries", () => {
  let harness: GraphqlHarness;

  beforeAll(async () => {
    harness = await createGraphqlHarness();
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await truncateAll(harness.dataSource);
  });

  const firstError = (errors: ReadonlyArray<GraphQLError> | undefined): unknown => errors?.[0]?.originalError;

  describe("query count", () => {
    it.each([1, 50, 500])("root + one list relation costs 2 queries with %i parent rows", async (count) => {
      await seedEnvironments(harness.dataSource, { count, servicesPerEnvironment: 2 });

      const { result, queries } = await harness.run(`{ environments { name services { name } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(2);
      const environments = result.data?.environments as Array<{ services: unknown[] }>;
      expect(environments).toHaveLength(count);
      expect(environments.every((environment) => environment.services.length === 2)).toBe(true);
    });

    it("parent → children → grandchildren costs 3 queries", async () => {
      await seedEnvironments(harness.dataSource, { count: 20, servicesPerEnvironment: 3, deploymentsPerService: 2 });

      const { result, queries } = await harness.run(`{ environments { name services { name deployments { commitSha } } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(3);
      const environments = result.data?.environments as Array<{ services: Array<{ name: string; deployments: unknown[] }> }>;
      expect(environments[0]?.services[0]).toEqual({
        name: "svc-env-001-1",
        deployments: [{ commitSha: "svc-env-001-1-sha-1" }, { commitSha: "svc-env-001-1-sha-2" }],
      });
    });

    it("two list relations at the same level cost 1 + 2 queries", async () => {
      const [environment] = await seedEnvironments(harness.dataSource, { count: 3, servicesPerEnvironment: 2 });
      const tags = await seedTags(harness.dataSource, ["critical"]);
      if (!environment) throw new Error("seed failed");
      await tagEnvironment(harness.dataSource, environment, tags);

      const { result, queries } = await harness.run(`{ environments { name services { name } tags { label } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(3);
    });

    it("a selection with only to-one relations still costs 1 query (backward compatible)", async () => {
      const country = await seedCountry(harness.dataSource);
      await seedEnvironments(harness.dataSource, { count: 3, countryId: country.id });

      const { result, queries } = await harness.run(`{ environments { name country { code } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(1);
      expect(result.data?.environments).toEqual([
        { name: "env-001", country: { code: "TG" } },
        { name: "env-002", country: { code: "TG" } },
        { name: "env-003", country: { code: "TG" } },
      ]);
    });

    it("an empty parent set issues no child query", async () => {
      const { result, queries } = await harness.run(`{ environments { name services { name deployments { commitSha } } } }`);

      expect(result.errors).toBeUndefined();
      expect(result.data?.environments).toEqual([]);
      expect(queries).toHaveLength(1);
    });

    it("children with no grandchildren issue no grandchild query", async () => {
      await seedEnvironments(harness.dataSource, { count: 2 });

      const { result, queries } = await harness.run(`{ environments { name services { name deployments { commitSha } } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(2);
    });
  });

  describe("selected columns", () => {
    it("each statement selects only the requested columns plus the keys it needs", async () => {
      await seedEnvironments(harness.dataSource, { count: 2, servicesPerEnvironment: 2, deploymentsPerService: 1 });

      const { result, queries } = await harness.run(`{ environments { name services { name deployments { commitSha } } } }`);

      expect(result.errors).toBeUndefined();
      const [rootSql] = queriesFrom(queries, "environments");
      const [servicesSql] = queriesFrom(queries, "services");
      const [deploymentsSql] = queriesFrom(queries, "deployments");
      if (!rootSql || !servicesSql || !deploymentsSql) throw new Error(`missing statement in: ${queries.join("\n")}`);

      // Root: its primary key (always selected, documented) + requested columns. Never kind, never country_id.
      expect(selectedColumns(rootSql)).toEqual(new Set(["id", "name"]));
      // Child: its primary key (for grouping and nested lists) + the parent key + requested columns.
      expect(selectedColumns(servicesSql)).toEqual(new Set(["id", "environment_id", "name"]));
      // Grandchild: the database column name is used for a renamed property.
      expect(selectedColumns(deploymentsSql)).toEqual(new Set(["id", "service_id", "commit_sha"]));
    });

    it("child statements filter by the parent keys with one IN list and never join the parent table", async () => {
      await seedEnvironments(harness.dataSource, { count: 3, servicesPerEnvironment: 1 });

      const { queries } = await harness.run(`{ environments { name services { name } } }`);

      const [servicesSql] = queriesFrom(queries, "services");
      expect(servicesSql).toMatch(/"environment_id" IN \(/);
      expect(servicesSql).not.toMatch(/"environments"/);
    });

    it("the root statement never joins a list relation", async () => {
      await seedEnvironments(harness.dataSource, { count: 2, servicesPerEnvironment: 2 });

      const { queries } = await harness.run(`{ environments { name services { name } } }`);

      const [rootSql] = queriesFrom(queries, "environments");
      expect(rootSql).not.toMatch(/JOIN/);
    });
  });

  describe("result shape", () => {
    it("parents with no children get an empty array, not null or a missing key", async () => {
      await seedEnvironments(harness.dataSource, { count: 2 });

      const { result, raw } = await harness.run(`{ environments { name services { name } } }`);

      expect(result.errors).toBeUndefined();
      expect(raw.map((row) => row.services)).toEqual([[], []]);
    });

    it("stitches each child under its own parent, in the default primary-key order", async () => {
      await seedEnvironments(harness.dataSource, { count: 2, servicesPerEnvironment: 2 });

      const { result } = await harness.run(`{ environments { name services { name } } }`);

      expect(result.data?.environments).toEqual([
        { name: "env-001", services: [{ name: "svc-env-001-1" }, { name: "svc-env-001-2" }] },
        { name: "env-002", services: [{ name: "svc-env-002-1" }, { name: "svc-env-002-2" }] },
      ]);
    });

    it("excludes soft-deleted children", async () => {
      await seedEnvironments(harness.dataSource, { count: 1, servicesPerEnvironment: 2 });
      await harness.dataSource.getRepository(Service).softDelete({ name: "svc-env-001-1" });

      const { result } = await harness.run(`{ environments { services { name } } }`);

      expect(result.data?.environments).toEqual([{ services: [{ name: "svc-env-001-2" }] }]);
    });

    it("loads a list inside a to-one relation and does not leak the key it had to select", async () => {
      const country = await seedCountry(harness.dataSource);
      await seedEnvironments(harness.dataSource, { count: 2, countryId: country.id });

      const { result, queries, raw } = await harness.run(`{ environments { name country { name environments { name } } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(2);
      // country.id was selected only to key the batched query; it was not requested, so it is removed.
      expect(raw[0]?.country).toEqual({
        name: "Togo",
        environments: [expect.objectContaining({ name: "env-001" }), expect.objectContaining({ name: "env-002" })],
      });
    });
  });

  describe("root pagination", () => {
    it("returns the right page when children exist (no row multiplication)", async () => {
      await seedEnvironments(harness.dataSource, { count: 4, servicesPerEnvironment: 5 });

      const { result } = await harness.run(`{ environments(take: 2, skip: 1) { name services { name } } }`);

      expect(result.errors).toBeUndefined();
      const environments = result.data?.environments as Array<{ name: string; services: unknown[] }>;
      expect(environments.map((environment) => environment.name)).toEqual(["env-002", "env-003"]);
      expect(environments.map((environment) => environment.services.length)).toEqual([5, 5]);
    });
  });

  describe("list arguments", () => {
    it("orders and limits each parent's list independently (take applies per parent)", async () => {
      await seedEnvironments(harness.dataSource, { count: 2, servicesPerEnvironment: 4 });

      const { result, queries } = await harness.run(`{ environments { name services(order: { name: DESC }, take: 2) { name } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(2);
      expect(result.data?.environments).toEqual([
        { name: "env-001", services: [{ name: "svc-env-001-4" }, { name: "svc-env-001-3" }] },
        { name: "env-002", services: [{ name: "svc-env-002-4" }, { name: "svc-env-002-3" }] },
      ]);
    });

    it("skips within each parent's list", async () => {
      await seedEnvironments(harness.dataSource, { count: 2, servicesPerEnvironment: 3 });

      const { result } = await harness.run(`{ environments { services(order: { port: ASC }, skip: 1, take: 5) { port } } }`);

      expect(result.errors).toBeUndefined();
      expect(result.data?.environments).toEqual([
        { services: [{ port: 8002 }, { port: 8003 }] },
        { services: [{ port: 8002 }, { port: 8003 }] },
      ]);
    });

    it("accepts list arguments passed as variables", async () => {
      await seedEnvironments(harness.dataSource, { count: 1, servicesPerEnvironment: 3 });

      const { result } = await harness.run(
        `query ($take: Int) { environments { services(order: { id: DESC }, take: $take) { name } } }`,
        { take: 1 },
      );

      expect(result.errors).toBeUndefined();
      expect(result.data?.environments).toEqual([{ services: [{ name: "svc-env-001-3" }] }]);
    });

    it("rejects an order key that is not a column, before any query runs", async () => {
      await seedEnvironments(harness.dataSource, { count: 1, servicesPerEnvironment: 1 });

      const { result, queries } = await harness.run(`{ environments { services(order: { notAColumn: ASC }) { name } } }`);

      expect(firstError(result.errors)).toBeInstanceOf(ListRelationArgumentError);
      expect(queries).toHaveLength(0);
    });

    it.each([0, -1, 101])("rejects take = %i, before any query runs", async (take) => {
      await seedEnvironments(harness.dataSource, { count: 1, servicesPerEnvironment: 1 });

      const { result, queries } = await harness.run(`{ environments { services(take: ${take}) { name } } }`);

      expect(firstError(result.errors)).toBeInstanceOf(ListRelationArgumentError);
      expect(queries).toHaveLength(0);
    });

    it("rejects invalid arguments on a nested list too", async () => {
      await seedEnvironments(harness.dataSource, { count: 1, servicesPerEnvironment: 1 });

      const { result, queries } = await harness.run(`{ environments { services { deployments(skip: -1) { commitSha } } } }`);

      expect(firstError(result.errors)).toBeInstanceOf(ListRelationArgumentError);
      expect(queries).toHaveLength(0);
    });
  });

  describe("many-to-many through a join table", () => {
    it("loads the owning side with one query through the junction table", async () => {
      const [first, second, third] = await seedEnvironments(harness.dataSource, { count: 3 });
      const [critical, shared] = await seedTags(harness.dataSource, ["critical", "shared"]);
      if (!first || !second || !third || !critical || !shared) throw new Error("seed failed");
      await tagEnvironment(harness.dataSource, first, [critical, shared]);
      await tagEnvironment(harness.dataSource, second, [shared]);

      const { result, queries } = await harness.run(`{ environments { name tags { label } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(2);
      const [tagsSql] = queriesFrom(queries, "tags");
      expect(tagsSql).toMatch(/"environment_tags"/);
      expect(tagsSql).toMatch(/"environment_id" IN \(/);
      expect(selectedColumns(tagsSql ?? "")).toEqual(new Set(["id", "label", "environment_id"]));
      expect(result.data?.environments).toEqual([
        { name: "env-001", tags: [{ label: "critical" }, { label: "shared" }] },
        { name: "env-002", tags: [{ label: "shared" }] },
        { name: "env-003", tags: [] },
      ]);
    });

    it("loads the inverse side, giving a child shared by two parents to both", async () => {
      const [first, second] = await seedEnvironments(harness.dataSource, { count: 2 });
      const [critical, shared] = await seedTags(harness.dataSource, ["critical", "shared"]);
      if (!first || !second || !critical || !shared) throw new Error("seed failed");
      await tagEnvironment(harness.dataSource, first, [critical, shared]);
      await tagEnvironment(harness.dataSource, second, [shared]);

      const { result, queries } = await harness.run(`{ tags { label environments { name } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(2);
      expect(result.data?.tags).toEqual([
        { label: "critical", environments: [{ name: "env-001" }] },
        { label: "shared", environments: [{ name: "env-001" }, { name: "env-002" }] },
      ]);
    });

    it("fills a nested list under every occurrence of a shared child", async () => {
      const [first, second] = await seedEnvironments(harness.dataSource, { count: 2, servicesPerEnvironment: 1 });
      const [critical, shared] = await seedTags(harness.dataSource, ["critical", "shared"]);
      if (!first || !second || !critical || !shared) throw new Error("seed failed");
      await tagEnvironment(harness.dataSource, first, [critical, shared]);
      await tagEnvironment(harness.dataSource, second, [shared]);

      const { result, queries } = await harness.run(`{ tags { label environments { name services { name } } } }`);

      expect(result.errors).toBeUndefined();
      expect(queries).toHaveLength(3);
      expect(result.data?.tags).toEqual([
        { label: "critical", environments: [{ name: "env-001", services: [{ name: "svc-env-001-1" }] }] },
        {
          label: "shared",
          environments: [
            { name: "env-001", services: [{ name: "svc-env-001-1" }] },
            { name: "env-002", services: [{ name: "svc-env-002-1" }] },
          ],
        },
      ]);
    });

    it("applies take per parent on a many-to-many list", async () => {
      const [first, second] = await seedEnvironments(harness.dataSource, { count: 2 });
      const tags = await seedTags(harness.dataSource, ["a", "b", "c"]);
      if (!first || !second) throw new Error("seed failed");
      await tagEnvironment(harness.dataSource, first, tags);
      await tagEnvironment(harness.dataSource, second, tags);

      const { result } = await harness.run(`{ environments { tags(take: 2) { label } } }`);

      expect(result.errors).toBeUndefined();
      expect(result.data?.environments).toEqual([
        { tags: [{ label: "a" }, { label: "b" }] },
        { tags: [{ label: "a" }, { label: "b" }] },
      ]);
    });
  });

  describe("unsupported shapes and concurrency", () => {
    it("refuses a list relation keyed by a composite key, before any query runs", async () => {
      await harness.dataSource.getRepository(Region).save({ countryCode: "TG", code: "MAR", name: "Maritime" });

      const { result, queries } = await harness.run(`{ regions { code sites { name } } }`);

      expect(firstError(result.errors)).toBeInstanceOf(UnsupportedListRelationError);
      expect(queries).toHaveLength(0);
    });

    it("concurrent requests do not interfere with each other", async () => {
      await seedEnvironments(harness.dataSource, { count: 5, servicesPerEnvironment: 2, deploymentsPerService: 1 });
      const source = `{ environments { name services { name deployments { commitSha } } } }`;
      const expected = (await harness.run(source)).result.data;

      const runs = await Promise.all(Array.from({ length: 10 }, () => harness.run(source)));

      for (const run of runs) {
        expect(run.result.errors).toBeUndefined();
        expect(run.result.data).toEqual(expected);
      }
    });
  });
});
