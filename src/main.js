import { BALANCE_CONFIG, ART_ASSETS, resolveItemSprite } from "./config.js";
import { formatMoney, formatRate, formatWhole, formatDuration } from "./math.js";
import { GameEngine } from "./engine.js";
import {
  SAVE_STORAGE_KEY,
  PREV_V1_SAVE_KEY,
  LEGACY_SAVE_STORAGE_KEY,
  createSaveEnvelope,
  encodeSaveBase64,
  decodeSaveBase64,
  saveToStorage,
  loadFromStorage,
  dismissRebalanceNotice,
} from "./storage.js";

const AUTOSAVE_INTERVAL_MS = 15_000;

const engine = new GameEngine();

const els = {
  cashValue: document.getElementById("hud-cash"),
  ipsValue: document.getElementById("hud-ips"),
  lifetimeValue: document.getElementById("hud-lifetime"),
  clickPowerValue: document.getElementById("hud-click-power"),
  feSep: document.getElementById("hud-fe-sep"),
  feMetric: document.getElementById("hud-fe-metric"),
  feValue: document.getElementById("hud-fe"),
  storefrontTier: document.getElementById("storefront-tier-label"),
  storefrontLivePill: document.getElementById("storefront-live-pill"),
  storefrontStage: document.getElementById("storefront-stage"),
  dioramaViewport: document.getElementById("diorama-viewport"),
  dioramaImg: document.getElementById("diorama-img"),
  starterBanner: document.getElementById("starter-item-banner"),
  flipButton: document.getElementById("btn-flip-item"),
  flipBtnAmount: document.getElementById("flip-btn-amount"),
  flipItemSprite: document.getElementById("flip-item-sprite"),
  flipItemName: document.getElementById("flip-item-name"),
  flipItemValue: document.getElementById("flip-item-value"),
  bulkButtons: Array.from(document.querySelectorAll(".bulk-mode-btn")),
  generatorsList: document.getElementById("generators-list"),
  upgradesList: document.getElementById("upgrades-list"),
  upgradesEmpty: document.getElementById("upgrades-empty"),
  upgradesCount: document.getElementById("upgrades-count"),
  tickerList: document.getElementById("recent-flips-list"),
  tickerEmpty: document.getElementById("recent-flips-empty"),
  // Prestige & Perks
  prestigePanel: document.getElementById("prestige-panel"),
  prestigeHeldBadge: document.getElementById("prestige-held-badge"),
  prestigeClaimableFE: document.getElementById("prestige-claimable-fe"),
  prestigeProjectedBonus: document.getElementById("prestige-projected-bonus"),
  prestigeUnlockHint: document.getElementById("prestige-unlock-hint"),
  retireBtn: document.getElementById("btn-retire-franchise"),
  perksList: document.getElementById("legacy-perks-list"),
  // Welcome-Back Modal
  welcomeModal: document.getElementById("welcome-back-modal"),
  offlineDuration: document.getElementById("offline-duration"),
  offlineCapLabel: document.getElementById("offline-cap-label"),
  offlineEarned: document.getElementById("offline-earned"),
  closeWelcomeBtn: document.getElementById("btn-close-welcome-back"),
  // Save / Import / Export / Hard Reset Modal
  openSaveModalBtn: document.getElementById("btn-open-save-modal"),
  saveModal: document.getElementById("save-modal"),
  closeSaveModalBtn: document.getElementById("btn-close-save-modal"),
  saveStatusText: document.getElementById("save-status-text"),
  saveNowBtn: document.getElementById("btn-save-now"),
  saveInput: document.getElementById("save-base64-input"),
  exportSaveBtn: document.getElementById("btn-export-save"),
  importSaveBtn: document.getElementById("btn-import-save"),
  saveFeedback: document.getElementById("save-feedback"),
  rebalanceNotice: document.getElementById("rebalance-notice"),
  dismissRebalanceNoticeBtn: document.getElementById("btn-dismiss-rebalance-notice"),
  hardResetStep1Btn: document.getElementById("btn-hard-reset-step1"),
  hardResetConfirmRow: document.getElementById("hard-reset-confirm-row"),
  hardResetConfirmBtn: document.getElementById("btn-hard-reset-confirm"),
  hardResetCancelBtn: document.getElementById("btn-hard-reset-cancel"),
};

