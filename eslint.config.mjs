import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import sonarjs from 'eslint-plugin-sonarjs';

const eslintConfig = defineConfig([
    ...nextVitals,
    ...nextTs,
    {
        plugins: { sonarjs },
        linterOptions: { noInlineConfig: true },
        rules: {
            'sonarjs/no-commented-code': 'error',
            'no-warning-comments': ['error', { terms: ['todo', 'fixme', 'hack', 'xxx'] }],
        },
    },
    globalIgnores([
        '.next/**',
        'out/**',
        'build/**',
        'next-env.d.ts',
        '.superpowers/**',
        'test-results/**',
        'playwright-report/**',
        'blob-report/**',
        '.playwright-cli/**',
    ]),
]);

export default eslintConfig;
