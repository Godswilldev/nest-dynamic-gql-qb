import type { EntityTarget, ObjectLiteral } from "typeorm";

/** An entity class (or any other TypeORM entity target) a GraphQL type name resolves to. */
export type GraphqlEntityTarget = EntityTarget<ObjectLiteral>;

export const GRAPHQL_ENTITY_REGISTRY = new Map<string, GraphqlEntityTarget>();

export function registerGraphQLEntity(graphqlTypeName: string, entityClass: GraphqlEntityTarget): void {
  GRAPHQL_ENTITY_REGISTRY.set(graphqlTypeName, entityClass);
}

export const FIELD_PROPERTY_MAP = new Map<string, Record<string, string>>();

export function mapGraphQLFieldToProperty(graphqlTypeName: string, graphqlFieldName: string, entityPropertyName: string): void {
  const map = FIELD_PROPERTY_MAP.get(graphqlTypeName) ?? {};
  map[graphqlFieldName] = entityPropertyName;
  FIELD_PROPERTY_MAP.set(graphqlTypeName, map);
}

export function getEntityPropertyName(graphqlTypeName: string, graphqlFieldName: string): string {
  return FIELD_PROPERTY_MAP.get(graphqlTypeName)?.[graphqlFieldName] ?? graphqlFieldName;
}
