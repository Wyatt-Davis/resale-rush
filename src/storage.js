import { BALANCE_CONFIG, MANUAL_FLIP_ITEMS, GENERATOR_FLAVOR } from "./config.js";
import { Decimal } from "./math.js";

export const SAVE_STORAGE_KEY = "resale_rush_save_v2";
export const PREV_V1_SAVE_KEY = "resale_rush_save_v1";
export const V1_ARCHIVE_STORAGE_KEY = "resale_rush_save_v1_archive";
export const LEGACY_SAVE_STORAGE_KEY = "thrift_empire_save_v1";
export const REBALANCE_NOTICE_PENDING_KEY = "resale_rush_v2_rebalance_notice_pending";
export const REBALANCE_NOTICE_DISMISSED_KEY = "resale_rush_v2_rebalance_notice_dismissed";
export const QUARANTINE_STORAGE_KEY = "resale_rush_save_quarantine";
export const CURRENT_SAVE_VERSION = 2;

const VALID_UPGRADE_IDS = new Set([
  ...BALANCE_CONFIG.clickUpgrades.map((u) => u.id),
  ...BALANCE_CONFIG.tierUpgrades.map((u) => u.id),
]);

const VALID_BULK_MODES = new Set(["x1", "x10", "max"]);

export const VALID_FLIP_ITEMS = new Set([
  BALANCE_CONFIG.starterItem.name,
  ...MANUAL_FLIP_ITEMS,
  ...GENERATOR_FLAVOR.flatMap((g) => g.items),
]);

export const VALID_FLIP_SOURCES = new Set([
  "Manual Flip",
  ...BALANCE_CONFIG.generators.map((g) => g.name),
]);

export function isRebalanceNoticeDismissed(storage) {
  return storage.getItem(REBALANCE_NOTICE_DISMISSED_KEY) === "1";
}

export function shouldShowRebalanceNotice(storage) {
  return !isRebalanceNoticeDismissed(storage) && storage.getItem(REBALANCE_NOTICE_PENDING_KEY) === "1";
}

export function dismissRebalanceNotice(storage) {
  storage.setItem(REBALANCE_NOTICE_DISMISSED_KEY, "1");
  storage.removeItem(REBALANCE_NOTICE_PENDING_KEY);
}

function parseNonNegDecimal(raw, fieldName) {
  if (typeof raw !== "string" && typeof raw !== "number") {
    throw new Error(`Invalid ${fieldName}: expected string or number`);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || /nan|infinity/i.test(trimmed)) {
      throw new Error(`Invalid ${fieldName}: non-finite value`);
    }
  } else if (!Number.isFinite(raw)) {
    throw new Error(`Invalid ${fieldName}: non-finite number`);
  }
  const d = new Decimal(raw);
  if (Number.isNaN(d.mantissa) || !Number.isFinite(d.mantissa) || !Number.isFinite(d.exponent)) {
    throw new Error(`Invalid ${fieldName}: parsed to NaN/Infinity`);
  }
  if (d.lt(0)) {
    throw new Error(`Invalid ${fieldName}: negative value not allowed`);
  }
  return d;
}

function parseNonNegInt(raw, fieldName) {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0) {
    throw new Error(`Invalid ${fieldName}: expected non-negative integer`);
  }
  return raw;
}

/**
 * Stepwise migration check for v2 saves.
 * Balance v2 intentionally starts fresh from v1 (v1 localStorage saves are archived on load).
 */
export function migrateSave(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Save must be a JSON object");
  }

  const env = structuredClone(raw);

  if (typeof env.version !== "number" || !Number.isInteger(env.version)) {
    throw new Error("Save version must be an integer");
  }
  if (env.version !== CURRENT_SAVE_VERSION) {
    throw new Error(`Unsupported save version: ${env.version} (expected v${CURRENT_SAVE_VERSION})`);
  }

  return env;
}

/**
 * Strict schema + Decimal validation for v2 save envelopes.
 * Throws descriptive Error on any malformed, tampered, or NaN field.
 * Drops unknown/XSS recentFlips entries without crashing.
 */
