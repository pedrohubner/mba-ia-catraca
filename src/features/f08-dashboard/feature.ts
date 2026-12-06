import { registerManagementSection } from '../f02-events/index.js';
import type { Feature } from '../types.js';
import { dashboard } from './dashboard.js';
import { dashboardSection } from './views.js';

export const DASHBOARD_SECTION_ID = 'dashboard';

export const dashboardFeature: Feature = {
  id: 'F08',
  register(_app, deps) {
    // A posse (R13) vem da página de gestão: só renderiza depois de loadOwnedEvent (F02).
    registerManagementSection({
      id: DASHBOARD_SECTION_ID,
      order: 10,
      async render(ctx) {
        return dashboardSection(await dashboard(deps.pool, ctx.event.id));
      },
    });
  },
};
