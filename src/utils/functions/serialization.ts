import {
  ClassConstructor,
  ClassTransformOptions,
  plainToInstance,
} from 'class-transformer';

/**
 * Filters a plain database object to the properties defined on a target class.
 * Overload 1: an array returns an array of T.
 */
export function sanitizeToClass<T, V>(
  cls: ClassConstructor<T>,
  plainObject: V[],
  options?: ClassTransformOptions,
): T[];

/** Overload 2: a single object returns a single T. */
export function sanitizeToClass<T, V>(
  cls: ClassConstructor<T>,
  plainObject: V,
  options?: ClassTransformOptions,
): T;

export function sanitizeToClass<T, V>(
  cls: ClassConstructor<T>,
  plainObject: V | V[],
  options?: ClassTransformOptions,
): T | T[] {
  return plainToInstance(cls, plainObject, {
    excludeExtraneousValues: true, // 💡 This ensures fields not defined with @ApiProperty / @Expose in the class are dropped
    enableImplicitConversion: true,
    ignoreDecorators: false,
    ...options,
  });
}

/** Picks keys from a source object based on the properties a class instantiates. */
export function pluckClassProperties<T>(
  cls: ClassConstructor<T>,
  sourceData: Record<string, unknown> | null | undefined,
): T {
  const sanitized: Record<string, unknown> = {};

  for (const key of Object.getOwnPropertyNames(new cls())) {
    if (sourceData?.[key] !== undefined) sanitized[key] = sourceData[key];
  }

  return sanitized as T;
}
