import type { TicketStatus } from '../../../database/database.types';

export interface ElectronicTicketDto {
  id: string;
  ticketId: string;
  bookingReference: string;
  tripId: string;
  operatorName: string;
  originEn: string;
  originAm: string;
  destinationEn: string;
  destinationAm: string;
  departureTimeUtc: string;
  departureTimeEat: string;
  travelerName: string;
  seatLabel: string;
  status: TicketStatus;
  signedQrPayload: string;
  issuedAtUtc: string;
  usedAtUtc: string | null;
}
