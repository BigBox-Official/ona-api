import { applyDecorators } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import {
  ErrorResponseDto,
  ErrorSentTo,
} from '@utils/models/error-response.model';

/**
 * Documents the errors a route can answer, per status, with the codes that
 * come with it: `{ 404: ['NOT_FOUND'], 409: ['ALREADY_REPLIED', 'RSVP_CLOSED'] }`.
 * Each status gets the shared error body with `code` narrowed to those codes,
 * so a generated SDK can type them.
 */
export function ApiErrors(errors: Partial<Record<number, string[]>>) {
  return applyDecorators(
    ApiExtraModels(ErrorResponseDto, ErrorSentTo),
    ...Object.entries(errors).map(([status, codes]) =>
      ApiResponse({
        status: Number(status),
        description: (codes ?? []).map((code) => `\`${code}\``).join(', '),
        schema: {
          allOf: [
            { $ref: getSchemaPath(ErrorResponseDto) },
            {
              type: 'object',
              properties: {
                statusCode: { type: 'number', enum: [Number(status)] },
                code: { type: 'string', enum: codes },
              },
            },
          ],
        },
      }),
    ),
  );
}
