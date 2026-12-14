import { absolute, publicPages } from './site';

export default function sitemap() {
  return publicPages.map(({ path }) => ({ url: absolute(path) }));
}
