import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    // Override default ignores of eslint-config-next.
    globalIgnores([
        // Default ignores of eslint-config-next:
        '.next/**',
        'out/**',
        'build/**',
        'next-env.d.ts',
        // Local agent working files (git-ignored), not app code.
        '.superpowers/**',
        // Playwright output (git-ignored).
        'test-results/**',
        'playwright-report/**',
        'blob-report/**',
        '.playwright-cli/**',
    ]),
]);

export default eslintConfig;
