import { IsUrl, ValidationOptions } from 'class-validator';

/** A full https link. Guests open these, so never http or another scheme. */
export function IsHttpsUrl(options?: ValidationOptions): PropertyDecorator {
  return IsUrl(
    { protocols: ['https'], require_protocol: true, require_tld: true },
    { message: 'Use a full link that starts with https://', ...options },
  );
}
