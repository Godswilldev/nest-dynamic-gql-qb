import { DataSource } from "typeorm";
import { DYNAMIC_GRAPHQL_OPTIONS } from "./dynamic-graphql.constants";
import { assertValidFieldAllowlists } from "./field-allowlist.util";
import { DynamicGraphqlResolveService } from "./dynamic-graphql-resolve.service";
import { Module, Global, DynamicModule, OnModuleInit, Optional, Inject } from "@nestjs/common";
import { autoRegisterEntities, DynamicGraphqlModuleOptions } from "./auto-register-entities.util";

@Global()
@Module({ exports: [DynamicGraphqlResolveService], providers: [DynamicGraphqlResolveService] })
export class DynamicGraphqlModule implements OnModuleInit {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() @Inject(DYNAMIC_GRAPHQL_OPTIONS) private readonly options: DynamicGraphqlModuleOptions | null,
  ) {}

  onModuleInit() {
    autoRegisterEntities(this.dataSource, this.options ?? {});
  }

  static forRoot(options: DynamicGraphqlModuleOptions = {}): DynamicModule {
    // Fail at boot on malformed allowlists rather than at request time.
    if (options.fieldAllowlists !== undefined) assertValidFieldAllowlists(options.fieldAllowlists);
    return { module: DynamicGraphqlModule, providers: [{ provide: DYNAMIC_GRAPHQL_OPTIONS, useValue: options }] };
  }
}
