import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        include: ['tests/**/*.test.ts'],
        setupFiles: ['tests/setup.ts'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json', 'json-summary', 'html'],
            include: ['src/**/*.ts'],
            exclude: ['src/**/*.test.ts'],
            thresholds: {
                lines: 90,
                functions: 90,
                statements: 90,
                branches: 80,
                perFile: true,
            },
            reportOnFailure: true,
        },
    },
    resolve: {
        extensions: ['.ts', '.js', '.json'],
    },
});
