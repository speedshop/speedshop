import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    manifest: true,
    sourcemap: true,
    rollupOptions: {
      input: {
        viz: 'src/client/viz.ts',
        post: 'src/client/post.ts',
        'four-line': 'src/client/four-line.ts',
      },
    },
  },
});
