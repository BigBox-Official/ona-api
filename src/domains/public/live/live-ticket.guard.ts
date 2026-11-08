import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { LiveService, type Ticket } from './live.service';

export interface LiveRequest {
  params: { id?: string };
  query: { ticket?: unknown };
  liveTicket?: Ticket;
}

/** Signs the live stream in with its ticket, before any response is written. */
@Injectable()
export class LiveTicketGuard implements CanActivate {
  constructor(private readonly live: LiveService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<LiveRequest>();
    const { ticket } = request.query;
    request.liveTicket = await this.live.redeem(
      request.params.id ?? '',
      typeof ticket === 'string' ? ticket : undefined,
    );
    return true;
  }
}
