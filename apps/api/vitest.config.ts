import { defineConfig } from 'vitest/config'

// The tests wipe their database, so they only ever use a dedicated one.
export default defineConfig({
  test: {
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/tcg_test',
      CRON_SECRET: 'cron-secret',
      CLERK_PUBLISHABLE_KEY: `pk_test_${btoa('clerk.test$')}`,
    },
  },
})
