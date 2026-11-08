import { SetMetadata } from '@nestjs/common';

export const RAW_RESPONSE_KEY = 'raw-response';

/** Sends the handler's result as is, without the global response wrapper. */
export const RawResponse = () => SetMetadata(RAW_RESPONSE_KEY, true);
