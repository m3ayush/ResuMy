import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { testTimeout: 40_000, maxConcurrency: 4, include: ['tests/**/*.test.ts'] } })
