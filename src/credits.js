import { BRAND, publicShareUrl } from './config/brand.js';

export const CREDITS = {
  name: BRAND.creator,
  creatorLine: BRAND.creatorLine,
  site: publicShareUrl(),
  upstream: BRAND.upstream,
  links: [],
};
