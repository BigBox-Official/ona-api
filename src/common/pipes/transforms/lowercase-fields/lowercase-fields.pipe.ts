import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';

/**
 * Lowercases named fields at any depth. Names stay out of this list: a greeting
 * like "Mr & Mrs Adeyemi" has to keep its capitals.
 */
@Injectable()
export class LowercaseFieldsPipe implements PipeTransform {
  private readonly fields = new Set([
    'email',
    'username',
    'emailOrUsername',
    'twitter',
    'instagram',
  ]);

  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    const initialPath = metadata?.data ?? '';
    return metadata.type === 'custom'
      ? value
      : this.lowercase(value, initialPath);
  }

  private lowercase(value: unknown, key = ''): unknown {
    if (typeof value === 'string') {
      return this.fields.has(key) ? value.toLowerCase() : value;
    }
    if (Array.isArray(value)) return value.map((v) => this.lowercase(v, key));

    if (
      value !== null &&
      typeof value === 'object' &&
      Object.getPrototypeOf(value) === Object.prototype
    ) {
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, this.lowercase(v, k)]),
      );
    }

    return value;
  }
}
