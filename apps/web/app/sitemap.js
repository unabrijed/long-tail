import { absolute, guide, studio } from './site';

export default function sitemap() {
  return [studio, guide].map(({ path }) => ({ url: absolute(path) }));
}
