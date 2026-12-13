import { DataSource } from "typeorm";
import { Country } from "../fixtures/country.entity";
import { Deployment } from "../fixtures/deployment.entity";
import { Environment } from "../fixtures/environment.entity";
import { Region } from "../fixtures/region.entity";
import { Service } from "../fixtures/service.entity";
import { Site } from "../fixtures/site.entity";
import { Tag } from "../fixtures/tag.entity";
import { QueryRecorder } from "./query.recorder";

export const FIXTURE_ENTITIES = [Country, Environment, Service, Deployment, Tag, Region, Site];

/**
 * The test database is dropped and rebuilt on every run, so refuse any database whose name does not say it is a
 * test database. CI provides DATABASE_URL pointing at a throwaway Postgres service container.
 */
export function readTestDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set: integration tests need a throwaway Postgres database (see README, Testing).");
  }
  const databaseName = new URL(url).pathname.replace(/^\//, "");
  if (!/test/i.test(databaseName)) {
    throw new Error(`Refusing to use database "${databaseName}": its schema is dropped, so its name must contain "test".`);
  }
  return url;
}

export async function createTestDataSource(recorder: QueryRecorder): Promise<DataSource> {
  const dataSource = new DataSource({
    type: "postgres",
    url: readTestDatabaseUrl(),
    entities: FIXTURE_ENTITIES,
    // The schema exists only for this run and is built from the fixture entities; there is no migration history to
    // protect, so synchronising a freshly dropped schema is the simplest correct setup.
    dropSchema: true,
    synchronize: true,
    logging: ["query"],
    logger: recorder,
  });
  await dataSource.initialize();
  return dataSource;
}

export async function truncateAll(dataSource: DataSource): Promise<void> {
  const tables = dataSource.entityMetadatas.map((metadata) => `"${metadata.tableName}"`).join(", ");
  await dataSource.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
}
