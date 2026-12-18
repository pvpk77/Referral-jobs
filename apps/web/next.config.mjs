const API = process.env.API_URL ?? 'http://localhost:4000';

export default {
  reactStrictMode: true,
  transpilePackages: ['@rj/ui'],
  // The browser only talks to the web app; the web app forwards /api/* to the API, so session cookies stay same-site.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API}/:path*` }];
  },
};
