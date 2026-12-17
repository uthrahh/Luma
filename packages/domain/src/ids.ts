import { sha1 } from "@noble/hashes/legacy.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import type { Day } from "./dates";

/** Fixed namespace for every deterministic LifeOS id. Never change it: ids derived from it are stored. */
export const LIFEOS_NAMESPACE = "5f1d6c3e-2a4b-4c8d-9e0f-7a6b5c4d3e2f";

function uuidToBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, "");
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error(`Invalid UUID: ${uuid}`);
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** RFC 4122 version-5 (name-based, SHA-1) UUID. */
export function uuidv5(name: string, namespace: string = LIFEOS_NAMESPACE): string {
  const ns = uuidToBytes(namespace);
  const nameBytes = utf8ToBytes(name);
  const input = new Uint8Array(ns.length + nameBytes.length);
  input.set(ns);
  input.set(nameBytes, ns.length);
  const hash = sha1(input);
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  return bytesToUuid(hash);
}

/** RFC 4122 version-4 UUID from an injected source of random bytes (crypto differs per platform). */
export function uuidv4(randomBytes: (length: number) => Uint8Array): string {
  const bytes = randomBytes(16);
  if (bytes.length < 16) throw new Error("randomBytes returned fewer than 16 bytes");
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return bytesToUuid(bytes);
}

/** Seed rows: the same starter or personal-setup item gets the same id on every device. */
export function seedId(kind: string, key: string): string {
  return uuidv5(`seed:${kind}:${key}`);
}

/** One log per habit per day, so two offline devices ticking the same habit merge instead of duplicating. */
export function habitLogId(habitId: string, day: Day): string {
  return uuidv5(`habit_log:${habitId}:${day}`);
}

export function dayPlanId(day: Day): string {
  return uuidv5(`day_plan:${day}`);
}

export function settingId(key: string): string {
  return uuidv5(`setting:${key}`);
}
