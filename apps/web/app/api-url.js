// A Vercel branch must use its own API even if the project-level URL points to production.
export const apiBase =
  process.env.NEXT_PUBLIC_SAME_ORIGIN === '1'
    ? '/api'
    : process.env.NEXT_PUBLIC_API_URL ||
      (process.env.NODE_ENV === 'development' ? 'http://localhost:4000' : '/api');