let lastTickerTopId = -1;
let lastDioramaStage = -1;
let lastItemSpriteSrc = "";
let hiddenAtMs = null;

/**
 * Compute largest integer scale that fits inside #diorama-viewport without cropping.
 * Uses HTML width/height attributes so zero inline style attributes are emitted.
 */
function updateDioramaScale() {
  const vp = els.dioramaViewport;
  const img = els.dioramaImg;
  if (!vp || !img) return;
  const rect = vp.getBoundingClientRect();
  // Account for 6px padding on each side of #diorama-viewport
  const availW = Math.max(1, rect.width - 12);
  const availH = Math.max(1, rect.height - 12);
  const baseW = ART_ASSETS.dioramaBaseWidth;
  const baseH = ART_ASSETS.dioramaBaseHeight;

  const scale = Math.max(1, Math.floor(Math.min(availW / baseW, availH / baseH)));
  img.width = baseW * scale;
  img.height = baseH * scale;
  img.dataset.scale = String(scale);
}

function persistSave(nowMs = Date.now()) {
  try {
    saveToStorage(window.localStorage, engine, nowMs);
    els.saveStatusText.textContent = `Saved at ${new Date(nowMs).toLocaleTimeString()}`;
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function showWelcomeBackModal(offlineRes) {
  els.offlineDuration.textContent = offlineRes.wasCapped
    ? `${formatDuration(offlineRes.elapsedMs)} (capped)`
    : formatDuration(offlineRes.elapsedMs);
  els.offlineCapLabel.textContent = `${offlineRes.capHours}h`;
  els.offlineEarned.textContent = `+${formatMoney(offlineRes.earned)}`;
  els.welcomeModal.hidden = false;
}

function showSaveFeedback(message, isError = false) {
  els.saveFeedback.textContent = message;
  els.saveFeedback.classList.toggle("is-error", isError);
  els.saveFeedback.hidden = false;
}

function syncBulkModeButtons() {
  for (const b of els.bulkButtons) {
    const active = b.dataset.bulkMode === engine.bulkMode;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-pressed", String(active));
  }
}

function buildGeneratorRows() {
  els.generatorsList.innerHTML = "";
  for (const gen of BALANCE_CONFIG.generators) {
    const iconSrc = ART_ASSETS.generatorIcons[gen.id] || ART_ASSETS.defaultItemSprite;
    const card = document.createElement("article");
    card.className = "generator-card";
    card.id = `gen-card-${gen.id}`;
    card.dataset.genIndex = String(gen.index);
    card.dataset.genId = gen.id;
    card.hidden = true;

    card.innerHTML = `
      <div class="gen-ico">
        <img class="rr-pixel" src="${iconSrc}" width="32" height="32" alt="${gen.name}" />
      </div>
      <div class="gen-info">
        <div class="gen-header-row">
          <h3 class="gen-name">${gen.name}</h3>
          <span class="gen-owned" data-role="owned">0</span>
        </div>
        <div class="gen-stats">
          <span class="gen-unit-rate" data-role="unit-rate"></span>
          <span class="gen-total-rate" data-role="total-rate"></span>
        </div>
      </div>
      <button type="button" class="rr-btn rr-btn-disabled gen-buy-btn" data-role="buy-btn" data-gen-index="${gen.index}">
        <span class="gen-buy-qty" data-role="buy-qty">Buy x1</span>
        <span class="gen-buy-cost" data-role="buy-cost">$0.00</span>
      </button>
    `;

    els.generatorsList.appendChild(card);
  }
}

function buildPerkRows() {
  els.perksList.innerHTML = "";
  for (const perk of engine.getLegacyPerksList()) {
    const iconSrc = ART_ASSETS.perkIcons[perk.key] || ART_ASSETS.defaultItemSprite;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "perk-card";
    btn.id = `perk-${perk.key}`;
    btn.dataset.perkKey = perk.key;
    btn.innerHTML = `
      <span class="upg-ico">
        <img class="rr-pixel" src="${iconSrc}" width="32" height="32" alt="${perk.name}" />
      </span>
      <span class="upg-main">
        <span class="upg-name">${perk.name}</span>
        <span class="upg-desc">${perk.description}</span>
      </span>
      <span class="rr-btn rr-btn-disabled perk-cost" data-role="perk-cost">${perk.costFE} FE</span>
    `;
    els.perksList.appendChild(btn);
  }
}

function renderHUD() {
  els.cashValue.textContent = formatMoney(engine.cash);
  els.ipsValue.textContent = `+${formatRate(engine.getTotalIncomePerSec())}`;
  els.lifetimeValue.textContent = formatMoney(engine.lifetimeCash);
  const clickInc = engine.getClickIncome();
  els.clickPowerValue.textContent = `${formatMoney(clickInc)}/flip`;

  const showFE = engine.heldFE.gt(0) || engine.prestigeCount > 0;
  els.feSep.hidden = !showFE;
  els.feMetric.hidden = !showFE;
  if (showFE) {
    const bonusPct = formatWhole(engine.getFEProfitMultiplier().sub(1).mul(100));
    els.feValue.textContent = `${formatWhole(engine.heldFE)} FE (+${bonusPct}%)`;
  }

  const itemName = engine.getCurrentStarterOrNextItemName();
  els.flipItemName.textContent = itemName;
  els.flipItemValue.textContent = `+${formatMoney(clickInc)}`;
  els.flipBtnAmount.textContent = `+${formatMoney(clickInc)}`;

  const spriteSrc = resolveItemSprite(itemName);
  if (spriteSrc !== lastItemSpriteSrc) {
    lastItemSpriteSrc = spriteSrc;
    els.flipItemSprite.src = spriteSrc;
    els.flipItemSprite.alt = itemName;
  }

  els.starterBanner.hidden = engine.starterItemFlipped;

  // Diorama stage = highest owned generator tier + 1 (0 when none owned)
  const stage = engine.getHighestOwnedTierIndex() + 1;
  els.storefrontStage.dataset.tier = String(stage);
  els.storefrontTier.textContent = `STOREFRONT STAGE ${stage}`;
  els.storefrontLivePill.textContent =
    stage === 0 ? "STARTER SHOP" : `OPEN · ${stage} ${stage === 1 ? "TIER" : "TIERS"}`;

  if (stage !== lastDioramaStage) {
    lastDioramaStage = stage;
    els.dioramaImg.src = ART_ASSETS.dioramaStages[stage] || ART_ASSETS.dioramaStages[0];
    els.dioramaImg.alt = `Isometric thrift storefront stage ${stage}`;
  }
}

function renderGenerators() {
  for (const gen of BALANCE_CONFIG.generators) {
    const card = document.getElementById(`gen-card-${gen.id}`);
    const visible = engine.isGeneratorVisible(gen.index);
    card.hidden = !visible;
    if (!visible) continue;

    const owned = engine.owned[gen.index];
    const quote = engine.getGeneratorPurchaseQuote(gen.index);

    card.querySelector('[data-role="owned"]').textContent = String(owned);
    card.querySelector('[data-role="unit-rate"]').textContent =
      `${formatRate(engine.getGeneratorUnitIncomePerSec(gen.index))}`;
    card.querySelector('[data-role="total-rate"]').textContent =
      owned > 0 ? `· ${formatRate(engine.getGeneratorIncomePerSec(gen.index))} total` : "· 0 owned";

    const btn = card.querySelector('[data-role="buy-btn"]');
    const qtyLabel =
      engine.bulkMode === "max"
        ? quote.count > 0
          ? `Buy x${quote.count}`
          : "Buy x1"
        : `Buy x${quote.count}`;

    card.querySelector('[data-role="buy-qty"]').textContent = qtyLabel;
    card.querySelector('[data-role="buy-cost"]').textContent = formatMoney(quote.cost);

    btn.disabled = !quote.canAfford;
    btn.classList.toggle("rr-btn-buy", quote.canAfford);
    btn.classList.toggle("rr-btn-disabled", !quote.canAfford);
    btn.classList.toggle("is-affordable", quote.canAfford);
    card.classList.toggle("is-unaffordable", !quote.canAfford);
  }
}

function renderUpgrades() {
  const all = engine.getAllUpgrades();
  const boughtCount = all.filter((u) => u.bought).length;
  els.upgradesCount.textContent = `${boughtCount} / ${all.length}`;

  // Keep purchased upgrades listed with OWNED state; show available first, owned below
  const visible = all
    .filter((u) => u.unlocked)
    .sort((a, b) => Number(a.bought) - Number(b.bought));

  els.upgradesEmpty.hidden = visible.length > 0;

  const visibleIds = new Set(visible.map((u) => u.id));
  for (const child of Array.from(els.upgradesList.children)) {
    if (!visibleIds.has(child.dataset.upgradeId)) {
      child.remove();
    }
  }

  for (let i = 0; i < visible.length; i++) {
    const u = visible[i];
    let btn = els.upgradesList.querySelector(`[data-upgrade-id="${u.id}"]`);
    if (!btn) {
      const iconSrc = ART_ASSETS.upgradeIcons[u.id] || ART_ASSETS.defaultItemSprite;
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "upgrade-card";
      btn.id = `upg-${u.id}`;
      btn.dataset.upgradeId = u.id;
      btn.dataset.upgradeKind = u.kind;
      btn.innerHTML = `
        <span class="upg-ico">
          <img class="rr-pixel" src="${iconSrc}" width="32" height="32" alt="${u.name}" />
        </span>
        <span class="upg-main">
          <span class="upg-name">${u.name}</span>
          <span class="upg-desc">${u.description}</span>
        </span>
        <span class="rr-btn upg-cost" data-role="upg-cost"></span>
      `;
    }
    const costEl = btn.querySelector('[data-role="upg-cost"]');
    costEl.textContent = u.bought ? "OWNED" : formatMoney(u.cost);
    costEl.classList.toggle("rr-btn-owned", u.bought);
    costEl.classList.toggle("rr-btn-buy", !u.bought && u.canAfford);
    costEl.classList.toggle("rr-btn-disabled", !u.bought && !u.canAfford);

    btn.disabled = u.bought || !u.canAfford;
    btn.classList.toggle("is-affordable", !u.bought && u.canAfford);
    btn.classList.toggle("is-owned", u.bought);
    btn.dataset.owned = String(u.bought);
    const currentAtIndex = els.upgradesList.children[i];
    if (currentAtIndex !== btn) {
      els.upgradesList.insertBefore(btn, currentAtIndex || null);
    }
  }
}

function renderPrestige() {
  const visible = engine.isPrestigePanelVisible();
  els.prestigePanel.hidden = !visible;
  if (!visible) return;

  const preview = engine.getPrestigePreview();
  const heldText = formatWhole(preview.currentHeldFE);
  const claimText = formatWhole(preview.claimableFE);
  const projBonusText = formatWhole(preview.projectedBonusPct);

  els.prestigeHeldBadge.textContent = `${heldText} FE`;
  els.prestigeClaimableFE.textContent = `+${claimText} FE`;
  els.prestigeProjectedBonus.textContent = `+${projBonusText}% Profit`;

  if (!preview.unlocked) {
    els.prestigeUnlockHint.hidden = false;
    els.prestigeUnlockHint.textContent = `Reach ${formatMoney(BALANCE_CONFIG.prestige.unlockLifetimeCash)} lifetime earnings to unlock Retire & Franchise.`;
  } else if (preview.claimableFE.lte(0)) {
    els.prestigeUnlockHint.hidden = false;
    els.prestigeUnlockHint.textContent = "Earn more lifetime cash to claim additional Franchise Equity.";
  } else {
    els.prestigeUnlockHint.hidden = true;
  }

  els.retireBtn.disabled = !preview.canPrestige;
  els.retireBtn.classList.toggle("rr-btn-prestige", preview.canPrestige);
  els.retireBtn.classList.toggle("rr-btn-disabled", !preview.canPrestige);
  els.retireBtn.textContent = `RETIRE & FRANCHISE (+${claimText} FE)`;

  for (const perk of engine.getLegacyPerksList()) {
    const btn = document.getElementById(`perk-${perk.key}`);
    if (!btn) continue;
    const costEl = btn.querySelector('[data-role="perk-cost"]');
    costEl.textContent = perk.owned ? "OWNED" : `${perk.costFE} FE`;
    costEl.classList.toggle("rr-btn-owned", perk.owned);
    costEl.classList.toggle("rr-btn-buy", !perk.owned && perk.canAfford);
    costEl.classList.toggle("rr-btn-disabled", !perk.owned && !perk.canAfford);

    btn.disabled = perk.owned || !perk.canAfford;
    btn.classList.toggle("is-affordable", !perk.owned && perk.canAfford);
    btn.classList.toggle("is-owned", perk.owned);
    btn.dataset.owned = String(perk.owned);
  }
}

function renderTicker() {
  const flips = engine.recentFlips;
  els.tickerEmpty.hidden = flips.length > 0;
  const topId = flips.length > 0 ? flips[0].id : 0;
  if (topId === lastTickerTopId) return;
  lastTickerTopId = topId;

  els.tickerList.replaceChildren();
  for (const f of flips) {
    const li = document.createElement("li");
    li.className = "ticker-row";
    li.dataset.source = f.source;

    const itemSpan = document.createElement("span");
    itemSpan.className = "ticker-item";
    itemSpan.textContent = f.item;

    const sourceSpan = document.createElement("span");
    sourceSpan.className = "ticker-source";
    sourceSpan.textContent = f.source;

    const amountSpan = document.createElement("span");
    amountSpan.className = "ticker-amount";
    amountSpan.textContent = `+${formatMoney(f.amount)}`;

    li.append(itemSpan, sourceSpan, amountSpan);
    els.tickerList.appendChild(li);
  }
}

function renderAll() {
  renderHUD();
  renderGenerators();
  renderUpgrades();
  renderPrestige();
  renderTicker();
}

// Event listeners
els.flipButton.addEventListener("click", () => {
  engine.flipItem(Date.now());
  renderAll();
});

for (const btn of els.bulkButtons) {
  btn.addEventListener("click", () => {
    engine.setBulkMode(btn.dataset.bulkMode);
    syncBulkModeButtons();
    renderGenerators();
  });
}

els.generatorsList.addEventListener("click", (e) => {
  const btn = e.target.closest(".gen-buy-btn");
  if (!btn || btn.disabled) return;
  const idx = Number(btn.dataset.genIndex);
  const res = engine.buyGenerator(idx);
  if (res.bought > 0) {
    renderAll();
  }
});

els.upgradesList.addEventListener("click", (e) => {
  const btn = e.target.closest(".upgrade-card");
  if (!btn || btn.disabled) return;
  if (engine.buyUpgrade(btn.dataset.upgradeId)) {
    renderAll();
  }
});

els.retireBtn.addEventListener("click", () => {
  const res = engine.retireAndFranchise();
  if (res.ok) {
    lastTickerTopId = -1;
    persistSave(Date.now());
    renderAll();
  }
});

els.perksList.addEventListener("click", (e) => {
  const btn = e.target.closest(".perk-card");
  if (!btn || btn.disabled) return;
  if (engine.buyLegacyPerk(btn.dataset.perkKey)) {
    persistSave(Date.now());
    renderAll();
  }
});

// Welcome-Back Modal
els.closeWelcomeBtn.addEventListener("click", () => {
  els.welcomeModal.hidden = true;
});

// Save / Export / Import / Hard Reset Modal
els.openSaveModalBtn.addEventListener("click", () => {
  els.saveFeedback.hidden = true;
  els.hardResetConfirmRow.hidden = true;
  els.saveModal.hidden = false;
});

els.closeSaveModalBtn.addEventListener("click", () => {
  els.saveModal.hidden = true;
});

els.saveNowBtn.addEventListener("click", () => {
  persistSave(Date.now());
  showSaveFeedback("Game saved to browser storage.");
});

els.exportSaveBtn.addEventListener("click", () => {
  const envelope = createSaveEnvelope(engine, Date.now());
  const encoded = encodeSaveBase64(envelope);
  els.saveInput.value = encoded;
  els.saveInput.select();
  showSaveFeedback("Save exported! Copy the Base64 string above.");
});

els.importSaveBtn.addEventListener("click", () => {
  const res = decodeSaveBase64(els.saveInput.value);
  if (!res.ok) {
    showSaveFeedback(`Import rejected: ${res.error}`, true);
    return;
  }
  engine.hydrateState(res.envelope.state);
  lastTickerTopId = -1;
  syncBulkModeButtons();
  persistSave(Date.now());
  renderAll();
  showSaveFeedback("Save imported and restored successfully.");
});

els.hardResetStep1Btn.addEventListener("click", () => {
  els.hardResetConfirmRow.hidden = false;
});

els.hardResetCancelBtn.addEventListener("click", () => {
  els.hardResetConfirmRow.hidden = true;
});

els.hardResetConfirmBtn.addEventListener("click", () => {
  try {
    window.localStorage.removeItem(SAVE_STORAGE_KEY);
    window.localStorage.removeItem(PREV_V1_SAVE_KEY);
    window.localStorage.removeItem(LEGACY_SAVE_STORAGE_KEY);
  } catch {}
  engine.reset();
  lastTickerTopId = -1;
  syncBulkModeButtons();
  persistSave(Date.now());
  renderAll();
  els.hardResetConfirmRow.hidden = true;
  els.saveInput.value = "";
  showSaveFeedback("Hard reset complete. Fresh shop started.");
});

if (els.dismissRebalanceNoticeBtn) {
  els.dismissRebalanceNoticeBtn.addEventListener("click", () => {
    try {
      dismissRebalanceNotice(window.localStorage);
    } catch {}
    if (els.rebalanceNotice) els.rebalanceNotice.hidden = true;
    updateDioramaScale();
  });
}

function initFromStorage() {
  const loaded = loadFromStorage(window.localStorage);
  if (els.rebalanceNotice) {
    els.rebalanceNotice.hidden = !loaded.showRebalanceNotice;
  }
  if (loaded.status === "ok") {
    engine.hydrateState(loaded.envelope.state);
    syncBulkModeButtons();
    const now = Date.now();
    const offline = engine.applyOfflineProgress(loaded.envelope.savedAt, now);
    if (offline.showModal) {
      showWelcomeBackModal(offline);
    }
    persistSave(now);
  } else if (loaded.status === "reset_v2") {
    engine.reset();
    syncBulkModeButtons();
    persistSave(Date.now());
  }
}

document.addEventListener("visibilitychange", () => {
  const now = Date.now();
  if (document.visibilityState === "hidden") {
    hiddenAtMs = now;
    persistSave(now);
  } else if (document.visibilityState === "visible" && hiddenAtMs !== null) {
    const offline = engine.applyOfflineProgress(hiddenAtMs, now);
    hiddenAtMs = null;
    lastTickMs = now;
    if (offline.showModal) {
      showWelcomeBackModal(offline);
    }
    renderAll();
  }
});

window.addEventListener("pagehide", () => {
  persistSave(Date.now());
});

setInterval(() => {
  persistSave(Date.now());
}, AUTOSAVE_INTERVAL_MS);

// ResizeObserver + window resize fallback for integer diorama scaling
if (typeof ResizeObserver !== "undefined" && els.dioramaViewport) {
  const ro = new ResizeObserver(() => updateDioramaScale());
  ro.observe(els.dioramaViewport);
}
window.addEventListener("resize", updateDioramaScale);

window.__RESALE_RUSH__ = {
  engine,
  BALANCE_CONFIG,
  renderAll,
  persistSave,
  showWelcomeBackModal,
  updateDioramaScale,
};

let lastTickMs = Date.now();
function loop() {
  const now = Date.now();
  const dtSec = Math.max(0, Math.min((now - lastTickMs) / 1000, 10));
  lastTickMs = now;
  engine.tick(dtSec, now);
  renderAll();
  requestAnimationFrame(loop);
}

buildGeneratorRows();
buildPerkRows();
initFromStorage();
renderAll();
updateDioramaScale();
requestAnimationFrame(loop);
