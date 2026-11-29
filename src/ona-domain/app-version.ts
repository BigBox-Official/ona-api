/** App versions are written x.y.z, numbers only: "1.3.2". */
export const VERSION_PATTERN =
  /^(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})$/;

export function isVersion(value: string): boolean {
  return VERSION_PATTERN.test(value);
}

/** The three numbers, or null for anything that isn't x.y.z. */
export function parseVersion(
  value: string | null | undefined,
): [number, number, number] | null {
  const match = value ? VERSION_PATTERN.exec(value.trim()) : null;
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** Negative if `a` is older than `b`, 0 if the same, positive if newer; null if either isn't x.y.z. */
export function compareVersions(
  a: string | null | undefined,
  b: string | null | undefined,
): number | null {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return 0;
}

export type UpdateStatus = 'none' | 'available' | 'required';

/**
 * Where a build stands against the platform's latest and required versions.
 * A version that can't be read is never told to update: unknown builds fail
 * open, so an odd client is never locked out by a guess.
 */
export function updateStatus(
  version: string | null | undefined,
  latest: string,
  required: string,
): UpdateStatus {
  const belowRequired = compareVersions(version, required);
  if (belowRequired === null) return 'none';
  if (belowRequired < 0) return 'required';
  const belowLatest = compareVersions(version, latest);
  return belowLatest !== null && belowLatest < 0 ? 'available' : 'none';
}
