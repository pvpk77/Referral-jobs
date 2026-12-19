const API = process.env.API_URL ?? 'http://localhost:4000';

export default {
  reactStrictMode: true,
  transpilePackages: ['@rj/ui'],
  // The browser only talks to the web app; the web app forwards /api/* to the API, so session cookies stay same-site.
  poweredByHeader: false,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com")' },
      ],
    }];
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API}/:path*` }];
  },
};
