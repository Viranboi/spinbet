import type { RoundState } from "./upcomingOdds";

export interface CrashVariant {
  id: string;
  name: string;
  route: string;
  salt: string;
  tagline: string;
}

export const CRASH_VARIANTS: CrashVariant[] = [
  { id: "redline", name: "Redline", route: "/redline", salt: "redline-r1", tagline: "Hot start, fast exit" },
  { id: "afterburn", name: "Afterburn", route: "/afterburn", salt: "afterburn-a7", tagline: "Burn rubber, bank big" },
  { id: "skyflare", name: "Skyflare", route: "/skyflare", salt: "skyflare-s3", tagline: "Catch the blue flare" },
  { id: "updraft", name: "Updraft", route: "/updraft", salt: "updraft-u5", tagline: "Ride the green lift" },
  { id: "cloudrush", name: "CloudRush", route: "/cloudrush", salt: "cloudrush-c9", tagline: "Soar through the clouds" },
  { id: "aerorise", name: "AeroRise", route: "/aerorise", salt: "aerorise-e2", tagline: "Purple sky takeover" },
  { id: "turbo-climb", name: "TurboClimb", route: "/turbo-climb", salt: "turboclimb-t4", tagline: "Maximum climb energy" },
  { id: "crimson-fly", name: "CrimsonFly", route: "/crimson-fly", salt: "crimsonfly-f8", tagline: "Deep red, high stakes" },
  { id: "altitude-x", name: "AltitudeX", route: "/altitude-x", salt: "altitude-x6", tagline: "Go beyond the ceiling" },
  { id: "windrider", name: "WindRider", route: "/windrider", salt: "windrider-w1", tagline: "Surf the rising wind" },
];

export const CRASH_VARIANT_ROUTES = CRASH_VARIANTS.map((v) => v.route);

export function getCrashVariant(id?: string): CrashVariant | undefined {
  return CRASH_VARIANTS.find((v) => v.id === id);
}

export function isSkyLiftVariant(id?: string): boolean {
  return !id || id === "skylift";
}

function fallbackFirst8(secret: string, message: string): string {
  const input = `${secret}\u0000${message}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c + i, 2654435761) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

async function first8Hex(secret: string, message: string): Promise<string> {
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
      const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
      return Array.from(new Uint8Array(sig))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .slice(0, 8);
    }
  } catch {
    /* fallback below */
  }
  return fallbackFirst8(secret, message);
}

const LOCAL_EPOCH = Date.UTC(2026, 0, 1);
const LOCAL_BET_MS = 4000;
const LOCAL_PLAY_MS = 10000;
const LOCAL_END_MS = 5000;
const LOCAL_ROUND_MS = LOCAL_BET_MS + LOCAL_PLAY_MS + LOCAL_END_MS;

function randomHex(bytes: number): string {
  try {
    const values = new Uint8Array(bytes);
    crypto.getRandomValues(values);
    return Array.from(values).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return Array.from({ length: bytes }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
  }
}

export function getLocalSeed(variantId: string): string {
  const key = `letsbet_local_seed_${variantId}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const seed = `local-${variantId}-${randomHex(16)}`;
    localStorage.setItem(key, seed);
    return seed;
  } catch {
    return `local-${variantId}`;
  }
}

export function buildLocalRoundState(variantId: string): RoundState {
  const now = Date.now();
  const roundIndex = Math.max(0, Math.floor((now - LOCAL_EPOCH) / LOCAL_ROUND_MS));
  const roundStart = LOCAL_EPOCH + roundIndex * LOCAL_ROUND_MS;
  const msIntoPhase = now - roundStart;
  const phase: RoundState["phase"] =
    msIntoPhase < LOCAL_BET_MS ? "BET" : msIntoPhase < LOCAL_BET_MS + LOCAL_PLAY_MS ? "PLAYING" : "GAMEEND";

  return {
    now,
    roundIndex,
    roundStart,
    msIntoPhase,
    phase,
    betMs: LOCAL_BET_MS,
    playMs: LOCAL_PLAY_MS,
    endMs: LOCAL_END_MS,
    roundMs: LOCAL_ROUND_MS,
    current: 1,
    next: [1, 1, 1],
    history: [1, 1, 1, 1, 1],
    serverSeed: getLocalSeed(variantId),
    clientSeed: `local-device:${variantId}`,
    nonce: roundIndex,
    hash: "local-device",
  };
}

export async function deriveCrashPoint(
  serverSeed: string | undefined,
  clientSeed: string | undefined,
  variantId: string,
  nonce: number
): Promise<number> {
  const variant = getCrashVariant(variantId);
  if (!variant) return 1;
  const hex = await first8Hex(serverSeed || "unknown", `${clientSeed || "unknown"}:${variant.salt}:${nonce}`);
  const h = parseInt(hex, 16) / 0xffffffff;
  if (!Number.isFinite(h) || h <= 0) return 1;
  return Math.max(1, Math.floor((0.97 / h) * 100) / 100);
}

export interface DerivedRoundOdds {
  current: number;
  history: number[];
  next: number[];
}

export async function getRoundOdds(round: RoundState, variantId?: string): Promise<DerivedRoundOdds> {
  if (isSkyLiftVariant(variantId)) {
    return { current: round.current, history: round.history, next: round.next };
  }
  const idx = Number.isFinite(round.nonce) ? Number(round.nonce) : round.roundIndex;
  const seed = round.serverSeed;
  const client = round.clientSeed;
  const current = await deriveCrashPoint(seed, client, variantId!, idx);

  const historyOffsets = round.history.length
    ? round.history.map((_, i) => i + 1)
    : [1, 2, 3, 4, 5];
  const nextOffsets = round.next.length ? round.next.map((_, i) => i + 1) : [1, 2, 3];

  const history = await Promise.all(
    historyOffsets.map((offset) => deriveCrashPoint(seed, client, variantId!, idx - offset))
  );
  const next = await Promise.all(
    nextOffsets.map((offset) => deriveCrashPoint(seed, client, variantId!, idx + offset))
  );

  return { current, history, next };
}
