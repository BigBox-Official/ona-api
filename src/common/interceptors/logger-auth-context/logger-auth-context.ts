import { AsyncLocalStorage } from 'node:async_hooks';

export interface LogStore {
  userId?: string;
}

export const loggerStorage = new AsyncLocalStorage<LogStore>();
