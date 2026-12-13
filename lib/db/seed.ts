import { queryOne, execute } from './index';
import { runMigrations } from './migrations';
import bcrypt from 'bcryptjs';

export const DEFAULT_DENOMINATIONS = [
  { denomination: 'KES 1,000 Note', unitValue: 1000 },
  { denomination: 'KES 500 Note', unitValue: 500 },
  { denomination: 'KES 200 Note', unitValue: 200 },
  { denomination: 'KES 100 Note', unitValue: 100 },
  { denomination: 'KES 50 Note / Coin', unitValue: 50 },
];

export const KENYA_AGROVET_STARTER_CATALOG = [
  {
    name: 'Ridomil Gold MZ 68WG (500g)',
    category: 'Crop Protection',
    categoryType: 'Fungicides',
    packageSpec: '500g Foil Sachet',
    actives: 'Metalaxyl-M 40g/kg + Mancozeb 640g/kg',
    pcpbReg: 'PCPB(CR)0412',
    supplier: 'Syngenta East Africa',
    batchNo: 'SYN-RG-2026A',
    expiryDate: '2027-08-30',
    daysToExpiry: 260,
    stockCount: 24,
    unit: 'packs',
    minStock: 6,
    costPrice: 1280,
    retailPrice: 1550,
    marginPercent: 17.4,
    taxExempt: true,
    urgent: false,
    dosageNote: '50g per 20L knapsack. PHI: 7 days on tomatoes & potatoes.',
    shelfLocation: 'Aisle 1 - Shelf B',
    kephisTagged: false,
  },
  {
    name: 'Duduthrin 1.75EC (500ml)',
    category: 'Crop Protection',
    categoryType: 'Insecticides',
    packageSpec: '500ml Bottle',
    actives: 'Lambda-cyhalothrin 17.5g/L',
    pcpbReg: 'PCPB(CR)0885',
    supplier: 'Twiga Chemical Industries',
    batchNo: 'TWI-DT-2604',
    expiryDate: '2027-04-15',
    daysToExpiry: 122,
    stockCount: 18,
    unit: 'bottles',
    minStock: 5,
    costPrice: 680,
    retailPrice: 850,
    marginPercent: 20.0,
    taxExempt: true,
    urgent: false,
    dosageNote: '30–40ml per 20L water for fall armyworm & aphids. PHI: 7 days.',
    shelfLocation: 'Aisle 1 - Shelf C',
    kephisTagged: false,
  },
  {
    name: 'DAP 18:46:0 Planting Fertilizer (50kg)',
    category: 'Fertilizers & Soil',
    categoryType: 'Fertilizers',
    packageSpec: '50kg Woven Bag (Fractional kg supported)',
    actives: 'Nitrogen 18% + Phosphorus 46%',
    pcpbReg: 'KEBS-FERT-1846',
    supplier: 'MEA Fertilizers Ltd',
    batchNo: 'MEA-DAP-2611',
    expiryDate: '2028-11-30',
    daysToExpiry: 716,
    stockCount: 45,
    unit: 'bags',
    minStock: 10,
    costPrice: 3150,
    retailPrice: 3600,
    marginPercent: 12.5,
    taxExempt: true,
    urgent: false,
    dosageNote: 'Apply 1–2 bags per acre at planting. Keep away from direct seed contact.',
    shelfLocation: 'Store Bay 1',
    kephisTagged: false,
  },
  {
    name: 'CAN 26% N Top-Dressing Fertilizer (50kg)',
    category: 'Fertilizers & Soil',
    categoryType: 'Fertilizers',
    packageSpec: '50kg Bag',
    actives: 'Calcium Ammonium Nitrate 26% N',
    pcpbReg: 'KEBS-FERT-2600',
    supplier: 'Yara East Africa',
    batchNo: 'YAR-CAN-2609',
    expiryDate: '2028-09-30',
    daysToExpiry: 655,
    stockCount: 38,
    unit: 'bags',
    minStock: 8,
    costPrice: 2850,
    retailPrice: 3250,
    marginPercent: 12.3,
    taxExempt: true,
    urgent: false,
    dosageNote: 'Top-dress maize at knee height (4–6 weeks). 1 bag/acre.',
    shelfLocation: 'Store Bay 1',
    kephisTagged: false,
  },
  {
    name: 'H614D Hybrid Maize Seed (2kg)',
    category: 'Certified Seeds',
    categoryType: 'Hybrid Seeds',
    packageSpec: '2kg KEPHIS Sealed Pack',
    actives: 'Highland Hybrid Maize (160–180 days)',
    pcpbReg: 'KEPHIS-KSC-H614D',
    supplier: 'Kenya Seed Company',
    batchNo: 'KSC-26-4410',
    expiryDate: '2027-02-28',
    daysToExpiry: 76,
    stockCount: 60,
    unit: 'packs',
    minStock: 15,
    costPrice: 540,
    retailPrice: 650,
    marginPercent: 16.9,
    taxExempt: true,
    urgent: false,
    dosageNote: '10kg/acre (5 packs). Verify KEPHIS scratch tag via SMS 1393.',
    shelfLocation: 'Seed Rack A',
    kephisTagged: true,
  },
  {
    name: 'Wuxal Macromix Foliar Feed (1L)',
    category: 'Foliar Nutrition',
    categoryType: 'Foliar',
    packageSpec: '1 Litre Bottle',
    actives: 'NPK 24-24-18 + Chelated Trace Elements',
    pcpbReg: 'KEBS-FOL-2424',
    supplier: 'Osho Chemical Industries',
    batchNo: 'OSH-WX-2607',
    expiryDate: '2027-07-31',
    daysToExpiry: 229,
    stockCount: 16,
    unit: 'litres',
    minStock: 4,
    costPrice: 920,
    retailPrice: 1150,
    marginPercent: 20.0,
    taxExempt: true,
    urgent: false,
    dosageNote: '40ml per 20L water every 14 days during vegetative growth.',
    shelfLocation: 'Aisle 2 - Shelf A',
    kephisTagged: false,
  },
  {
    name: 'Milking Salve Antiseptic (500g)',
    category: 'Veterinary & Dairy',
    categoryType: 'Veterinary',
    packageSpec: '500g Jar',
    actives: 'Cetrimide 0.5% w/w + Lanolin Base',
    pcpbReg: 'VMD-KE-1102',
    supplier: 'Cooper K-Brands',
    batchNo: 'CKB-MS-2602',
    expiryDate: '2027-01-10',
    daysToExpiry: 27,
    stockCount: 14,
    unit: 'jars',
    minStock: 5,
    costPrice: 310,
    retailPrice: 420,
    marginPercent: 26.2,
    taxExempt: false,
    urgent: true,
    dosageNote: 'Apply to teats before & after milking to prevent mastitis.',
    shelfLocation: 'Vet Counter B',
    kephisTagged: false,
  },
  {
    name: 'Albendazole 10% Oral Drench (1L)',
    category: 'Veterinary & Dairy',
    categoryType: 'Veterinary',
    packageSpec: '1 Litre Suspension',
    actives: 'Albendazole 100mg/ml',
    pcpbReg: 'VMD-KE-3044',
    supplier: 'Ultravetis East Africa',
    batchNo: 'ULT-AB-2605',
    expiryDate: '2027-05-20',
    daysToExpiry: 157,
    stockCount: 12,
    unit: 'bottles',
    minStock: 4,
    costPrice: 1100,
    retailPrice: 1400,
    marginPercent: 21.4,
    taxExempt: true,
    urgent: false,
    dosageNote: 'Cattle: 7.5ml/100kg BW. Milk withdrawal: 72 hours. Meat: 14 days.',
    shelfLocation: 'Vet Counter A',
    kephisTagged: false,
  },
];

