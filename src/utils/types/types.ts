export type Nullable<T> = T | null;
export type Optional<T> = T | undefined;

export type Combine<T, U> = {
  [K in keyof (T & U)]: (T & U)[K];
};
