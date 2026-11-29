import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PaginationMeta {
  @ApiProperty() total!: number;
  @ApiProperty() limit!: number;
  @ApiPropertyOptional() nextCursor?: string;
  @ApiProperty() hasNextPage!: boolean;
  @ApiPropertyOptional({
    description:
      'The page returned. Left out when the request followed a cursor.',
  })
  page?: number;
  @ApiPropertyOptional({
    description: 'Pages in all, at least 1. Only on the admin lists.',
  })
  pageCount?: number;
}

export class BaseResponseDto<T = unknown> {
  @ApiProperty() success!: boolean;
  @ApiProperty() statusCode!: number;
  @ApiProperty() message!: string;
  @ApiProperty() path!: string;
  @ApiProperty() timestamp!: string;
  @ApiPropertyOptional() data?: T;
}
