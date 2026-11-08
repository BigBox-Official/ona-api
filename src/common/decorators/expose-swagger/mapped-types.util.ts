import { Type } from '@nestjs/common';
import {
  PickType as SwaggerPickType,
  OmitType as SwaggerOmitType,
  PartialType as SwaggerPartialType,
} from '@nestjs/swagger';
import { ExposeSwagger } from './expose-swagger.decorator';

/**
 * Wraps NestJS Swagger's PickType and automatically exposes the picked
 * properties for class-transformer to use with excludeExtraneousValues: true. <br/>
 * TLDR; It automatically apples the `@ExposeSwagger()` decorator to the default `PickType`
 * function from `@nestjs/swagger`
 */
export function PickType<T, K extends keyof T>(
  classRef: Type<T>,
  keys: readonly K[],
) {
  // 1. Generate the class using the official Swagger utility
  const PickedClass = SwaggerPickType(classRef, keys);

  // 2. Apply our custom metadata extractor silently
  ExposeSwagger()(PickedClass);

  // 3. Return the fully configured class
  return PickedClass;
}

/**
 * Wraps NestJS Swagger's OmitType and automatically exposes the remaining
 * properties for class-transformer. <br/>
 * TLDR; It automatically apples the `@ExposeSwagger()` decorator to the default `OmitType`
 * function from `@nestjs/swagger`
 */
export function OmitType<T, K extends keyof T>(
  classRef: Type<T>,
  keys: readonly K[],
) {
  const OmittedClass = SwaggerOmitType(classRef, keys);
  ExposeSwagger()(OmittedClass);
  return OmittedClass;
}

/**
 * Wraps NestJS Swagger's PartialType and automatically exposes all
 * properties (which are now optional) for class-transformer. <br/>
 * TLDR; It automatically apples the `@ExposeSwagger()` decorator to the default `PartialType`
 * function from `@nestjs/swagger`
 */
export function PartialType<T>(classRef: Type<T>) {
  const PartialClass = SwaggerPartialType(classRef);
  ExposeSwagger()(PartialClass);
  return PartialClass;
}
