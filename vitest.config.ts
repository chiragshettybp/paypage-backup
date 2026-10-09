import { mergeConfig, defineConfig } from 'vitest/config'
import viteConfig from './vite.config'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'happy-dom',
      globals: true,
      include: ['src/**/*.{test,spec}.{ts,tsx}'],
      setupFiles: ['./src/test/setup.ts'],
      restoreMocks: true,
      clearMocks: true,
      // Full-drawer component tests (Phase 5-7) render modals, checklists and
      // react-query under parallel load; the 5s default timed out on an idle
      // desktop, so a test that takes 8s under contention still fails cleanly
      // at 20s rather than flaking.
      testTimeout: 20000,
    },
  }),
)