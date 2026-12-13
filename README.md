# nest-dynamic-gql-qb

A **generic layer** that turns the fields and relations a client requests in a GraphQL query into **optimized TypeORM queries**: one query for the root rows and their to-one relations, plus **one batched query per requested list relation** (one-to-many, many-to-many). Only requested columns are selected; raw rows are reshaped into the nested structure the client expects. A request costs `1 + number of requested list relations` queries, whatever the number of rows.

Optional **per-role field allowlists** restrict what each role may select, checked before any query runs.

For **NestJS** + **TypeORM** + **GraphQL** (any driver that passes a standard `GraphQLResolveInfo`, e.g. Apollo or Mercurius). This document explains the **problems** it solves, **how it works**, **how to get started**, and what you need to **watch out for** so you can use it correctly in your architecture.

## Install

```bash
bun add nest-dynamic-gql-qb
# or
npm install nest-dynamic-gql-qb
```

Peer dependencies: `@nestjs/common` and `@nestjs/core` 11, `typeorm` 0.3, `graphql` 16, `graphql-parse-resolve-info` 4 (install them in your app if not already present). Node.js 20 or later.

Tested against **PostgreSQL 16**. Paged list relations (`take`/`skip` on a list field) use `ROW_NUMBER() OVER (...)`, so the database must support window functions. Release notes: [CHANGELOG.md](CHANGELOG.md).

---

## Table of contents

