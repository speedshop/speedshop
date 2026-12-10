import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [
    ...(cloudflare.ignorePatterns ?? []),
    'dist/**',
    'public/**',
    'src/generated/**',
    'src/client/viz-core.js',
    'assets/**',
    'node_modules/**',
  ],
  rules: {
    'unicorn/prefer-dom-node-append': 'off',
    'unicorn/prefer-top-level-await': 'off',
  },
  overrides: [
    {
      files: ['scripts/**'],
      rules: { 'no-console': 'off' },
    },
  ],
});
