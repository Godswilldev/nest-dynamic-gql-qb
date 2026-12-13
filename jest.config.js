/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  roots: ["<rootDir>/test"],
  testMatch: ["**/*.spec.ts", "**/*.int-spec.ts"],
  transform: { "^.+\\.ts$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.spec.json" }] },
  setupFiles: ["reflect-metadata"],
  // Integration specs share one throwaway database and drop its schema on start, so spec files must not overlap.
  maxWorkers: 1,
};
