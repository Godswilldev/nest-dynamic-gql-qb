import { seedEnvironments } from "./support/fixture.factory";
import { createGraphqlHarness, type GraphqlHarness } from "./support/graphql.harness";
import { queriesFrom } from "./support/query.recorder";
import { truncateAll } from "./support/test-data-source";

/** Integration tests against a real Postgres (DATABASE_URL); run in CI, see README "Testing". */
describe("root order with several keys", () => {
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

  it("applies every order key, in the order given, instead of only the last", async () => {
    // Kinds alternate PROD, NON_PROD, PROD, NON_PROD; ordering by id alone would give env-004, env-003, env-002, env-001.
    await seedEnvironments(harness.dataSource, { count: 4 });

    const { result, queries } = await harness.run(`{ environments(order: { kind: ASC, id: DESC }) { name kind } }`);

    expect(result.errors).toBeUndefined();
    expect(result.data?.environments).toEqual([
      { name: "env-004", kind: "NON_PROD" },
      { name: "env-002", kind: "NON_PROD" },
      { name: "env-003", kind: "PROD" },
      { name: "env-001", kind: "PROD" },
    ]);
    const [rootQuery] = queriesFrom(queries, "environments");
    expect(rootQuery).toMatch(/ORDER BY "[^"]+"\."kind" ASC, "[^"]+"\."id" DESC/);
  });

  it("applies three keys in the order given", async () => {
    await seedEnvironments(harness.dataSource, { count: 4 });

    const { result, queries } = await harness.run(`{ environments(order: { kind: DESC, name: ASC, id: ASC }) { name } }`);

    expect(result.errors).toBeUndefined();
    expect(result.data?.environments).toEqual([{ name: "env-001" }, { name: "env-003" }, { name: "env-002" }, { name: "env-004" }]);
    const [rootQuery] = queriesFrom(queries, "environments");
    expect(rootQuery).toMatch(/ORDER BY "[^"]+"\."kind" DESC, "[^"]+"\."name" ASC, "[^"]+"\."id" ASC/);
  });

  it("still orders by a single key", async () => {
    await seedEnvironments(harness.dataSource, { count: 3 });

    const { result } = await harness.run(`{ environments(order: { name: DESC }) { name } }`);

    expect(result.errors).toBeUndefined();
    expect(result.data?.environments).toEqual([{ name: "env-003" }, { name: "env-002" }, { name: "env-001" }]);
  });
});
