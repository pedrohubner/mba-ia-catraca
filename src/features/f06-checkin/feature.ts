import type { Feature } from '../types.js';
import { registerCheckinRoutes } from './routes.js';

export const checkinFeature: Feature = {
  id: 'F06',
  register(app, deps) {
    registerCheckinRoutes(app, deps);
  },
};
