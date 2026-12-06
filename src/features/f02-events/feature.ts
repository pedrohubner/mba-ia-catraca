import type { Feature } from '../types.js';
import { registerEventRoutes } from './routes.js';

export const eventsFeature: Feature = {
  id: 'F02',
  register(app, deps) {
    registerEventRoutes(app, deps);
  },
};
