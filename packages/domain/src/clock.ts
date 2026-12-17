/**
 * Hybrid logical clock for `updated_at`: never goes backwards on a device and
 * moves past any newer timestamp seen from another device, so an edit made
 * after a sync always beats what was synced.
 */
export interface Clock {
  /** A fresh timestamp, strictly greater than every one issued or observed before. */
  next(): number;
  /** Record a timestamp seen from elsewhere (a pulled row). */
  observe(timestamp: number): void;
  peek(): number;
}

export function createClock(now: () => number, initial = 0): Clock {
  let last = initial;
  return {
    next() {
      last = Math.max(now(), last + 1);
      return last;
    },
    observe(timestamp) {
      if (timestamp > last) last = timestamp;
    },
    peek() {
      return last;
    },
  };
}

export interface Versioned {
  updatedAt: number;
  deviceId: string;
}

/**
 * Last-write-wins ordering shared by the device and the server: later
 * `updatedAt` wins, ties broken by `deviceId` so both sides pick the same row.
 */
export function isNewer(candidate: Versioned, current: Versioned): boolean {
  if (candidate.updatedAt !== current.updatedAt) return candidate.updatedAt > current.updatedAt;
  return candidate.deviceId > current.deviceId;
}
