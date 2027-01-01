import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function localRssDevPlugin() {
  return {
    name: 'daybrief-local-rss',
    configureServer(server: {
      middlewares: {
        use: (
          route: string,
          handler: (
            req: import('node:http').IncomingMessage,
            res: import('node:http').ServerResponse,
            next: () => void
          ) => void
        ) => void;
      };
    }) {
      server.middlewares.use('/api/rss', async (req, res) => {
        try {
          const { default: rssHandler } = await import('./api/rss');
          const url = new URL(req.url || '/', 'http://localhost');
          const query: Record<string, string | string[]> = {};
          url.searchParams.forEach((v, k) => {
            const existing = query[k];
            if (existing === undefined) {
              query[k] = v;
            } else if (Array.isArray(existing)) {
              existing.push(v);
            } else {
              query[k] = [existing, v];
            }
          });
          let statusCode = 200;
          const apiRes = {
            status(code: number) {
              statusCode = code;
              return apiRes;
            },
            setHeader(name: string, value: string) {
              res.setHeader(name, value);
            },
            json(body: unknown) {
              res.statusCode = statusCode;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify(body));
            },
          };
          await rssHandler(
            {
              method: req.method,
              query,
              headers: req.headers,
              socket: req.socket,
            },
            apiRes
          );
        } catch {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Local RSS proxy unavailable' }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localRssDevPlugin()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
});
