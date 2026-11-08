import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { loggerStorage } from './logger-auth-context';

@Injectable()
export class LoggerAuthContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<{ user?: { id?: string } }>();

    return new Observable((subscriber) => {
      loggerStorage.run({ userId: request.user?.id }, () => {
        next.handle().subscribe(subscriber);
      });
    });
  }
}
