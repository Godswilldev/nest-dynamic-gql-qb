import { DataSource } from "typeorm";
import { type GraphqlEntityTarget } from "./graphql-entity.registry";
export interface DynamicGraphqlModuleOptions {
    overrides?: Record<string, GraphqlEntityTarget>;
    fieldMap?: Record<string, Record<string, string>>;
}
export declare function autoRegisterEntities(dataSource: DataSource, options?: DynamicGraphqlModuleOptions): void;
//# sourceMappingURL=auto-register-entities.util.d.ts.map