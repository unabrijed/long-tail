export default {
  serverExternalPackages: ['lightweight-charts-indicators'],
  env: { NEXT_PUBLIC_SAME_ORIGIN: process.env.VERCEL || process.env.VERCEL_ENV ? '1' : '0' },
  async rewrites() {
    // Custom routes match case-insensitively. Serve Agents.md and AGENTS.md from the public guide.
    return { afterFiles: [{ source: '/AGENTS.md', destination: '/agents.md' }] };
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};
