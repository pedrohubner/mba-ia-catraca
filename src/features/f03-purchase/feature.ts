import { setOccupiedSeatsCounter } from '../f02-events/index.js';
import type { Feature } from '../types.js';
import { countOccupiedSeats } from './availability.js';
import { registerPurchaseRoutes } from './routes.js';

export const purchaseFeature: Feature = {
  id: 'F03',
  register(app, deps) {
    // I1/R03: a edição de lotação da F02 passa a contar os ingressos reais.
    setOccupiedSeatsCounter(countOccupiedSeats);
    registerPurchaseRoutes(app, deps);
  },
};
