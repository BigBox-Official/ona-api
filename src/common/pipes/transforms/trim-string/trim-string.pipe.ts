import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';

/** Trims every string in the body, query and route params, however deep. */
@Injectable()
export class TrimStringsPipe implements PipeTransform {
  private readonly fieldsToSkip = new Set(['password', 'currentPassword']);

  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    // Custom decorators such as @CurrentUser aren't client input.
    const initialPath = metadata?.data ?? '';
    return metadata.type === 'custom' ? value : this.trim(value, initialPath);
  }

  private trim(value: unknown, key = ''): unknown {
    if (typeof value === 'string') {
      if (this.fieldsToSkip.has(key)) return value;

      return value.trim();
    }
    if (Array.isArray(value)) return value.map((item) => this.trim(item, key));

    // Plain objects only: Dates, Buffers and the like pass through untouched.
    if (
      value !== null &&
      typeof value === 'object' &&
      Object.getPrototypeOf(value) === Object.prototype
    ) {
      return Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, this.trim(item, key)]),
      );
    }

    return value;
  }
}
