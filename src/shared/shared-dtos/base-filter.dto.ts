import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { Constants } from '@utils/constants/constants';

export enum SortOrder {
  ASC = 'asc',
  DESC = 'desc',
}

@ExposeSwagger()
export class BaseFilterDto<S = string> {
  @ApiPropertyOptional({ default: Constants.DEFAULT_SEARCH_LIMIT })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(Constants.DEFAULT_MIN_LIMIT)
  @Max(Constants.DEFAULT_MAX_LIMIT)
  limit?: number = Constants.DEFAULT_SEARCH_LIMIT;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ enum: SortOrder, default: SortOrder.DESC })
  @IsOptional()
  @Transform(({ value }: { value?: string }) =>
    (value ?? SortOrder.DESC).toLowerCase(),
  )
  @IsEnum(SortOrder)
  sortOrder?: SortOrder = SortOrder.DESC;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortBy?: S = 'createdAt' as S;
}
