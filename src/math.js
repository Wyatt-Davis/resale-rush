import Decimal from "../vendor/break_infinity.esm.js";
import { BALANCE_CONFIG } from "./config.js";

export { Decimal };

/**
 * Next single-unit cost: cost(k) = base * rate^k
 */
export function nextGenCost(baseCost, rate, owned) {
  return new Decimal(baseCost).mul(Decimal.pow(rate, owned));
}

/**
 * Closed-form bulk cost for n units starting at k owned:
 * base * rate^k * (rate^n - 1) / (rate - 1)
 */
export function bulkGenCost(baseCost, rate, owned, count) {
  if (count <= 0) return new Decimal(0);
  if (count === 1) return nextGenCost(baseCost, rate, owned);
  const b = new Decimal(baseCost);
  const r = new Decimal(rate);
  return b
    .mul(Decimal.pow(r, owned))
    .mul(Decimal.pow(r, count).sub(1))
    .div(r.sub(1));
}

/**
 * Closed-form max affordable units with cash c starting at k owned:
 * floor(log(c * (rate - 1) / (base * rate^k) + 1) / log(rate))
 * Includes boundary guard against 1-ULP floating-point drift.
 */
export function maxAffordableGen(baseCost, rate, owned, cash) {
  const c = cash instanceof Decimal ? cash : new Decimal(cash);
  if (c.lte(0)) return 0;
  const firstCost = nextGenCost(baseCost, rate, owned);
  if (c.lt(firstCost)) return 0;

  const r = new Decimal(rate);
  const arg = c.mul(r.sub(1)).div(firstCost).add(1);
  let n = Math.floor(arg.ln() / Math.log(rate));
  if (!Number.isFinite(n) || n < 0) n = 0;

  let steps = 0;
  while (n > 0 && bulkGenCost(baseCost, rate, owned, n).gt(c) && steps < 8) {
    n -= 1;
    steps += 1;
  }
  steps = 0;
  while (bulkGenCost(baseCost, rate, owned, n + 1).lte(c) && steps < 8) {
    n += 1;
    steps += 1;
  }
  return n;
}

/**
 * claimableFE = max(0, floor(cbrt(lifetimeCash / 1e5)) - totalEarnedFE)
 * Unlocked at lifetimeCash >= $5,000,000.
 */
export function calcClaimableFE(lifetimeCash, totalEarnedFE = 0) {
  const life = lifetimeCash instanceof Decimal ? lifetimeCash : new Decimal(lifetimeCash);
  const earned = totalEarnedFE instanceof Decimal ? totalEarnedFE : new Decimal(totalEarnedFE);
  if (life.lt(BALANCE_CONFIG.prestige.unlockLifetimeCash)) {
    return new Decimal(0);
  }
  const totalPossible = life
    .div(BALANCE_CONFIG.prestige.feDivisor)
    .pow(BALANCE_CONFIG.prestige.feExponent)
    .floor();
  const diff = totalPossible.sub(earned);
  return diff.gt(0) ? diff : new Decimal(0);
}

/**
 * Diminishing-return FE profit multiplier:
 * 1 + 0.55 * heldFE^0.60
 */
export function calcFEProfitMultiplier(heldFE) {
  const fe = heldFE instanceof Decimal ? heldFE : new Decimal(heldFE);
  if (fe.lte(0)) return new Decimal(1);
  return new Decimal(1).add(
    fe.pow(BALANCE_CONFIG.prestige.feBonusPower).mul(BALANCE_CONFIG.prestige.feBonusCoeff)
  );
}

/**
 * Offline progress capped at 8h (16h with Warehouse Expansion).
 * Negative clock delta returns $0 and showModal: false.
 * Modal triggers when elapsedMs >= 60s.
 */
export function calcOfflineProgress(incomePerSec, savedAtMs, nowMs, hasWarehouseExpansion) {
  const ips = incomePerSec instanceof Decimal ? incomePerSec : new Decimal(incomePerSec);
  const capHours = hasWarehouseExpansion
    ? BALANCE_CONFIG.offline.expandedCapHours
    : BALANCE_CONFIG.offline.defaultCapHours;
  const maxOfflineMs = capHours * 3600 * 1000;
  const rawDelta = Number.isFinite(nowMs) && Number.isFinite(savedAtMs) ? nowMs - savedAtMs : 0;
  const elapsedMs = Math.max(0, Math.min(rawDelta, maxOfflineMs));
  const wasCapped = rawDelta > maxOfflineMs;
  const earned =
    ips.gt(0) && elapsedMs > 0
      ? ips.mul(elapsedMs / 1000).mul(BALANCE_CONFIG.offline.efficiency)
      : new Decimal(0);
  const showModal = elapsedMs >= BALANCE_CONFIG.offline.modalMinSec * 1000;
  return {
    elapsedMs,
    maxOfflineMs,
    capHours,
    wasCapped,
    earned,
    showModal,
  };
}

/**
 * Format Decimal currency:
 * $0.00 below 1K, then $K / $M / $B / $T, switching to scientific ($1.23e15) at >= 1e15.
 */
export function formatMoney(value) {
  const d = value instanceof Decimal ? value : new Decimal(value);
  if (!Number.isFinite(d.mantissa) || !Number.isFinite(d.exponent) || Number.isNaN(d.mantissa)) {
    return "$0.00";
  }
  if (d.eq(0)) return "$0.00";

  const sign = d.lt(0) ? "-" : "";
  const abs = d.abs();

  if (abs.gte(1e15)) {
    let mant = abs.mantissa;
    let exp = abs.exponent;
    let rounded = Number(mant.toFixed(2));
    if (rounded >= 10) {
      rounded = 1.0;
      exp += 1;
    }
    return `${sign}$${rounded.toFixed(2)}e${exp}`;
  }

  const num = abs.toNumber();
  if (num < 1e3) return `${sign}$${num.toFixed(2)}`;
  if (num < 1e6) return `${sign}$${(num / 1e3).toFixed(2)}K`;
  if (num < 1e9) return `${sign}$${(num / 1e6).toFixed(2)}M`;
  if (num < 1e12) return `${sign}$${(num / 1e9).toFixed(2)}B`;
  return `${sign}$${(num / 1e12).toFixed(2)}T`;
}

export function formatRate(value) {
  return `${formatMoney(value)}/s`;
}

export function formatWhole(value) {
  const d = value instanceof Decimal ? value : new Decimal(value);
  if (d.gte(1e15)) {
    let rounded = Number(d.mantissa.toFixed(2));
    let exp = d.exponent;
    if (rounded >= 10) {
      rounded = 1.0;
      exp += 1;
    }
    return `${rounded.toFixed(2)}e${exp}`;
  }
  return Math.floor(d.toNumber()).toLocaleString("en-US");
}

export function formatDuration(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}
