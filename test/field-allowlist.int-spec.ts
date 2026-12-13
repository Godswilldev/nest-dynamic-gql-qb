import { Global, Module, type DynamicModule } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { GraphQLError } from "graphql";
import { DataSource } from "typeorm";
import {
  DynamicGraphqlModule,
  DynamicGraphqlResolveService,
  FieldNotAllowedError,
  MissingFieldAllowlistError,
  type FieldAllowlistsByRole,
} from "../src";
import { seedCountry, seedEnvironments } from "./support/fixture.factory";
import { createGraphqlHarness, type GraphqlHarness } from "./support/graphql.harness";
import { queriesFrom, selectedColumns } from "./support/query.recorder";
import { truncateAll } from "./support/test-data-source";

/** Makes the test DataSource injectable everywhere, as TypeOrmModule.forRoot does in an app. */
@Global()
@Module({})
class TestDataSourceModule {
  static with(dataSource: DataSource): DynamicModule {
    return {
      module: TestDataSourceModule,
      providers: [{ provide: DataSource, useValue: dataSource }],
      exports: [DataSource],
    };
  }
}

const FIELD_ALLOWLISTS: FieldAllowlistsByRole = {
  ADMIN: {
    EnvironmentObject: ["id", "name", "kind", "country", "services", "tags"],
    CountryObject: ["id", "code", "name", "environments"],
    ServiceObject: ["id", "name", "port", "deployments"],
    DeploymentObject: ["id", "commitSha"],
    TagObject: ["id", "label"],
  },
  VIEWER: {
    EnvironmentObject: ["id", "name", "country", "services"],
    CountryObject: ["name"],
    ServiceObject: ["name", "deployments"],
    DeploymentObject: ["commitSha"],
  },
};

const firstError = (errors: ReadonlyArray<GraphQLError> | undefined): unknown => errors?.[0]?.originalError;

/** Integration tests against a real Postgres (DATABASE_URL); run in CI, see README "Testing". */
describe("field allowlist per role (configured through DynamicGraphqlModule.forRoot)", () => {
  let harness: GraphqlHarness;

  beforeAll(async () => {
    harness = await createGraphqlHarness({
      createService: async (dataSource) => {
        const moduleRef = await Test.createTestingModule({
          imports: [TestDataSourceModule.with(dataSource), DynamicGraphqlModule.forRoot({ fieldAllowlists: FIELD_ALLOWLISTS })],
        }).compile();
        await moduleRef.init();
        return moduleRef.get(DynamicGraphqlResolveService);
      },
    });
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await truncateAll(harness.dataSource);
    const country = await seedCountry(harness.dataSource);
    await seedEnvironments(harness.dataSource, { count: 2, servicesPerEnvironment: 2, deploymentsPerService: 1, countryId: country.id });
  });

  it("returns allowed fields, including nested and list relations, and selects only those columns", async () => {
    const { result, queries } = await harness.run(
      `{ environments { name country { name } services { name deployments { commitSha } } } }`,
      undefined,
      { role: "VIEWER" },
    );

    expect(result.errors).toBeUndefined();
    expect(queries).toHaveLength(3);
    expect(result.data?.environments).toEqual([
      {
        name: "env-001",
        country: { name: "Togo" },
        services: [
          { name: "svc-env-001-1", deployments: [{ commitSha: "svc-env-001-1-sha-1" }] },
          { name: "svc-env-001-2", deployments: [{ commitSha: "svc-env-001-2-sha-1" }] },
        ],
      },
      expect.objectContaining({ name: "env-002" }),
    ]);
    const [servicesSql] = queriesFrom(queries, "services");
    expect(selectedColumns(servicesSql ?? "")).toEqual(new Set(["id", "environment_id", "name"]));
  });

  it("refuses a disallowed root field before any query runs", async () => {
    const { result, queries } = await harness.run(`{ environments { name kind } }`, undefined, { role: "VIEWER" });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
    expect(result.data).toBeNull();
    expect(queries).toHaveLength(0);
  });

  it("refuses a disallowed field on a to-one relation", async () => {
    const { result, queries } = await harness.run(`{ environments { country { code } } }`, undefined, { role: "VIEWER" });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
    expect(queries).toHaveLength(0);
  });

  it("refuses a disallowed field inside a list relation", async () => {
    const { result, queries } = await harness.run(`{ environments { services { port } } }`, undefined, { role: "VIEWER" });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
    expect(queries).toHaveLength(0);
  });

  it("refuses a disallowed list relation nested inside an allowed one", async () => {
    const { result, queries } = await harness.run(`{ countries { name environments { name } } }`, undefined, { role: "VIEWER" });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
    expect(queries).toHaveLength(0);
  });

  it("refuses ordering a list by a field the role may not see (no sort-order oracle)", async () => {
    const { result, queries } = await harness.run(`{ environments { services(order: { port: DESC }) { name } } }`, undefined, {
      role: "VIEWER",
    });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
    expect(queries).toHaveLength(0);
  });

  it("refuses a disallowed field hidden behind an alias", async () => {
    const { result, queries } = await harness.run(`{ environments { name: kind } }`, undefined, { role: "VIEWER" });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
    expect(queries).toHaveLength(0);
  });

  it("lets a role with a wider allowlist select those fields", async () => {
    const { result } = await harness.run(`{ environments { kind services(order: { port: DESC }) { port } } }`, undefined, {
      role: "ADMIN",
    });

    expect(result.errors).toBeUndefined();
    expect(result.data?.environments).toEqual([
      { kind: "PROD", services: [{ port: 8002 }, { port: 8001 }] },
      { kind: "NON_PROD", services: [{ port: 8002 }, { port: 8001 }] },
    ]);
  });

  it.each([{}, { role: "" }, { role: "EXTERNAL_VIEWER" }, { role: "constructor" }])(
    "fails closed with no usable role (%p), before any query runs",
    async (access) => {
      const { result, queries } = await harness.run(`{ environments { name } }`, undefined, access);

      expect(firstError(result.errors)).toBeInstanceOf(MissingFieldAllowlistError);
      expect(queries).toHaveLength(0);
    },
  );

  it("applies a per-call allowlist over the configured roles", async () => {
    const { result } = await harness.run(`{ environments { name } }`, undefined, {
      role: "ADMIN",
      fieldAllowlist: { EnvironmentObject: ["id"] },
    });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
  });
});

describe("field allowlist when none is configured", () => {
  let harness: GraphqlHarness;

  beforeAll(async () => {
    harness = await createGraphqlHarness();
  });

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await truncateAll(harness.dataSource);
    await seedEnvironments(harness.dataSource, { count: 1, servicesPerEnvironment: 1 });
  });

  it("selects any field, as before (backward compatible)", async () => {
    const { result } = await harness.run(`{ environments { name kind services { port } } }`);

    expect(result.errors).toBeUndefined();
    expect(result.data?.environments).toEqual([{ name: "env-001", kind: "PROD", services: [{ port: 8001 }] }]);
  });

  it("fails closed when a caller passes a role but no allowlists exist", async () => {
    const { result, queries } = await harness.run(`{ environments { name } }`, undefined, { role: "VIEWER" });

    expect(firstError(result.errors)).toBeInstanceOf(MissingFieldAllowlistError);
    expect(queries).toHaveLength(0);
  });

  it("enforces a per-call allowlist", async () => {
    const { result, queries } = await harness.run(`{ environments { name kind } }`, undefined, {
      fieldAllowlist: { EnvironmentObject: ["name"] },
    });

    expect(firstError(result.errors)).toBeInstanceOf(FieldNotAllowedError);
    expect(queries).toHaveLength(0);
  });
});
