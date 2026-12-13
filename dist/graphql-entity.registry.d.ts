import type { EntityTarget, ObjectLiteral } from "typeorm";
/** An entity class (or any other TypeORM entity target) a GraphQL type name resolves to. */
export type GraphqlEntityTarget = EntityTarget<ObjectLiteral>;
export declare const GRAPHQL_ENTITY_REGISTRY: Map<string, GraphqlEntityTarget>;
export declare function registerGraphQLEntity(graphqlTypeName: string, entityClass: GraphqlEntityTarget): void;
export declare const FIELD_PROPERTY_MAP: Map<string, Record<string, string>>;
export declare function mapGraphQLFieldToProperty(graphqlTypeName: string, graphqlFieldName: string, entityPropertyName: string): void;
export declare function getEntityPropertyName(graphqlTypeName: string, graphqlFieldName: string): string;
//# sourceMappingURL=graphql-entity.registry.d.ts.map