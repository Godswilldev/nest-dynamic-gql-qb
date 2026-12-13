# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses [Semantic Versioning](https://semver.org/).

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