export function validateSaveEnvelope(envelope) {
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
    throw new Error("Save envelope must be an object");
  }
  if (envelope.version !== CURRENT_SAVE_VERSION) {
    throw new Error(`Expected save version ${CURRENT_SAVE_VERSION}, got ${envelope.version}`);
  }
  if (typeof envelope.savedAt !== "number" || !Number.isFinite(envelope.savedAt) || envelope.savedAt < 0) {
    throw new Error("Invalid savedAt timestamp");
  }
  const s = envelope.state;
  if (!s || typeof s !== "object" || Array.isArray(s)) {
    throw new Error("Missing save state object");
  }

  const cash = parseNonNegDecimal(s.cash, "state.cash");
  const lifetimeCash = parseNonNegDecimal(s.lifetimeCash, "state.lifetimeCash");
  const runLifetimeCash = parseNonNegDecimal(s.runLifetimeCash ?? s.lifetimeCash, "state.runLifetimeCash");
  const heldFE = parseNonNegDecimal(s.heldFE, "state.heldFE");
  const totalEarnedFE = parseNonNegDecimal(s.totalEarnedFE, "state.totalEarnedFE");

  const totalFlips = parseNonNegInt(s.totalFlips, "state.totalFlips");
  const prestigeCount = parseNonNegInt(s.prestigeCount ?? 0, "state.prestigeCount");

  if (typeof s.starterItemFlipped !== "boolean") {
    throw new Error("Invalid state.starterItemFlipped: expected boolean");
  }

  if (!Array.isArray(s.owned) || s.owned.length !== BALANCE_CONFIG.generators.length) {
    throw new Error(`Invalid state.owned: expected array of ${BALANCE_CONFIG.generators.length} counts`);
  }
  const owned = s.owned.map((val, i) => parseNonNegInt(val, `state.owned[${i}]`));

  if (!Array.isArray(s.boughtUpgrades)) {
    throw new Error("Invalid state.boughtUpgrades: expected array");
  }
  const boughtUpgrades = [];
  for (const id of s.boughtUpgrades) {
    if (typeof id !== "string" || !VALID_UPGRADE_IDS.has(id)) {
      throw new Error(`Unknown upgrade id in save: ${String(id)}`);
    }
    boughtUpgrades.push(id);
  }

  if (!s.perks || typeof s.perks !== "object" || Array.isArray(s.perks)) {
    throw new Error("Invalid state.perks: expected object");
  }
  for (const key of ["seedCapital", "expressListing", "warehouseExpansion"]) {
    if (typeof s.perks[key] !== "boolean") {
      throw new Error(`Invalid state.perks.${key}: expected boolean`);
    }
  }

  const bulkMode = s.bulkMode ?? "x1";
  if (typeof bulkMode !== "string" || !VALID_BULK_MODES.has(bulkMode)) {
    throw new Error(`Invalid state.bulkMode: ${String(bulkMode)}`);
  }

  const recentFlips = [];
  if (s.recentFlips !== undefined) {
    if (!Array.isArray(s.recentFlips)) {
      throw new Error("Invalid state.recentFlips: expected array");
    }
    for (let i = 0; i < s.recentFlips.length && recentFlips.length < 12; i++) {
      const f = s.recentFlips[i];
      if (!f || typeof f !== "object" || Array.isArray(f)) continue;
      if (typeof f.item !== "string" || !VALID_FLIP_ITEMS.has(f.item)) continue;
      if (typeof f.source !== "string" || !VALID_FLIP_SOURCES.has(f.source)) continue;
      let amt;
      let id;
      try {
        amt = parseNonNegDecimal(f.amount, `recentFlips[${i}].amount`);
        id = parseNonNegInt(f.id ?? i + 1, `recentFlips[${i}].id`);
      } catch {
        continue;
      }
      const ts = typeof f.timestamp === "number" && Number.isFinite(f.timestamp) ? f.timestamp : envelope.savedAt;
      recentFlips.push({ id, item: f.item, amount: amt.toString(), source: f.source, timestamp: ts });
    }
  }

  return {
    version: CURRENT_SAVE_VERSION,
    savedAt: envelope.savedAt,
    state: {
      cash: cash.toString(),
      lifetimeCash: lifetimeCash.toString(),
      runLifetimeCash: runLifetimeCash.toString(),
      totalFlips,
      starterItemFlipped: s.starterItemFlipped,
      owned,
      boughtUpgrades,
      heldFE: heldFE.toString(),
      totalEarnedFE: totalEarnedFE.toString(),
      prestigeCount,
      perks: {
        seedCapital: s.perks.seedCapital,
        expressListing: s.perks.expressListing,
        warehouseExpansion: s.perks.warehouseExpansion,
      },
      bulkMode,
      recentFlips,
    },
  };
}

