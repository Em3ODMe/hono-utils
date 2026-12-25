import { fileURLToPath } from 'node:url';
import { defineBuildConfig } from 'unbuild';

export default defineBuildConfig({
  entries: [
    'src/index',
    { input: 'src/crypto/index', name: 'crypto/index' },
    { input: 'src/client/createTypedClient', name: 'client/createTypedClient' },
    { input: 'src/utils/index', name: 'utils/index' },
  ],
  outDir: 'dist',
  declaration: true,
  clean: true,
  sourcemap: true,
  failOnWarn: true,
  alias: {
    '@': fileURLToPath(new URL('./src', import.meta.url)),
  },
  externals: ['zod', '@cloudflare/workers-types'],
  rollup: {
    emitCJS: true,
    esbuild: {
      target: 'es2020',
    },
  },
});
