import comments from "@eslint-community/eslint-plugin-eslint-comments";
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import astro from "eslint-plugin-astro";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/", ".astro/", "**/.wrangler/", "public/StreamSaver/", "worker-configuration.d.ts"]),
  { files: ["**/*.{js,mjs,cjs,ts,tsx,mts,cts,astro,svelte}"], extends: [js.configs.recommended] },
  { files: ["**/*.{ts,tsx,mts,cts}"], extends: [ts.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } } },
  { files: ["**/*.{astro,svelte}"], extends: [ts.configs.strict] },
  ...astro.configs.recommended,
  ...svelte.configs.recommended,
  { files: ["**/*.{astro,svelte}"], languageOptions: { parserOptions: { parser: ts.parser } } },
  { files: ["src/**/*"], languageOptions: { globals: globals.browser } },
  { files: ["*.{js,mjs}", "test/**/*"], languageOptions: { globals: globals.node } },
  { files: ["test/**/*.mjs"], languageOptions: { globals: { Bun: "readonly" } } },
  {
    linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "error" },
    plugins: { "eslint-comments": comments },
    rules: {
      "no-ternary": "error",
      "eslint-comments/no-unlimited-disable": "error",
      "eslint-comments/no-use": ["error", { allow: ["eslint-disable-line", "eslint-disable-next-line"] }],
      "eslint-comments/require-description": "error",
    },
  },
  { files: ["**/*.{ts,tsx,mts,cts,astro,svelte}"], rules: { "@typescript-eslint/no-inferrable-types": "error" } },
);
