export const apiBase=process.env.NEXT_PUBLIC_API_URL||(process.env.NODE_ENV==='development'?'http://localhost:4000':'');
export function requireApi(){if(!apiBase)throw new Error('API connection is not configured for this deployment');return apiBase}
