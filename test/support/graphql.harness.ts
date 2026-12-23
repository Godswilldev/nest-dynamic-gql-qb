import { buildSchema, graphql, type ExecutionResult, type GraphQLResolveInfo } from "graphql";
import type { DataSource } from "typeorm";
import { autoRegisterEntities } from "../../src/auto-register-entities.util";
import { DynamicGraphqlResolveService } from "../../src/dynamic-graphql-resolve.service";
import type { FieldAllowlist } from "../../src/field-allowlist.util";
import { Country } from "../fixtures/country.entity";
import { Environment } from "../fixtures/environment.entity";
import { Region } from "../fixtures/region.entity";
import { Tag } from "../fixtures/tag.entity";
import { QueryRecorder } from "./query.recorder";
import { createTestDataSource } from "./test-data-source";

/** The GraphQL shapes under test; type names follow the `<Entity>Object` auto-registration convention. */
const SCHEMA_SDL = /* GraphQL */ `
  enum SortDirection { ASC DESC }

  input EnvironmentOrder { id: SortDirection, name: SortDirection }
  # GraphQL builds input objects in field-definition order, so this order is also the order of the sort keys.
  input EnvironmentRootOrder { kind: SortDirection, name: SortDirection, id: SortDirection }
  input ServiceOrder { id: SortDirection, name: SortDirection, port: SortDirection, notAColumn: SortDirection }
  input DeploymentOrder { id: SortDirection, commitSha: SortDirection }

  type CountryObject {
    id: Int!
    code: String!
    name: String!
    environments(order: EnvironmentOrder, take: Int, skip: Int): [EnvironmentObject!]!
  }

  type EnvironmentObject {
    id: Int!
    name: String!
    kind: String!
    country: CountryObject
    services(order: ServiceOrder, take: Int, skip: Int): [ServiceObject!]!
    tags(take: Int): [TagObject!]!
  }

  type ServiceObject {
    id: Int!
    name: String!
    port: Int!
    deployments(order: DeploymentOrder, take: Int, skip: Int): [DeploymentObject!]!
  }

  type DeploymentObject {
    id: Int!
    commitSha: String!
  }

  type TagObject {
    id: Int!
    label: String!
    environments: [EnvironmentObject!]!
  }

  type SiteObject {
    id: Int!
    name: String!
  }

  type RegionObject {
    code: String!
    sites: [SiteObject!]!
  }

  type Query {
    environments(take: Int, skip: Int, order: EnvironmentRootOrder): [EnvironmentObject!]!
    countries: [CountryObject!]!
    tags: [TagObject!]!
    regions: [RegionObject!]!
  }
`;

interface PageArgs {
  readonly take?: number;
  readonly skip?: number;
  readonly order?: Record<string, "ASC" | "DESC">;
}

/** What a caller types its rows as; proves the generic return type needs no cast at the call site. */
export interface EnvironmentRow {
  readonly id: number;
  readonly name?: string;
  readonly services?: ReadonlyArray<Record<string, unknown>>;
}

export interface HarnessRun {
  readonly result: ExecutionResult;
  readonly queries: ReadonlyArray<string>;
  /** The service's own output for the root field, before GraphQL drops unrequested keys. */
  readonly raw: ReadonlyArray<Record<string, unknown>>;
}

/** Who is asking: passed to every resolveEntity call of a run. */
export interface AccessOptions {
  readonly role?: string;
  readonly fieldAllowlist?: FieldAllowlist;
}

export interface GraphqlHarness {
  readonly dataSource: DataSource;
  readonly service: DynamicGraphqlResolveService;
  run(source: string, variableValues?: Record<string, unknown>, access?: AccessOptions): Promise<HarnessRun>;
  close(): Promise<void>;
}

export interface GraphqlHarnessOptions {
  /** Builds the service under test (e.g. through a Nest module); default `new DynamicGraphqlResolveService(dataSource)`. */
  readonly createService?: (dataSource: DataSource) => Promise<DynamicGraphqlResolveService>;
}

export async function createGraphqlHarness(options: GraphqlHarnessOptions = {}): Promise<GraphqlHarness> {
  const recorder = new QueryRecorder();
  const dataSource = await createTestDataSource(recorder);
  autoRegisterEntities(dataSource);
  const service = options.createService ? await options.createService(dataSource) : new DynamicGraphqlResolveService(dataSource);
  let access: AccessOptions = {};
  const schema = buildSchema(SCHEMA_SDL);

  let raw: ReadonlyArray<Record<string, unknown>> = [];
  const capture = <TRow extends object>(rows: TRow[]): TRow[] => {
    raw = rows.map((row) => Object.fromEntries(Object.entries(row)));
    return rows;
  };

  const rootValue = {
    environments: async (args: PageArgs, _context: unknown, info: GraphQLResolveInfo): Promise<EnvironmentRow[]> => {
      const rows: EnvironmentRow[] = await service.resolveEntity<PageArgs, EnvironmentRow>({
        args,
        info,
        entity: Environment,
        graphqlTypeName: "EnvironmentObject",
        where: () => ({}),
        order: args.order ?? { id: "ASC" },
        take: args.take,
        skip: args.skip,
        ...access,
      });
      return capture(rows);
    },
    countries: async (args: PageArgs, _context: unknown, info: GraphQLResolveInfo) =>
      capture(
        await service.resolveEntity({ args, info, entity: Country, graphqlTypeName: "CountryObject", where: () => ({}), order: { id: "ASC" }, ...access }),
      ),
    tags: async (args: PageArgs, _context: unknown, info: GraphQLResolveInfo) =>
      capture(await service.resolveEntity({ args, info, entity: Tag, graphqlTypeName: "TagObject", where: () => ({}), order: { id: "ASC" }, ...access })),
    regions: async (args: PageArgs, _context: unknown, info: GraphQLResolveInfo) =>
      capture(await service.resolveEntity({ args, info, entity: Region, graphqlTypeName: "RegionObject", where: () => ({}), ...access })),
  };

  return {
    dataSource,
    service,
    async run(source, variableValues, accessOptions = {}) {
      recorder.reset();
      raw = [];
      access = accessOptions;
      const result = await graphql({ schema, source, rootValue, variableValues });
      return { result, queries: [...recorder.queries], raw };
    },
    close: () => dataSource.destroy(),
  };
}
