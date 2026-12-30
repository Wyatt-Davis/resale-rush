import { BALANCE_CONFIG, MANUAL_FLIP_ITEMS, GENERATOR_FLAVOR } from "./config.js";
import { Decimal, nextGenCost, bulkGenCost, maxAffordableGen, calcClaimableFE, calcFEProfitMultiplier, calcOfflineProgress } from "./math.js";

const MAX_RECENT_FLIPS = 12;
const AUTO_FLIP_INTERVAL_SEC = 3.5;

export class GameEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.cash = new Decimal(0);
    this.lifetimeCash = new Decimal(0);
    this.runLifetimeCash = new Decimal(0);
    this.totalFlips = 0;
    this.starterItemFlipped = false;
    this.owned = BALANCE_CONFIG.generators.map(() => 0);
    this.boughtUpgrades = new Set();
    this.heldFE = new Decimal(0);
    this.totalEarnedFE = new Decimal(0);
    this.prestigeCount = 0;
    this.perks = {
      seedCapital: false,
      expressListing: false,
      warehouseExpansion: false,
    };
    this.bulkMode = "x1"; // "x1" | "x10" | "max"
    this.recentFlips = [];
    this._flipSeq = 0;
    this._manualItemIdx = 0;
    this._autoItemIdx = 0;
    this._autoFlipAccumSec = 0;
  }

  serializeState() {
    return {
      cash: this.cash.toString(),
      lifetimeCash: this.lifetimeCash.toString(),
      runLifetimeCash: this.runLifetimeCash.toString(),
      totalFlips: this.totalFlips,
      starterItemFlipped: this.starterItemFlipped,
      owned: [...this.owned],
      boughtUpgrades: Array.from(this.boughtUpgrades),
      heldFE: this.heldFE.toString(),
      totalEarnedFE: this.totalEarnedFE.toString(),
      prestigeCount: this.prestigeCount,
      perks: {
        seedCapital: this.perks.seedCapital,
        expressListing: this.perks.expressListing,
        warehouseExpansion: this.perks.warehouseExpansion,
      },
      bulkMode: this.bulkMode,
      recentFlips: this.recentFlips.map((f) => ({
        id: f.id,
        item: f.item,
        amount: f.amount.toString(),
        source: f.source,
        timestamp: f.timestamp,
      })),
    };
  }

  hydrateState(state) {
    this.cash = new Decimal(state.cash);
    this.lifetimeCash = new Decimal(state.lifetimeCash);
    this.runLifetimeCash = new Decimal(state.runLifetimeCash ?? state.lifetimeCash);
    this.totalFlips = state.totalFlips;
    this.starterItemFlipped = state.starterItemFlipped;
    this.owned = [...state.owned];
    this.boughtUpgrades = new Set(state.boughtUpgrades);
    this.heldFE = new Decimal(state.heldFE);
    this.totalEarnedFE = new Decimal(state.totalEarnedFE);
    this.prestigeCount = state.prestigeCount ?? 0;
    this.perks = {
      seedCapital: Boolean(state.perks.seedCapital),
      expressListing: Boolean(state.perks.expressListing),
      warehouseExpansion: Boolean(state.perks.warehouseExpansion),
    };
    this.bulkMode = state.bulkMode || "x1";
    this.recentFlips = (state.recentFlips || []).map((f) => ({
      id: f.id,
      item: f.item,
      amount: new Decimal(f.amount),
      source: f.source,
      timestamp: f.timestamp,
    }));
    this._flipSeq = this.recentFlips.reduce((max, f) => Math.max(max, f.id), 0);
    this._manualItemIdx = Math.max(0, this.totalFlips - (this.starterItemFlipped ? 1 : 0));
    this._autoItemIdx = 0;
    this._autoFlipAccumSec = 0;
  }

  getFEProfitMultiplier() {
    return calcFEProfitMultiplier(this.heldFE);
  }

  getPerkIncomeMultiplier() {
    return this.perks.expressListing
      ? new Decimal(BALANCE_CONFIG.legacyPerks.expressListing.incomeMult)
      : new Decimal(1);
  }

  getClickMultiplier() {
    let mult = new Decimal(1);
    for (const u of BALANCE_CONFIG.clickUpgrades) {
      if (this.boughtUpgrades.has(u.id)) {
        mult = mult.mul(u.mult);
      }
    }
    return mult;
  }

  getClickIncome() {
    return new Decimal(BALANCE_CONFIG.starterItem.baseClickValue)
      .mul(this.getClickMultiplier())
      .mul(this.getFEProfitMultiplier());
  }

  getGeneratorTierMultiplier(genIndex) {
    const upg = BALANCE_CONFIG.tierUpgrades[genIndex];
    if (upg && this.boughtUpgrades.has(upg.id)) {
      return new Decimal(upg.mult);
    }
    return new Decimal(1);
  }

  getGeneratorIncomePerSec(genIndex) {
    const gen = BALANCE_CONFIG.generators[genIndex];
    const count = this.owned[genIndex] || 0;
    if (count <= 0) return new Decimal(0);
    return new Decimal(gen.baseIncome)
      .mul(count)
      .mul(this.getGeneratorTierMultiplier(genIndex))
      .mul(this.getPerkIncomeMultiplier())
      .mul(this.getFEProfitMultiplier());
  }

  getGeneratorUnitIncomePerSec(genIndex) {
    const gen = BALANCE_CONFIG.generators[genIndex];
    return new Decimal(gen.baseIncome)
      .mul(this.getGeneratorTierMultiplier(genIndex))
      .mul(this.getPerkIncomeMultiplier())
      .mul(this.getFEProfitMultiplier());
  }

  getTotalIncomePerSec() {
    let sum = new Decimal(0);
    for (let i = 0; i < BALANCE_CONFIG.generators.length; i++) {
      const gen = BALANCE_CONFIG.generators[i];
      if (this.owned[i] > 0) {
        sum = sum.add(
          new Decimal(gen.baseIncome)
            .mul(this.owned[i])
            .mul(this.getGeneratorTierMultiplier(i))
        );
      }
    }
    return sum.mul(this.getPerkIncomeMultiplier()).mul(this.getFEProfitMultiplier());
  }

  getHighestOwnedTierIndex() {
    for (let i = BALANCE_CONFIG.generators.length - 1; i >= 0; i--) {
      if (this.owned[i] > 0) return i;
    }
    return -1;
  }

  getCurrentStarterOrNextItemName() {
    if (!this.starterItemFlipped) {
      return BALANCE_CONFIG.starterItem.name;
    }
    return MANUAL_FLIP_ITEMS[this._manualItemIdx % MANUAL_FLIP_ITEMS.length];
  }

  _pushFlip({ item, amount, source, nowMs }) {
    this._flipSeq += 1;
    this.recentFlips.unshift({
      id: this._flipSeq,
      item,
      amount: new Decimal(amount),
      source,
      timestamp: nowMs,
    });
    if (this.recentFlips.length > MAX_RECENT_FLIPS) {
      this.recentFlips.length = MAX_RECENT_FLIPS;
    }
  }

  flipItem(nowMs = Date.now()) {
    const amount = this.getClickIncome();
    let itemName;
    if (!this.starterItemFlipped) {
      itemName = BALANCE_CONFIG.starterItem.name;
      this.starterItemFlipped = true;
    } else {
      itemName = MANUAL_FLIP_ITEMS[this._manualItemIdx % MANUAL_FLIP_ITEMS.length];
      this._manualItemIdx += 1;
    }

    this.cash = this.cash.add(amount);
    this.lifetimeCash = this.lifetimeCash.add(amount);
    this.runLifetimeCash = this.runLifetimeCash.add(amount);
    this.totalFlips += 1;

    this._pushFlip({
      item: itemName,
      amount,
      source: "Manual Flip",
      nowMs,
    });

    return { item: itemName, amount };
  }

  tick(dtSec, nowMs = Date.now()) {
    if (!Number.isFinite(dtSec) || dtSec <= 0) return new Decimal(0);
    const ips = this.getTotalIncomePerSec();
    if (ips.lte(0)) return new Decimal(0);

    const earned = ips.mul(dtSec);
    this.cash = this.cash.add(earned);
    this.lifetimeCash = this.lifetimeCash.add(earned);
    this.runLifetimeCash = this.runLifetimeCash.add(earned);

    this._autoFlipAccumSec += dtSec;
    if (this._autoFlipAccumSec >= AUTO_FLIP_INTERVAL_SEC) {
      this._autoFlipAccumSec = this._autoFlipAccumSec % AUTO_FLIP_INTERVAL_SEC;
      const topTier = this.getHighestOwnedTierIndex();
      if (topTier >= 0) {
        const gen = BALANCE_CONFIG.generators[topTier];
        const flavor = GENERATOR_FLAVOR[topTier];
        const item = flavor.items[this._autoItemIdx % flavor.items.length];
        this._autoItemIdx += 1;
        this._pushFlip({
          item,
          amount: this.getGeneratorIncomePerSec(topTier),
          source: gen.name,
          nowMs,
        });
      }
    }

    return earned;
  }

  applyOfflineProgress(savedAtMs, nowMs = Date.now()) {
    const ips = this.getTotalIncomePerSec();
    const res = calcOfflineProgress(ips, savedAtMs, nowMs, this.perks.warehouseExpansion);
    if (res.earned.gt(0)) {
      this.cash = this.cash.add(res.earned);
      this.lifetimeCash = this.lifetimeCash.add(res.earned);
      this.runLifetimeCash = this.runLifetimeCash.add(res.earned);
    }
    return res;
  }

  setBulkMode(mode) {
    if (mode === "x1" || mode === "x10" || mode === "max") {
      this.bulkMode = mode;
    }
  }

  isGeneratorVisible(genIndex) {
    const gen = BALANCE_CONFIG.generators[genIndex];
    if (!gen) return false;
    return this.owned[genIndex] > 0 || this.runLifetimeCash.gte(gen.visibleAt);
  }

  getGeneratorPurchaseQuote(genIndex, mode = this.bulkMode) {
    const gen = BALANCE_CONFIG.generators[genIndex];
    const owned = this.owned[genIndex];

    if (mode === "x1") {
      const cost = nextGenCost(gen.baseCost, gen.rate, owned);
      return { count: 1, cost, canAfford: this.cash.gte(cost) };
    }
    if (mode === "x10") {
      const cost = bulkGenCost(gen.baseCost, gen.rate, owned, 10);
      return { count: 10, cost, canAfford: this.cash.gte(cost) };
    }
    const maxCount = maxAffordableGen(gen.baseCost, gen.rate, owned, this.cash);
    if (maxCount <= 0) {
      const nextOne = nextGenCost(gen.baseCost, gen.rate, owned);
      return { count: 0, displayCount: 1, cost: nextOne, canAfford: false };
    }
    const cost = bulkGenCost(gen.baseCost, gen.rate, owned, maxCount);
    return { count: maxCount, displayCount: maxCount, cost, canAfford: true };
  }

  buyGenerator(genIndex, mode = this.bulkMode) {
    if (!this.isGeneratorVisible(genIndex)) return { bought: 0, cost: new Decimal(0) };
    const quote = this.getGeneratorPurchaseQuote(genIndex, mode);
    if (!quote.canAfford || quote.count <= 0) {
      return { bought: 0, cost: new Decimal(0) };
    }
    this.cash = this.cash.sub(quote.cost);
    if (this.cash.lt(0)) this.cash = new Decimal(0);
    this.owned[genIndex] += quote.count;
    return { bought: quote.count, cost: quote.cost };
  }

  getAllUpgrades() {
    const clickList = BALANCE_CONFIG.clickUpgrades.map((u) => ({
      ...u,
      kind: "click",
      description: `${u.mult}x manual flip value`,
      unlocked: this.boughtUpgrades.has(u.id) || this.runLifetimeCash.gte(u.visibleAt),
      bought: this.boughtUpgrades.has(u.id),
      canAfford: !this.boughtUpgrades.has(u.id) && this.cash.gte(u.cost),
    }));

    const tierList = BALANCE_CONFIG.tierUpgrades.map((u) => {
      const gen = BALANCE_CONFIG.generators[u.genIndex];
      return {
        ...u,
        kind: "tier",
        description: `${u.mult}x ${gen.name} income (req: ${u.reqOwned} owned)`,
        unlocked: this.boughtUpgrades.has(u.id) || this.owned[u.genIndex] >= u.reqOwned,
        bought: this.boughtUpgrades.has(u.id),
        canAfford:
          !this.boughtUpgrades.has(u.id) &&
          this.owned[u.genIndex] >= u.reqOwned &&
          this.cash.gte(u.cost),
      };
    });

    return [...clickList, ...tierList];
  }

  getVisibleUpgrades() {
    return this.getAllUpgrades().filter((u) => u.unlocked);
  }

  buyUpgrade(upgradeId) {
    if (this.boughtUpgrades.has(upgradeId)) return false;
    const all = this.getAllUpgrades();
    const target = all.find((u) => u.id === upgradeId);
    if (!target || !target.unlocked || !target.canAfford) return false;

    this.cash = this.cash.sub(target.cost);
    if (this.cash.lt(0)) this.cash = new Decimal(0);
    this.boughtUpgrades.add(target.id);
    return true;
  }

  // --- Prestige & Legacy Perks ---

  isPrestigePanelVisible() {
    return (
      this.prestigeCount > 0 ||
      this.heldFE.gt(0) ||
      this.totalEarnedFE.gt(0) ||
      this.lifetimeCash.gte(BALANCE_CONFIG.prestige.unlockLifetimeCash * 0.5)
    );
  }

  getClaimableFE() {
    return calcClaimableFE(this.lifetimeCash, this.totalEarnedFE);
  }

  getPrestigePreview() {
    const claimableFE = this.getClaimableFE();
    const currentHeldFE = this.heldFE;
    const projectedHeldFE = currentHeldFE.add(claimableFE);
    const currentBonusPct = calcFEProfitMultiplier(currentHeldFE).sub(1).mul(100);
    const projectedBonusPct = calcFEProfitMultiplier(projectedHeldFE).sub(1).mul(100);
    const unlocked = this.lifetimeCash.gte(BALANCE_CONFIG.prestige.unlockLifetimeCash);
    return {
      unlocked,
      canPrestige: unlocked && claimableFE.gt(0),
      claimableFE,
      currentHeldFE,
      projectedHeldFE,
      currentBonusPct,
      projectedBonusPct,
    };
  }

  retireAndFranchise() {
    const claimable = this.getClaimableFE();
    if (claimable.lte(0)) return { ok: false, gainedFE: new Decimal(0) };

    this.heldFE = this.heldFE.add(claimable);
    this.totalEarnedFE = this.totalEarnedFE.add(claimable);
    this.prestigeCount += 1;

    // Clear run state; keep FE, perks, lifetimeCash, totalFlips, prestigeCount
    const startingCash = this.perks.seedCapital
      ? new Decimal(BALANCE_CONFIG.legacyPerks.seedCapital.startingCash)
      : new Decimal(0);

    this.cash = startingCash;
    this.runLifetimeCash = startingCash;
    this.owned = BALANCE_CONFIG.generators.map(() => 0);
    this.boughtUpgrades.clear();
    this.starterItemFlipped = false;
    this.recentFlips = [];
    this._manualItemIdx = 0;
    this._autoItemIdx = 0;
    this._autoFlipAccumSec = 0;

    return { ok: true, gainedFE: claimable };
  }

  getLegacyPerksList() {
    const p = BALANCE_CONFIG.legacyPerks;
    return [
      {
        key: "seedCapital",
        id: p.seedCapital.id,
        name: p.seedCapital.name,
        costFE: p.seedCapital.costFE,
        description: `Start every run with $${p.seedCapital.startingCash} cash`,
        owned: this.perks.seedCapital,
        canAfford: !this.perks.seedCapital && this.heldFE.gte(p.seedCapital.costFE),
      },
      {
        key: "expressListing",
        id: p.expressListing.id,
        name: p.expressListing.name,
        costFE: p.expressListing.costFE,
        description: `+${Math.round((p.expressListing.incomeMult - 1) * 100)}% global generator income`,
        owned: this.perks.expressListing,
        canAfford: !this.perks.expressListing && this.heldFE.gte(p.expressListing.costFE),
      },
      {
        key: "warehouseExpansion",
        id: p.warehouseExpansion.id,
        name: p.warehouseExpansion.name,
        costFE: p.warehouseExpansion.costFE,
        description: "Raises offline progress cap from 8h to 16h",
        owned: this.perks.warehouseExpansion,
        canAfford: !this.perks.warehouseExpansion && this.heldFE.gte(p.warehouseExpansion.costFE),
      },
    ];
  }

  buyLegacyPerk(perkKey) {
    const perkCfg = BALANCE_CONFIG.legacyPerks[perkKey];
    if (!perkCfg) return false;
    if (this.perks[perkKey]) return false;
    if (this.heldFE.lt(perkCfg.costFE)) return false;

    this.heldFE = this.heldFE.sub(perkCfg.costFE);
    this.perks[perkKey] = true;

    // If Seed Capital is bought on a fresh run before earning startingCash, top up starting cash immediately
    if (perkKey === "seedCapital" && this.runLifetimeCash.lt(perkCfg.startingCash)) {
      const topUp = new Decimal(perkCfg.startingCash).sub(this.runLifetimeCash);
      this.cash = this.cash.add(topUp);
      this.runLifetimeCash = this.runLifetimeCash.add(topUp);
      this.lifetimeCash = this.lifetimeCash.add(topUp);
    }

    return true;
  }
}