export function seedStoreDenominations(storeId: string): void {
  for (const d of DEFAULT_DENOMINATIONS) {
    execute(
      `INSERT OR IGNORE INTO store_denominations (store_id, denomination, unitValue, count, subtotal)
       VALUES (?, ?, ?, 0, 0);`,
      [storeId, d.denomination, d.unitValue]
    );
  }
}

export function seedStarterCatalogForStore(storeId: string): number {
  const existing = queryOne<{ count: number }>(
    'SELECT COUNT(*) as count FROM products WHERE store_id = ?;',
    [storeId]
  )?.count || 0;

  if (existing > 0) return 0;

  let inserted = 0;
  for (let i = 0; i < KENYA_AGROVET_STARTER_CATALOG.length; i++) {
    const p = KENYA_AGROVET_STARTER_CATALOG[i];
    const id = `prod-${storeId}-${i + 1}`;
    execute(
      `INSERT INTO products (
        id, store_id, name, category, categoryType, packageSpec, actives, pcpbReg,
        supplier, batchNo, expiryDate, daysToExpiry, stockCount, unit, minStock,
        costPrice, retailPrice, marginPercent, taxExempt, urgent, dosageNote, shelfLocation, kephisTagged
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        storeId,
        p.name,
        p.category,
        p.categoryType,
        p.packageSpec,
        p.actives,
        p.pcpbReg,
        p.supplier,
        p.batchNo,
        p.expiryDate,
        p.daysToExpiry,
        p.stockCount,
        p.unit,
        p.minStock,
        p.costPrice,
        p.retailPrice,
        p.marginPercent,
        p.taxExempt ? 1 : 0,
        p.urgent ? 1 : 0,
        p.dosageNote,
        p.shelfLocation,
        p.kephisTagged ? 1 : 0,
      ]
    );
    inserted++;
  }
  return inserted;
}

let seededOnce = false;

export async function seedInitialData(): Promise<void> {
  runMigrations();
  if (seededOnce) return;

  // 1. Ensure default store_subscription exists
  const storeCount = queryOne<{ count: number }>('SELECT COUNT(*) as count FROM store_subscription;')?.count || 0;
  if (storeCount === 0) {
    const configuredRate = Number(process.env.SAAS_DAILY_RATE) || 100;
    const fourteenDaysAhead = new Date(Date.now() + 14 * 86400000).toISOString();
    execute(
      `INSERT INTO store_subscription (
        store_id, store_name, owner_phone, county, plan_tier, daily_rate, wallet_balance, licensed_until, subscription_status, daraja_type, daraja_shortcode, daraja_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        'store-01',
        'Kerugoya Central Hub',
        '+254712345678',
        'Kirinyaga',
        'starter',
        configuredRate,
        0,
        fourteenDaysAhead,
        'active',
        'BuyGoods',
        '',
        0,
      ]
    );
  }

  // 2. Ensure default store denominations exist
  seedStoreDenominations('store-01');

  // 3. Ensure Platform Owner (super_admin) exists so the owner can manage all tenants & pricing
  const superAdmin = queryOne<{ id: string }>(
    `SELECT id FROM users WHERE role = 'super_admin' LIMIT 1;`
  );
  if (!superAdmin) {
    const ownerPassword = process.env.SUPER_ADMIN_PASSWORD || 'AgroFlowOwner#2026';
    const ownerPin = process.env.SUPER_ADMIN_PIN || '8842';
    const ownerPassHash = bcrypt.hashSync(ownerPassword, 10);
    const ownerPinHash = bcrypt.hashSync(ownerPin, 10);

    execute(
      `INSERT OR IGNORE INTO users (id, store_id, username, name, role, password_hash, pin, pin_hash, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        'usr-owner-01',
        'store-01',
        'platform.owner',
        'Platform Owner',
        'super_admin',
        ownerPassHash,
        '****',
        ownerPinHash,
        'owner@agroflow.co.ke',
      ]
    );
  }

  // 4. Ensure initial store users exist on fresh setup
  const storeUsersCount = queryOne<{ count: number }>(
    `SELECT COUNT(*) as count FROM users WHERE store_id = 'store-01' AND role != 'super_admin';`
  )?.count || 0;

  if (storeUsersCount === 0) {
    const passwordHash = bcrypt.hashSync('admin123', 10);
    const pinHash4920 = bcrypt.hashSync('4920', 10);
    const pinHash1234 = bcrypt.hashSync('1234', 10);
    const pinHash0000 = bcrypt.hashSync('0000', 10);

    execute(
      `INSERT OR IGNORE INTO users (id, store_id, username, name, role, password_hash, pin, pin_hash, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      ['usr-01', 'store-01', 'john.mwangi', 'John Mwangi', 'manager', passwordHash, '****', pinHash4920, 'john.mwangi@agroflow.co.ke']
    );
    execute(
      `INSERT OR IGNORE INTO users (id, store_id, username, name, role, password_hash, pin, pin_hash, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      ['usr-02', 'store-01', 'faith.wanjiru', 'Faith Wanjiru', 'cashier', passwordHash, '****', pinHash1234, 'faith.wanjiru@agroflow.co.ke']
    );
    execute(
      `INSERT OR IGNORE INTO users (id, store_id, username, name, role, password_hash, pin, pin_hash, email)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      ['usr-03', 'store-01', 'agronomy.team', 'Field Agronomist', 'agronomist', passwordHash, '****', pinHash0000, 'agronomy@agroflow.co.ke']
    );
  }

  // 5. Scrub legacy plaintext PINs where pin_hash already exists
  try {
    execute(`UPDATE users SET pin = '****' WHERE pin_hash IS NOT NULL AND pin != '****';`);
  } catch {}

  // 6. Seed starter Kenyan agrovet catalog on default store if empty
  seedStarterCatalogForStore('store-01');

  seededOnce = true;
}
