/**
 * Resale Rush — Balance Parameters.
 */
export const BALANCE_CONFIG = {
  starterItem: {
    name: "Dusty Vintage Mug",
    baseClickValue: 1.0,
  },
  generators: [
    { id: "curbside", index: 0, name: "Curbside Finds", baseCost: 15, rate: 1.14, baseIncome: 0.6, visibleAt: 0 },
    { id: "bins", index: 1, name: "Thrift Bins", baseCost: 275, rate: 1.15, baseIncome: 6.0, visibleAt: 100 },
    { id: "garage", index: 2, name: "Garage Sales", baseCost: 5000, rate: 1.16, baseIncome: 55.0, visibleAt: 2000 },
    { id: "estate", index: 3, name: "Estate Sales", baseCost: 100000, rate: 1.17, baseIncome: 550.0, visibleAt: 40000 },
    { id: "auctions", index: 4, name: "Storage Auctions", baseCost: 2500000, rate: 1.17, baseIncome: 7000.0, visibleAt: 1000000 },
    { id: "pallets", index: 5, name: "Liquidation Pallets", baseCost: 60000000, rate: 1.18, baseIncome: 100000.0, visibleAt: 25000000 },
  ],
  clickUpgrades: [
    { id: "click_cloth", name: "Microfiber Cloth", cost: 60, mult: 2, visibleAt: 20 },
    { id: "click_camera", name: "Phone Camera Rig", cost: 1000, mult: 2, visibleAt: 350 },
    { id: "click_lightbox", name: "Photo Lightbox", cost: 15000, mult: 2.5, visibleAt: 5000 },
    { id: "click_printer", name: "Thermal Label Printer", cost: 200000, mult: 3, visibleAt: 75000 },
  ],
  tierUpgrades: [
    { id: "tier_curbside", genIndex: 0, name: "Neighborhood Route", cost: 400, mult: 2, reqOwned: 10 },
    { id: "tier_bins", genIndex: 1, name: "Early-Bird Bin Pass", cost: 7500, mult: 2, reqOwned: 10 },
    { id: "tier_garage", genIndex: 2, name: "Garage Sale Map App", cost: 150000, mult: 2.5, reqOwned: 10 },
    { id: "tier_estate", genIndex: 3, name: "Estate Liquidator Contact", cost: 3500000, mult: 2.5, reqOwned: 10 },
    { id: "tier_auctions", genIndex: 4, name: "Auction Insider", cost: 90000000, mult: 3, reqOwned: 10 },
    { id: "tier_pallets", genIndex: 5, name: "Freight Dock Contract", cost: 1200000000, mult: 3, reqOwned: 10 },
  ],
  prestige: {
    unlockLifetimeCash: 5e6,
    feDivisor: 1e5,
    feExponent: 1 / 3,
    feBonusCoeff: 0.55,
    feBonusPower: 0.60,
  },
  legacyPerks: {
    seedCapital: { id: "seed_capital", name: "Seed Capital", costFE: 2, startingCash: 300 },
    expressListing: { id: "express_listing", name: "Express Listing", costFE: 8, incomeMult: 1.50 },
    warehouseExpansion: { id: "warehouse_expansion", name: "Warehouse Expansion", costFE: 8, offlineCapHours: 16 },
  },
  offline: {
    defaultCapHours: 8,
    expandedCapHours: 16,
    efficiency: 0.25,
    modalMinSec: 60,
  },
};

export const MANUAL_FLIP_ITEMS = [
  "90s Windbreaker",
  "Pyrex Mixing Bowl",
  "Polaroid 600 Camera",
  "Cast Iron Skillet",
  "Vintage Band Tee",
  "Brass Desk Lamp",
  "Vinyl Jazz LP",
  "Retro Game Cartridge",
  "Ceramic Planter",
  "Leather Messenger Bag",
  "First-Ed Paperback",
  "Analog Alarm Clock",
];

