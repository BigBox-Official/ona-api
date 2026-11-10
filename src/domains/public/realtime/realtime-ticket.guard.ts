import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { RealtimeService, type Ticket } from './realtime.service';

export interface RealtimeRequest {
  params: { id?: string };
  query: { ticket?: unknown };
  realtimeTicket?: Ticket;
}

/** Signs the realtime stream in with its ticket, before any response is written. */
@Injectable()
export class RealtimeTicketGuard implements CanActivate {
  constructor(private readonly realtime: RealtimeService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RealtimeRequest>();
    const { ticket } = request.query;
    request.realtimeTicket = await this.realtime.redeem(
      request.params.id ?? '',
      typeof ticket === 'string' ? ticket : undefined,
    );
    return true;
  }
}