export function createSaveEnvelope(engine, nowMs = Date.now()) {
  return {
    version: CURRENT_SAVE_VERSION,
    savedAt: nowMs,
    state: engine.serializeState(),
  };
}

/**
 * UTF-8-safe Base64 encode
 */
export function encodeSaveBase64(envelope) {
  const json = JSON.stringify(envelope);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * UTF-8-safe Base64 decode + migrate + strict schema validation
 */
export function decodeSaveBase64(encoded) {
  try {
    if (typeof encoded !== "string" || !encoded.trim()) {
      return { ok: false, error: "Import string is empty." };
    }
    const clean = encoded.trim();
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = JSON.parse(json);
    const migrated = migrateSave(parsed);
    const validated = validateSaveEnvelope(migrated);
    return { ok: true, envelope: validated };
  } catch (err) {
    return { ok: false, error: err?.message || "Invalid save string." };
  }
}

export function saveToStorage(storage, engine, nowMs = Date.now()) {
  const envelope = createSaveEnvelope(engine, nowMs);
  const serialized = JSON.stringify(envelope);
  storage.setItem(SAVE_STORAGE_KEY, serialized);
  return envelope;
}

export function loadFromStorage(storage) {
  const rawV2 = storage.getItem(SAVE_STORAGE_KEY);
  if (rawV2) {
    try {
      const parsed = JSON.parse(rawV2);
      const migrated = migrateSave(parsed);
      const validated = validateSaveEnvelope(migrated);
      return {
        status: "ok",
        envelope: validated,
        archivedV1: false,
        showRebalanceNotice: shouldShowRebalanceNotice(storage),
      };
    } catch (err) {
      try {
        storage.setItem(
          QUARANTINE_STORAGE_KEY,
          JSON.stringify({ quarantinedAt: Date.now(), reason: err?.message || "corrupt", sourceKey: SAVE_STORAGE_KEY, raw: rawV2 })
        );
        storage.removeItem(SAVE_STORAGE_KEY);
      } catch {}
      return {
        status: "quarantined",
        error: err?.message || "Corrupt save quarantined",
        archivedV1: false,
        showRebalanceNotice: shouldShowRebalanceNotice(storage),
      };
    }
  }

  // No v2 save yet: check for v1 save (resale_rush_save_v1 or legacy thrift_empire_save_v1)
  const rawV1 = storage.getItem(PREV_V1_SAVE_KEY) || storage.getItem(LEGACY_SAVE_STORAGE_KEY);
  if (rawV1) {
    if (!storage.getItem(V1_ARCHIVE_STORAGE_KEY)) {
      storage.setItem(V1_ARCHIVE_STORAGE_KEY, rawV1);
    }
    if (!isRebalanceNoticeDismissed(storage)) {
      storage.setItem(REBALANCE_NOTICE_PENDING_KEY, "1");
    }
    return {
      status: "reset_v2",
      archivedV1: true,
      showRebalanceNotice: shouldShowRebalanceNotice(storage),
    };
  }

  return {
    status: "empty",
    archivedV1: false,
    showRebalanceNotice: shouldShowRebalanceNotice(storage),
  };
}
