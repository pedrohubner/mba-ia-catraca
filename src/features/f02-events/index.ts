// API pública da F02 para as outras features.
export {
  findOnSaleEvent,
  listOnSaleEvents,
  lockEvent,
  STATUS_LABEL,
  type EventRow,
  type EventStatus,
} from './repo.js';
export { setOccupiedSeatsCounter, type OccupiedSeatsCounter } from './occupancy.js';
export {
  registerEventPageSection,
  registerManagementSection,
  renderEventPage,
  renderManagementPage,
  type EventPageContext,
  type ManagementContext,
  type Section,
} from './sections.js';
export { loadOwnedEvent, notFound } from './routes.js';
