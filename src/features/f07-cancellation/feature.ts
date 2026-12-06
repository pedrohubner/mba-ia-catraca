import type { Feature } from '../types.js';
import { registerCancellationRoutes } from './routes.js';

export const cancellationFeature: Feature = {
  id: 'F07',
  register(app, deps) {
    registerCancellationRoutes(app, deps);
  },
};
