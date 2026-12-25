import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import astro from "eslint-plugin-astro";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import ts from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/", ".astro/", ".cloudflare/", "**/.wrangler/", "public/StreamSaver/", "worker-configuration.d.ts"]),
  { files: ["**/*.{js,mjs,ts,astro,svelte}"], extends: [js.configs.recommended] },
  { files: ["**/*.ts"], extends: [ts.configs.strictTypeChecked],
    languageOptions: { parserOptions: { projectService: true } } },
  { files: ["**/*.{astro,svelte}"], extends: [ts.configs.strict] },
  ...astro.configs.recommended,
  ...svelte.configs.recommended,
  { files: ["**/*.{astro,svelte}"], languageOptions: { parserOptions: { parser: ts.parser } } },
  { files: ["src/**/*"], languageOptions: { globals: globals.browser } },
  { files: ["*.{js,mjs}", "test/**/*"], languageOptions: { globals: globals.node } },
  { files: ["test/**/*.mjs"], languageOptions: { globals: { Bun: "readonly" } } },
  { linterOptions: { reportUnusedDisableDirectives: "error", reportUnusedInlineConfigs: "error" } },
);
