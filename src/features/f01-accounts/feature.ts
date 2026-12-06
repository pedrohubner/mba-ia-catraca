import type { Feature } from '../types.js';
import { protectOrganizerArea } from './guards.js';
import { registerAccountRoutes } from './routes.js';
import { installSession } from './session.js';

export const accountsFeature: Feature = {
  id: 'F01',
  register(app, deps) {
    installSession(app, deps);
    protectOrganizerArea(app);
    registerAccountRoutes(app, deps);
  },
};
