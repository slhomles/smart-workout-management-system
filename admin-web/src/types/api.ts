/** Kiểu phân trang cursor khớp backend/app/schemas/base.py (Claude_api_respone.md §5). */

export type Pagination = {
  next_cursor: string | null;
  has_more: boolean;
};

export type Page<T> = {
  data: T[];
  pagination: Pagination;
};