export const GENERATOR_FLAVOR = [
  {
    subtitle: "Free-pile treasures from neighborhood curbs",
    items: ["Wooden Bookshelf", "Wicker Basket", "Table Lamp", "Framed Print"],
  },
  {
    subtitle: "Pay-by-the-pound outlet bin digs",
    items: ["Denim Jacket", "Running Sneakers", "Wool Sweater", "Canvas Tote"],
  },
  {
    subtitle: "Saturday morning driveway hauls",
    items: ["Stand Mixer", "Board Game Lot", "Camping Lantern", "Tool Chest"],
  },
  {
    subtitle: "Curated mid-century home liquidations",
    items: ["Teak Sideboard", "Sterling Tea Set", "Film SLR Kit", "Mantel Clock"],
  },
  {
    subtitle: "Blind-bid storage unit cleanouts",
    items: ["Sealed Toy Crate", "Vintage Guitar", "Arcade Cabinet", "Watch Box"],
  },
  {
    subtitle: "Wholesale retail-return freight pallets",
    items: ["Smart Home Pallet", "Espresso Machines", "Power Tool Lot", "Audio Gear Crate"],
  },
];

export const ART_ASSETS = {
  dioramaBaseWidth: 260,
  dioramaBaseHeight: 200,
  dioramaStages: [
    "./assets/diorama/stage-0.png?v=r9",
    "./assets/diorama/stage-1.png?v=r9",
    "./assets/diorama/stage-2.png?v=r9",
    "./assets/diorama/stage-3.png?v=r9",
    "./assets/diorama/stage-4.png?v=r9",
    "./assets/diorama/stage-5.png?v=r9",
    "./assets/diorama/stage-6.png?v=r9",
  ],
  generatorIcons: {
    curbside: "./assets/icons/gen-curbside-finds.png",
    bins: "./assets/icons/gen-thrift-bins.png",
    garage: "./assets/icons/gen-garage-sales.png",
    estate: "./assets/icons/gen-estate-sales.png",
    auctions: "./assets/icons/gen-storage-auctions.png",
    pallets: "./assets/icons/gen-liquidation-pallets.png",
  },
  upgradeIcons: {
    click_cloth: "./assets/icons/upg-microfiber-cloth.png",
    click_camera: "./assets/icons/upg-phone-camera-rig.png",
    click_lightbox: "./assets/icons/upg-photo-lightbox.png",
    click_printer: "./assets/icons/upg-thermal-label-printer.png",
    tier_curbside: "./assets/icons/upg-neighborhood-route.png",
    tier_bins: "./assets/icons/upg-early-bird-bin-pass.png",
    tier_garage: "./assets/icons/upg-garage-sale-map-app.png",
    tier_estate: "./assets/icons/upg-estate-liquidator-contact.png",
    tier_auctions: "./assets/icons/upg-auction-insider.png",
    tier_pallets: "./assets/icons/upg-freight-dock-contract.png",
  },
  perkIcons: {
    seedCapital: "./assets/icons/perk-seed-capital.png",
    expressListing: "./assets/icons/perk-express-listing.png",
    warehouseExpansion: "./assets/icons/perk-warehouse-expansion.png",
  },
  defaultItemSprite: "./assets/items/item-mystery.png",
  itemSprites: {
    "Dusty Vintage Mug": "./assets/items/item-dusty-vintage-mug.png",
    "90s Windbreaker": "./assets/items/item-90s-starter-jacket.png",
    "Pyrex Mixing Bowl": "./assets/items/item-vintage-pyrex-bowl.png",
    "Polaroid 600 Camera": "./assets/items/item-polaroid-sun-600.png",
    "Cast Iron Skillet": "./assets/items/item-cast-iron-skillet.png",
    "Vintage Band Tee": "./assets/items/item-vintage-band-tee.png",
    "Brass Desk Lamp": "./assets/items/item-brass-desk-lamp.png",
    "Vinyl Jazz LP": "./assets/items/item-vinyl-record-crate.png",
    "Retro Game Cartridge": "./assets/items/item-retro-game-cartridge.png",
    "Ceramic Planter": "./assets/items/item-ceramic-planter.png",
    "Leather Messenger Bag": "./assets/items/item-leather-messenger-bag.png",
    "First-Ed Paperback": "./assets/items/item-first-ed-paperback.png",
    "Analog Alarm Clock": "./assets/items/item-analog-alarm-clock.png",
  },
};

export function resolveItemSprite(itemName) {
  if (typeof itemName === "string" && Object.prototype.hasOwnProperty.call(ART_ASSETS.itemSprites, itemName)) {
    return ART_ASSETS.itemSprites[itemName];
  }
  return ART_ASSETS.defaultItemSprite;
}
