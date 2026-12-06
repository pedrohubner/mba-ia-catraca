import type { Feature } from '../types.js';
import { partnerApiPlugin, PREFIX } from './plugin.js';

export const partnerApiFeature: Feature = {
  id: 'F05',
  async register(app, deps) {
    await app.register(partnerApiPlugin, { prefix: PREFIX, deps });
  },
};
