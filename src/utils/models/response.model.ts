import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class PaginationMeta {
  @ApiProperty() total!: number;
  @ApiProperty() limit!: number;
  @ApiPropertyOptional() nextCursor?: string;
  @ApiProperty() hasNextPage!: boolean;
}

export class BaseResponseDto<T = unknown> {
  @ApiProperty() success!: boolean;
  @ApiProperty() statusCode!: number;
  @ApiProperty() message!: string;
  @ApiProperty() path!: string;
  @ApiProperty() timestamp!: string;
  @ApiPropertyOptional() data?: T;
}
