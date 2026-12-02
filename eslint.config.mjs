import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Node scripts are CommonJS by design.
    files: ["scripts/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Game sources and build outputs are not platform code.
    "games/**",
    "public/games/**",
    "public/mediapipe/**",
    // Gitignored local copy of old game builds.
    "src/app/(app)/games/games/**",
  ]),
]);

export default eslintConfig;
