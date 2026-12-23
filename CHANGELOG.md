# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses [Semantic Versioning](https://semver.org/).

## [1.2.1] - 2026-12-23

### Fixed
- Multiple order keys were applied as a single key; later keys now add to the order instead of replacing it.

## [1.2.0] - unreleased

### Added
- **Field allowlists per role.** `DynamicGraphqlModule.forRoot({ fieldAllowlists: { ROLE: { GraphqlType: [fields] } } })`
  plus `role` on `resolveEntity`, or a per-call `fieldAllowlist`. Every selected field is checked before any query
  runs: real field names (aliases cannot hide a field), every type of a union, to-one and list relations at any depth,
  and list `order` keys. A field outside the allowlist throws `FieldNotAllowedError`.
- Fails closed once allowlists are in play: a missing or unknown role, or a role passed when none are configured,
  throws `MissingFieldAllowlistError`. Malformed allowlists throw a `TypeError` from `forRoot` at boot.
- `assertSelectionAllowed`, `resolveFieldAllowlist`, `isFieldAllowed` and `assertValidFieldAllowlists` are exported.

### Changed
- `DYNAMIC_GRAPHQL_OPTIONS` moved to its own file (still exported from the package root). `DynamicGraphqlResolveService`
  takes the module options as an optional second constructor argument.
- Without any allowlist configured or passed, behaviour is unchanged.

## [1.1.0] - unreleased

### Added
- **List relations.** One-to-many and many-to-many relations in the GraphQL selection are loaded with one extra
  query per list relation (`WHERE <parent key> IN (…)`), selecting only the requested fields, and stitched into their
  parents. Nested lists work at any depth. A request costs `1 + number of requested list relations` queries, whatever
  the number of rows.
- List fields accept `order`, `take` and `skip` arguments. `take` and `skip` apply per parent (`ROW_NUMBER()`).
  Arguments are validated before any query runs; invalid ones throw `ListRelationArgumentError`.
- `resolveEntity` options `listRelationArgs` (map differently named list arguments) and `maxListTake` (default 100).
- `resolveEntity<A, TResult>`: a second type parameter types the returned rows, so callers need no cast.
- `UnsupportedListRelationError` for list relations that cannot be batched (composite keys).
- `entityManager` option on `resolveEntity` and `buildQueryBuilderFromSelection`, to run on a scoped
  `QueryRunner` (for example one that has set `search_path`).
- Tests (Jest, against PostgreSQL), ESLint and a CI workflow.

### Changed
- List relations are no longer silently ignored in a selection; they are loaded.
- `buildQueryBuilderFromSelection` returns `listRelations` (plans for the extra queries); run them with
  `loadListRelations`. It accepts any TypeORM `EntityTarget`.
- Types: `Function` parameters (`entity`, `registerGraphQLEntity`, `overrides`) are now TypeORM's
  `EntityTarget<ObjectLiteral>`, which still accepts entity classes.

### Fixed
- The published `dist/` imported `@src/...` paths that do not exist at runtime; imports are now relative.
