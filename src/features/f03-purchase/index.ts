// API pública da F03 para as outras features (F04, F05, F06, F07, F08).
export { availability, countOccupiedSeats, type Availability } from './availability.js';
export {
  getPaymentGateway,
  nullGateway,
  setPaymentGateway,
  type PaymentGateway,
  type PaymentRequest,
} from './gateway-port.js';
export { isValidCardNumber, purchaseTicket, type PurchaseError, type PurchaseInput, type PurchaseResult } from './purchase.js';
export {
  findTicketById,
  TICKET_COLUMNS,
  TICKET_STATUS_LABEL,
  type Channel,
  type TicketRow,
  type TicketStatus,
} from './tickets.js';
export { SOLD_OUT } from './views.js';
