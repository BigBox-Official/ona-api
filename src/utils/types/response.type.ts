import { BaseResponseDto, PaginationMeta } from '@utils/models/response.model';

export interface ApiResponse<T = unknown> extends BaseResponseDto<T> {
  pagination?: PaginationMeta;
}
