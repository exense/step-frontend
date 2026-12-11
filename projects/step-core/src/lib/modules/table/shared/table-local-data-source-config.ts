export type SearchPredicate<T> = (item: T, searchValue: string) => boolean;
export type SortPredicate<T> = (itemA: T, itemB: T) => number;
export interface TableLocalDataSourceConfig<T> {
  textFilterFields?: Record<string, (item: T) => string | undefined>;
  searchPredicates?: Record<string, SearchPredicate<T>>;
  sortPredicates?: Record<string, SortPredicate<T>>;
}