1. [Problems this solves](#problems-this-solves)
2. [What the solution does](#what-the-solution-does)
3. [Architecture: what you need in place](#architecture-what-you-need-in-place)
4. [Getting started](#getting-started)
5. [Configuration (registry and field mapping)](#configuration-registry-and-field-mapping)
6. [Using the resolve service](#using-the-resolve-service)
   - [List relations (one-to-many and many-to-many)](#list-relations-one-to-many-and-many-to-many)
   - [Field allowlists per role](#field-allowlists-per-role)
7. [What to pay attention to](#what-to-pay-attention-to)
8. [Limitations and edge cases](#limitations-and-edge-cases)
9. [How it works under the hood](#how-it-works-under-the-hood)
10. [Troubleshooting](#troubleshooting)
11. [Testing](#testing)

---

## Problems this solves

### 1. Over-fetching

With a normal TypeORM `find()` or `createQueryBuilder().getMany()`, you load **every column** of the entity and every relation you add. If the client only asked for `id`, `email`, and `profile.firstname`, you still pull `password`, tokens, and dozens of other columns. That wastes memory, network, and database work.

**This module:** Builds a query that selects **only** the root base columns (e.g. `id`, `createdAt`, `updatedAt`, `deletedAt`, `rowId`) plus **exactly** the fields and nested relations requested in the GraphQL query.

### 2. N+1 queries

If you use a simple `find()` and then rely on **field resolvers** to load relations (e.g. `profile` on `User`), each row can trigger another query. 50 users → 1 query for users + 50 for profiles = **N+1**.

**This module:** Uses a **single query** with `LEFT JOIN` for each requested to-one relation and `addSelect` for each requested column. Each requested **list** relation (one-to-many, many-to-many) costs exactly **one more** query for all parents together (`WHERE parent_id IN (…)`), never one per row. A request costs `1 + number of requested list relations` queries, whatever the number of rows.

### 3. Boilerplate and inconsistency

Without a generic approach, every list query needs its own resolver logic: build a QueryBuilder, manually add selects/joins based on what might be requested, then map results to the GraphQL shape. It’s easy to forget a relation or a field and hard to keep behaviour consistent.

**This module:** You call one method (`resolveEntity`) with the entity, GraphQL type name, and `info`. The selection tree from the query drives the QueryBuilder and the reshape step. Same pattern for every list-of-entity endpoint.

### 4. Security and performance

Loading columns like `password` or internal tokens when the client didn’t ask for them is unnecessary and risky. Selecting only what was requested reduces exposure and keeps queries lean.

**This module:** Only columns that appear in the selection (plus base fields needed for grouping and consistency) are selected; no automatic “select \*”.

---

## What the solution does

In short:

1. **Reads** the GraphQL request: which fields and nested relations the client asked for (from `info`).
2. **Builds** one TypeORM `SelectQueryBuilder`: `leftJoin` for each requested relation, `addSelect` for each requested column (and base root columns).
3. **Runs** the query once: `getRawMany()` → flat rows with prefixed keys (e.g. `root_id`, `root_email`, `a0_firstname`).
4. **Reshapes** the flat rows into nested objects that match the GraphQL shape (e.g. `{ id, email, profile: { firstname } }`).

5. **Loads lists**: each requested one-to-many or many-to-many relation with one more query for all parents (`WHERE parent_id IN (…)`).

So: **one query plus one per requested list relation, only requested data, correct nested shape.**

---

## Architecture: what you need in place

For this module to work, your app should follow a few conventions.

### 1. TypeORM entities as source of truth

- Each “thing” you want to resolve dynamically is a **TypeORM entity** (with `@Entity()`, columns, relations).
- **OneToOne** and **ManyToOne** relations are joined into the root query. **OneToMany** and **ManyToMany** relations are loaded with one batched query each (see [List relations](#list-relations-one-to-many-and-many-to-many)).

### 2. GraphQL types that mirror entities

- You expose **GraphQL ObjectTypes** (e.g. `UserObject`, `ProfileObject`) whose fields correspond to entity properties (and possibly a few computed/virtual fields).
- The **name** of the GraphQL type is used to look up the entity in a **registry**. By convention we register:
  - `EntityName` → entity class
  - `EntityNameObject` → same entity class  
    So if your GraphQL type is `UserObject`, the registry must map `UserObject` → `User` entity. Auto-registration does this for every entity (see [Configuration](#configuration-registry-and-field-mapping)).

### 3. Field names vs property names

- Ideally, GraphQL field names match entity **property names** (e.g. `firstname` in both).
- If they differ (e.g. GraphQL `externalRegistry` vs entity `recipientRegistry`), you must register that mapping in **fieldMap** so the QB and reshape use the correct property name.

### 4. Where the module lives

- The module is **global**: import it once (e.g. in your root or global app module) with `DynamicGraphqlModule.forRoot(...)`. Then inject `DynamicGraphqlResolveService` in any resolver that needs it.

### 5. Resolver return type

- Resolvers that use `resolveEntity` return a **list** of plain objects. Pass your GraphQL type as the second type parameter (`resolveEntity<Args, UserObject>(…)`) and the rows come back typed; no cast needed in the resolver. The actual shape matches what the client requested.

---

## Getting started

### Step 1: Import the module

In your root or global module (e.g. `AppModule` or `GlobalProvidersModule`), import `DynamicGraphqlModule`. Prefer `forRoot()` so you can pass options:

```ts
import { DynamicGraphqlModule } from "nest-dynamic-gql-qb";

@Module({
  imports: [
    DynamicGraphqlModule.forRoot({
      // optional: overrides and fieldMap (see Configuration)
    }),
    // ... other imports
  ],
})
export class AppModule {}
```

If you don’t need overrides or field mapping, you can still use `DynamicGraphqlModule.forRoot({})`.

### Step 2: Inject the service in a resolver

In the resolver that will expose the “dynamic” query:

```ts
import { DynamicGraphqlResolveService } from "nest-dynamic-gql-qb";
import { User } from "src/common/modules/user/entities/user"; // your entity
import { UserObject } from "./objects/user.object"; // your GraphQL type

@Resolver()
export class UserResolver {
  constructor(private readonly dynamicGraphqlResolveService: DynamicGraphqlResolveService) {}
}
```

### Step 3: Add a query that uses `resolveEntity`

Example: a query that returns a list of users with **nested filters** (e.g. by profile or kyc) and **pagination**:

```ts
// Optional: define filter args (e.g. via GraphQL input type)
type UsersDynamicArgs = {
  role?: string;
  status?: string;
  country?: string;      // filter on profile.country
  kycStatus?: string;   // filter on kyc.status
  page?: number;
  limit?: number;
};

@Query(() => [UserObject])
async usersDynamic(
  @Args() args: UsersDynamicArgs,
  @Info() info: GraphQLResolveInfo,
): Promise<UserObject[]> {
  const page = Math.max(1, args.page ?? 1);
  const limit = Math.min(100, args.limit ?? 50);

  // The second type parameter types the rows; no cast needed.
  return this.dynamicGraphqlResolveService.resolveEntity<UsersDynamicArgs, UserObject>({
    info,
    entity: User,
    graphqlTypeName: "UserObject",
    where: (a) => ({
      role: a.role ?? undefined,
      status: a.status ?? undefined,
      profile: a.country ? { country: a.country } : undefined,
      kyc: a.kycStatus ? { status: a.kycStatus } : undefined,
    }),
    args,
    order: { createdAt: "DESC" },
    take: limit,
    skip: (page - 1) * limit,
  });
}
```

- **`info`** – GraphQL resolve info; the service uses it to see which fields were requested.
- **`entity`** – The TypeORM entity class (e.g. `User`).
- **`graphqlTypeName`** – The name of the GraphQL type in the schema (e.g. `"UserObject"`). This must be registered (auto or manual) so the service can resolve nested types.
- **`where`** – Function from `args` to a where object. Can be **root-only** (TypeORM-style) or **nested**: use relation keys as keys and an object of column conditions as value (see [Nested where](#nested-where)).
- **`order`** – Keys are **root entity property names** (e.g. `createdAt`); they are translated to DB column names.
- **`take` / `skip`** – Pagination.

### Step 4: Query from the client

The client can request any subset of fields and nested relations, and pass **filter and pagination args**; the server will load only the requested data and apply nested filters:

```graphql
query {
  usersDynamic(role: "developer", country: "US", kycStatus: "approved", page: 2, limit: 20) {
    id
    email
    role
    profile {
      firstname
      lastname
      companyName
      country
    }
    kyc {
      status
    }
  }
}
```

Only the requested fields are selected and joined. Filters apply to the root (`role`) and to joined relations (`profile.country`, `kyc.status`); pagination uses `page` and `limit`.

---

## Configuration (registry and field mapping)

The service needs to know: **GraphQL type name → Entity class** and, optionally, **GraphQL type + field name → entity property name**.

### Auto-registration (default)

When the module initializes (`onModuleInit`), it can **auto-register** every entity from your TypeORM `DataSource`:

- `EntityName` → entity class
- `EntityNameObject` → entity class

So for a `User` entity (metadata name `"User"`), both `"User"` and `"UserObject"` resolve to the `User` entity. No extra code needed if your GraphQL types are named `X` or `XObject`.

### `forRoot({ overrides, fieldMap, fieldAllowlists })`

`fieldAllowlists` is described in [Field allowlists per role](#field-allowlists-per-role).

Use **overrides** when a GraphQL type name does **not** follow `EntityName` or `EntityNameObject`:

```ts
DynamicGraphqlModule.forRoot({
  overrides: {
    CreditRequestInfoObject: CreditRequest, // GraphQL type → entity
  },
});
```

Use **fieldMap** when a **field name** in the GraphQL schema differs from the **entity property name**:

```ts
DynamicGraphqlModule.forRoot({
  fieldMap: {
    CreditRequestInfoObject: {
      externalRegistry: "recipientRegistry", // GraphQL field → entity property
    },
  },
});
```

So when the client asks for `externalRegistry`, the QB and reshape use the `recipientRegistry` property on the entity.

### Manual registration (optional)

You can also call the registry helpers yourself (e.g. in a custom `onModuleInit`):

```ts
import { registerGraphQLEntity, mapGraphQLFieldToProperty } from "nest-dynamic-gql-qb";

// type name → entity
registerGraphQLEntity("AdminUserObject", User);

// type + field → property
mapGraphQLFieldToProperty("AdminUserObject", "displayName", "email");
```

---

## Using the resolve service

### `resolveEntity` parameters

| Parameter         | Type                              | Required | Description                                                                                                                                                 |
| ----------------- | --------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `info`            | `GraphQLResolveInfo`              | Yes      | From `@Info()` in the resolver; used to read the selection tree.                                                                                            |
| `entity`          | entity class (`EntityTarget`)     | Yes      | The TypeORM entity class (e.g. `User`).                                                                                                                     |
| `graphqlTypeName` | `string`                          | Yes      | GraphQL type name for the root (e.g. `"UserObject"`). Must be in the registry.                                                                              |
| `where`           | `(args: A) => object`             | Yes      | Function that returns a where object. Root keys = root **property names**; use **nested** objects for relation filters (see [Nested where](#nested-where)). |
| `args`            | `A`                               | Yes      | Passed to `where(args)` (e.g. filter inputs).                                                                                                               |
| `returnTypeName`  | `string`                          | No       | If the schema uses a different type name for this list (e.g. union), pass it so the selection tree is read for that type.                                   |
| `order`           | `Record<string, "ASC" \| "DESC">` | No       | Sort by root properties (e.g. `{ createdAt: "DESC" }`). Keys are property names.                                                                            |
| `take`            | `number`                          | No       | Limit.                                                                                                                                                      |
| `skip`            | `number`                          | No       | Offset.                                                                                                                                                     |
| `entityManager`   | `EntityManager`                   | No       | Run on a scoped manager (e.g. a `QueryRunner` that set `search_path`). All queries of the request, list queries included, use it.                            |
| `listRelationArgs`| `ListRelationArgsMapper`          | No       | Maps a list field's GraphQL args to `{ take, skip, order }`. Default reads args named `take`, `skip` and `order`.                                            |
| `maxListTake`     | `number`                          | No       | Largest `take` a list field accepts. Default `100`.                                                                                                         |
| `role`            | `string`                          | No*      | The caller's role; picks its allowlist from `forRoot({ fieldAllowlists })`. *Required once allowlists are configured.                                     |
| `fieldAllowlist`  | `FieldAllowlist`                  | No       | Allowlist for this call only; wins over `role`.                                                                                                             |

### Nested where

You can filter on **root** columns and on **joined relations** in one `where` object. Use the relation’s **property name** as the key and an object of that relation’s column conditions as the value. Supported condition values:

- **Primitive** → `column = value`
- **`null`** → `column IS NULL`
- **Array** → `column IN (...)`

If a relation appears only in `where` (and not in the GraphQL selection), the module still adds the join so the filter can be applied.

**Example:**

```ts
where: (args) => ({
  role: args.role,                    // root column
  status: "active",                    // root column
  profile: {                          // relation: filter on joined profile
    country: args.country ?? undefined,
    firstname: args.firstname ?? undefined,
  },
  kyc: { status: "approved" },         // another relation
}),
```

Type: use `NestedWhere` from `nest-dynamic-gql-qb` if you want to type the return of `where(args)`.

### Example with nested filters and pagination

```ts
// Root filters + nested relation filters + pagination
const rows = await this.dynamicGraphqlResolveService.resolveEntity({
  info,
  entity: User,
  graphqlTypeName: "UserObject",
  where: (args) => ({
    role: args.role ?? undefined,
    status: args.status ?? undefined,
    profile: {
      country: args.country ?? undefined,
      accountType: args.accountType ?? undefined,
    },
    kyc: args.kycStatus ? { status: args.kycStatus } : undefined,
  }),
  args: {
    role: "developer",
    status: "active",
    country: "US",
    kycStatus: "approved",
    page: 2,
    limit: 20,
  },
  order: { createdAt: "DESC" },
  take: 20,
  skip: 20, // (page - 1) * limit
});
```

---

### List relations (one-to-many and many-to-many)

Request a list field and it is loaded with **one extra query per list relation**, for all parents at once:

```graphql
{
  environments(take: 25) {          # query 1: environments, LIMIT 25, no joins to lists
    name
    services(order: { name: ASC }) { # query 2: services WHERE environment_id IN (…25 ids)
      name
      deployments(take: 3) {         # query 3: deployments WHERE service_id IN (…all service ids)
        commitSha
      }
    }
    tags { label }                   # query 4: tags JOIN environment_tags WHERE environment_id IN (…)
  }
}
```

- **Cost:** `1 + number of requested list relations`, at 1 row or 500. Lists never join into the root query, so the
  root's `LIMIT`/`OFFSET` stays correct.
- **Columns:** each list query selects the requested columns, the child's primary key and the parent key; nothing else.
  A key selected only to link a list (for example a to-one parent's `id` that was not requested) is removed from the
  result.
- **Shape:** every parent gets an array; parents without children get `[]`. With many-to-many, a child linked to two
  parents appears under both. Soft-deleted children are excluded.
- **Arguments** on the list field (all optional; GraphQL field args):
  - `order`: an object of the element type's field names to `ASC`/`DESC`. The primary key is appended, so the order is
    total. Default: primary key ascending.
  - `take`, `skip`: **per parent** (each environment gets up to `take` services), using `ROW_NUMBER()`.
  - They are validated before any query runs: `take` must be an integer from 1 to `maxListTake` (default 100), `skip`
    a non-negative integer, `order` keys must be columns. Otherwise `ListRelationArgumentError` is thrown; its message
    names the field and the rule and is safe to return to a client.
  - Different argument names? Pass `listRelationArgs: (args) => ({ take: args.first, order: args.sort })`.
- **Unsupported:** list relations keyed by a composite key throw `UnsupportedListRelationError` before any query runs.

Declare list fields in your GraphQL type as usual (e.g. `@Field(() => [ServiceObject]) services`); no field resolver is
needed. Using `buildQueryBuilderFromSelection` directly? Run its `listRelations` with
`loadListRelations(rows, result, dataSourceOrManager)` after reshaping.

### Field allowlists per role

Restrict what each role may select. Entries name **GraphQL types and fields** (what clients select):

```ts
DynamicGraphqlModule.forRoot({
  fieldAllowlists: {
    ADMIN: { EnvironmentObject: ["id", "name", "kind", "services"], ServiceObject: ["id", "name", "port"] },
    VIEWER: { EnvironmentObject: ["id", "name", "services"], ServiceObject: ["name"] },
  },
});

// in a query service, with the role from your auth/policy layer (never from client input)
this.dynamic.resolveEntity<Args, EnvironmentObject>({ ...params, info, role: actor.role });
```

- **Checked before any query runs:** every selected field by its real name (an alias can't hide a field), every
  possible type of a union or interface, to-one and list relations at any depth, and list `order` keys (sorting by a
  hidden field would leak it). A type that isn't listed allows nothing; a relation must be listed on its parent type.
  `__typename` is always allowed.
- **Errors:** a field outside the allowlist throws `FieldNotAllowedError` (`graphqlTypeName`, `fieldName`). Map it to
  your API's "forbidden" error.
- **Fails closed once on:** with `fieldAllowlists` configured, a call with no role or an unknown role throws
  `MissingFieldAllowlistError`; so does passing a `role` when nothing is configured. A new role is configuration only.
  Malformed allowlists make `forRoot` throw a `TypeError` at boot.
- **Per call:** `fieldAllowlist: { ... }` applies to that call only and wins over `role`.
- **Opt-in:** with nothing configured and nothing passed, behaviour is unchanged (no enforcement).
- **What it governs:** what a client can *select*. The returned objects still carry internal keys that were not selected
  (the root's base columns, child primary keys); GraphQL drops them from the response. Don't hand the raw rows to a
  client any other way.

## What to pay attention to

### 1. GraphQL type name must be in the registry

If `graphqlTypeName` (or a nested type) is not in `GRAPHQL_ENTITY_REGISTRY`, that type won’t resolve to an entity and the relation will be **skipped** (no join, no nested data). Use `forRoot({ overrides })` or manual `registerGraphQLEntity` for any type that doesn’t match the `EntityName` / `EntityNameObject` convention.

### 2. Field name ≠ property name

If the client asks for a field whose name is different from the entity property (e.g. `externalRegistry` vs `recipientRegistry`), you **must** add a `fieldMap` entry (or `mapGraphQLFieldToProperty`) so the correct column/relation is used. Otherwise the service won’t find a matching property and the field will be missing.

### 3. `where` and `order` use entity property names

- **Root conditions**: Use root **property names** (e.g. `createdAt`), not DB column names. For **nested** conditions, use the relation’s **property name** (e.g. `profile`) and then the related entity’s property names (e.g. `country`, `firstname`).
- **`order`**: Only root property names; the service resolves them to column names.

### 4. Return type and casting

`resolveEntity<A, TResult>` returns `Promise<TResult[]>` (default `Record<string, unknown>[]`). Pass your GraphQL type as `TResult` instead of casting in the resolver: `return this.dynamic.resolveEntity<UserArgs, UserObject>({ … })`. The runtime shape matches the requested selection.

### 5. To-one relations are joined, lists are batched

OneToOne and ManyToOne relations are joined into the query that loads their parent. OneToMany and ManyToMany relations are loaded by one extra query each (see [List relations](#list-relations-one-to-many-and-many-to-many)). Don't add field resolvers for them; that would bring back N+1.

### 6. Base columns on the root

The root entity always gets **base columns** selected (e.g. `id`, `createdAt`, `updatedAt`, `deletedAt`, `rowId`) in addition to what the client asked for. This is for grouping and consistency. Sensitive columns (e.g. `password`) are **not** selected unless they appear in the selection tree—so don’t expose them in your GraphQL type if you don’t want them requestable.

---

## Limitations and edge cases

| Topic                             | Behaviour / limitation                                                                                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Composite primary keys**        | Supported. Grouping uses all root PK columns.                                                                                                               |
| **OneToMany / ManyToMany**        | Loaded with one batched query per list relation, at any depth. Keys must be single-column (composite keys throw `UnsupportedListRelationError`).             |
| **List keys per query**           | All parent keys go into one `IN (…)` list. PostgreSQL allows 65,535 bind parameters per statement, so keep parent sets well below that.                     |
| **Aliased list fields**           | A field is matched by its selection key, so an aliased list field (`svc: services`) is not loaded, as with aliased columns.                                 |
| **GraphQL unions/interfaces**     | Nested selection uses the **first** type in `fieldsByTypeName`. If different union members have different fields, only that first type’s selection is used. |
| **Nested entity not in registry** | The relation is skipped (no join, no nested data). Register the nested type (or use overrides) so it resolves to an entity.                                 |
| **Nested where depth**            | Only **one level** of nesting: `profile: { country: "US" }` is supported; `profile: { address: { country: "US" } }` is not.                                 |
| **Empty selection**               | If the client requests no fields, a minimal selection (e.g. `id`) is used so the query and reshape still work.                                              |
| **Order**                         | Keys in `order` are root **property** names; they are resolved to database column names via entity metadata.                                                |

---

## How it works under the hood

1. **Selection parser**  
   Uses `graphql-parse-resolve-info` to turn `info` into a tree of requested fields per type (`getSelectionTree`). For nested relations, it reads the sub-selection from the field node.

2. **Registry**  
   `GRAPHQL_ENTITY_REGISTRY` maps GraphQL type names to entity classes. `FIELD_PROPERTY_MAP` (and `fieldMap` in forRoot) maps (type, field) → entity property name. The QB builder uses these to resolve types and field names.

3. **Query builder**  
   Walks the selection tree. For the root: adds base columns (PK + audit/rowId), then only columns and relations that appear in the tree. For each relation (OneToOne/ManyToOne): `leftJoin(alias.relation, nestedAlias)` and recurses with the nested selection. Uses `addSelect(alias.column, outputKey)` so raw rows have keys like `root_id`, `a0_firstname`.

4. **Reshape**  
   Raw rows are grouped by root primary key (all PK columns if composite). For each group, one row is turned into a nested object: root alias → root properties, then for each child alias (from `aliasMetaList`) the same row is used to fill `relationKey: { ... }`. Result is an array of objects matching the GraphQL shape.

5. **List relations**  
   While walking the tree, each OneToMany/ManyToMany field becomes a plan (`listRelations`) with its own query, built by the same walker (so nested lists and to-one joins inside lists work) and validated up front. After the parent query runs, `loadListRelations` collects the parents' keys, runs the child query once with `IN (:...parentKeys)` (through the junction table for ManyToMany; wrapped with `ROW_NUMBER() OVER (PARTITION BY parent key)` when `take`/`skip` is set), groups the rows by parent key, reshapes them, recurses into their own lists and assigns the arrays.

---

## Troubleshooting

### Nested relation is always null or missing

- Check that the **nested** GraphQL type (e.g. `ProfileObject`) is in the registry (auto-registration adds `Profile` and `ProfileObject`).
- If the relation is **inverse** (e.g. User → Profile with FK on Profile), the module supports it (OneToOne/ManyToOne are both joined). If it’s still missing, ensure the entity relation is defined and the registry has the correct entity for that type name.

### Field is missing in the response

- If the GraphQL field name differs from the entity property name, add a **fieldMap** entry (or `mapGraphQLFieldToProperty`) for that type and field.
- Ensure the field exists on the entity (column or relation) and that the GraphQL type actually exposes that field.

### Wrong or duplicate rows

- The root query joins only OneToOne/ManyToOne relations, so it returns one row per root entity; lists come from their own queries. Grouping is by root PK; composite PKs are supported and use all PK columns.

### Order or where not working

- Use **property names** (e.g. `createdAt`), not DB column names (e.g. `created_at`). For `order`, the service resolves property → column. For `where`, use root property names; for **nested** filters use relation key and then the related entity’s property names (see [Nested where](#nested-where)).

### Type errors when returning from resolver

- Pass the row type: `resolveEntity<UserArgs, UserObject>(…)` returns `Promise<UserObject[]>`.

---

## Summary

- **Use this** when you want a **single, optimized query** for list endpoints where the client chooses which fields and relations to load.
- **Requires**: TypeORM entities, GraphQL types that mirror them, registry (auto or manual), and field map when names differ.
- **Provide**: `info`, `entity`, `graphqlTypeName`, `where`, `args`; optionally `order`, `take`, `skip`, `role` (required once allowlists are configured), `entityManager`.
- **Watch out**: Registry and field mapping, property names for where/order (nested where supported), list relations need single-column keys, and `take` on lists is per parent.

For a full working example, see the `usersDynamic` query in [Getting started](#getting-started). The integration tests in `test/` run real GraphQL queries through the service (list relations, allowlists) and are a good reference for expected shapes and query counts.

---

## Testing

The tests use Jest and need a **throwaway PostgreSQL database**: they drop and rebuild its schema, so they refuse any
database whose name doesn't contain `test`.

```bash
bun install
DATABASE_URL=postgres://postgres:postgres@localhost:5432/ndgq_test bun run test
bun run typecheck && bun run lint && bun run build
```

CI (`.github/workflows/ci.yml`) runs all of these against a `postgres:16` service container. The list-relation tests
assert the number of SQL statements per request (at 1, 50 and 500 parent rows) and the columns each statement selects.
