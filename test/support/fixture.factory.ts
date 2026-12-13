import type { DataSource } from "typeorm";
import { Country } from "../fixtures/country.entity";
import { Deployment } from "../fixtures/deployment.entity";
import { Environment } from "../fixtures/environment.entity";
import { Service } from "../fixtures/service.entity";
import { Tag } from "../fixtures/tag.entity";

export interface SeedEnvironmentsOptions {
  readonly count: number;
  readonly servicesPerEnvironment?: number;
  readonly deploymentsPerService?: number;
  readonly countryId?: number | null;
}

export async function seedCountry(dataSource: DataSource, overrides: Partial<Pick<Country, "code" | "name">> = {}): Promise<Country> {
  return dataSource.getRepository(Country).save({ code: overrides.code ?? "TG", name: overrides.name ?? "Togo" });
}

/**
 * Inserts environments named env-001…, each with services named svc-<env>-1… (port 8000 + n) and deployments.
 * Bulk inserts keep 500-parent tests fast.
 */
export async function seedEnvironments(dataSource: DataSource, options: SeedEnvironmentsOptions): Promise<Environment[]> {
  const { count, servicesPerEnvironment = 0, deploymentsPerService = 0, countryId = null } = options;
  const environments = await dataSource.getRepository(Environment).save(
    Array.from({ length: count }, (_, index) => ({
      name: `env-${String(index + 1).padStart(3, "0")}`,
      kind: index % 2 === 0 ? "PROD" : "NON_PROD",
      countryId,
    })),
  );

  const services = await dataSource.getRepository(Service).save(
    environments.flatMap((environment) =>
      Array.from({ length: servicesPerEnvironment }, (_, index) => ({
        name: `svc-${environment.name}-${index + 1}`,
        port: 8000 + index + 1,
        environmentId: environment.id,
      })),
    ),
  );

  await dataSource.getRepository(Deployment).save(
    services.flatMap((service) =>
      Array.from({ length: deploymentsPerService }, (_, index) => ({
        commitSha: `${service.name}-sha-${index + 1}`,
        serviceId: service.id,
      })),
    ),
  );

  return environments;
}

export async function seedTags(dataSource: DataSource, labels: ReadonlyArray<string>): Promise<Tag[]> {
  return dataSource.getRepository(Tag).save(labels.map((label) => ({ label })));
}

export async function tagEnvironment(dataSource: DataSource, environment: Environment, tags: ReadonlyArray<Tag>): Promise<void> {
  await dataSource.createQueryBuilder().relation(Environment, "tags").of(environment).add(tags);
}
