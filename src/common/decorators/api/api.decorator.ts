import { applyDecorators, HttpCode, HttpStatus, Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { RawResponse } from '@common/decorators/raw-response/raw-response.decorator';
import { BaseResponseDto, PaginationMeta } from '@utils/models/response.model';

type ApiDocOptions = {
  summary?: string;
  status?: number;
  description?: string;
  /** The class of the response's `data`, or of the whole body when `raw`. */
  type?: Type<unknown>;
  /** The answer is one of several shapes (a page, or where it moved to). */
  oneOf?: Type<unknown>[];
  isArray?: boolean;
  /** A paginated list: `data` is an array, and the body has `pagination`. */
  isPaginated?: boolean;
  /**
   * Sends the result without the global response wrapper, and documents it that
   * way. Prefer this to a separate `@RawResponse()` on routes that use `ApiDoc`.
   */
  raw?: boolean;
};

/** Documents a route, including the global response wrapper around its result. */
export function ApiDoc(rawOptions: ApiDocOptions) {
  // A page of results is always a list.
  const options = {
    ...rawOptions,
    isArray: rawOptions.isArray || rawOptions.isPaginated,
  };
  const status = options.status ?? HttpStatus.OK;
  const description = options.description ?? 'Success';

  const decorators: MethodDecorator[] = [
    ApiOperation({ summary: options.summary ?? '' }),
    HttpCode(status),
  ];

  if (options.raw) {
    decorators.push(RawResponse());

    if (options.type) {
      decorators.push(
        ApiResponse({
          status,
          description,
          type: options.type,
          isArray: options.isArray,
        }),
      );
    }
  } else if (options.type || options.oneOf) {
    const models = options.oneOf ?? [options.type!];
    const item = options.oneOf
      ? { oneOf: models.map((model) => ({ $ref: getSchemaPath(model) })) }
      : { $ref: getSchemaPath(models[0]) };

    decorators.push(
      ApiExtraModels(
        BaseResponseDto,
        PaginationMeta,
        ...models,
      ) as MethodDecorator,
      ApiResponse({
        status,
        description,
        schema: {
          allOf: [
            { $ref: getSchemaPath(BaseResponseDto) },
            {
              properties: {
                data: options.isArray ? { type: 'array', items: item } : item,
                ...(options.isPaginated && {
                  pagination: { $ref: getSchemaPath(PaginationMeta) },
                }),
              },
            },
          ],
        },
      }),
    );
  }

  return applyDecorators(...decorators);
}
