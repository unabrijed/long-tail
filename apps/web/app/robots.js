import { absolute, preview } from './site';

export default function robots() {
  // Crawlers need to read preview HTML to see its noindex directive.
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/api$'] },
    sitemap: preview ? undefined : absolute('/sitemap.xml'),
  };
}
