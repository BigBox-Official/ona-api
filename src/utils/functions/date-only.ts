/** A `@db.Date` column as YYYY-MM-DD. Prisma reads it as midnight UTC. */
export function toDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** YYYY-MM-DD as the midnight-UTC Date Prisma writes to a `@db.Date` column. */
export function fromDateOnly(value: string | null): Date | null {
  return value ? new Date(`${value}T00:00:00Z`) : null;
}
