import { DataSource } from "typeorm";
import { type GraphqlEntityTarget } from "./graphql-entity.registry";
import type { FieldAllowlistsByRole } from "./field-allowlist.util";
export interface DynamicGraphqlModuleOptions {
    overrides?: Record<string, GraphqlEntityTarget>;
    fieldMap?: Record<string, Record<string, string>>;
    /**
     * Per-role field allowlists. When set, every `resolveEntity` call must pass a `role` that has one; selecting a field
     * outside it throws `FieldNotAllowedError`. When unset, nothing is enforced (unless a call passes `fieldAllowlist`).
     */
    fieldAllowlists?: FieldAllowlistsByRole;
}
export declare function autoRegisterEntities(dataSource: DataSource, options?: DynamicGraphqlModuleOptions): void;
//# sourceMappingURL=auto-register-entities.util.d.ts.map