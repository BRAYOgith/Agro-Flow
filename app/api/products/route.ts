import { NextResponse } from 'next/server';
import { queryAll, execute } from '@/lib/db/index';
import { requireAuth, assertRole, requireActiveSubscription, AuthError } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { ProductItem } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);

    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const search = searchParams.get('search');

    let sql = 'SELECT * FROM products WHERE store_id = ?';
    const params: any[] = [user.storeId];

    if (category && category !== 'All') {
      sql += ' AND (category = ? OR categoryType = ?)';
      params.push(category, category);
    }

    if (search && search.trim() !== '') {
      sql += ' AND (name LIKE ? OR actives LIKE ? OR pcpbReg LIKE ? OR batchNo LIKE ?)';
      const s = `%${search.trim()}%`;
      params.push(s, s, s, s);
    }

    sql += ' ORDER BY name ASC';

    const rawRows = queryAll<any>(sql, params);
    const products: ProductItem[] = rawRows.map((r) => ({
      ...r,
      taxExempt: Boolean(r.taxExempt),
      urgent: Boolean(r.urgent),
      kephisTagged: Boolean(r.kephisTagged),
    }));

    return NextResponse.json(products);
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    assertRole(user, ['admin', 'manager']);
    requireActiveSubscription(user);

    const p: ProductItem = await request.json();
    if (!p.name || !p.category) {
      return NextResponse.json({ error: 'Product name and category are required.' }, { status: 400 });
    }

    const id = p.id || `prod-${user.storeId}-${Date.now()}`;

    execute(
      `INSERT INTO products (
        id, store_id, name, category, categoryType, packageSpec, actives, pcpbReg, supplier,
        batchNo, expiryDate, daysToExpiry, stockCount, unit, minStock, costPrice, retailPrice,
        marginPercent, taxExempt, urgent, dosageNote, shelfLocation, kephisTagged
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        user.storeId,
        p.name,
        p.category,
        p.categoryType || p.category,
        p.packageSpec || '',
        p.actives || '',
        p.pcpbReg || '',
        p.supplier || '',
        p.batchNo || '',
        p.expiryDate || '',
        Number(p.daysToExpiry || 365),
        Number(p.stockCount || 0),
        p.unit || 'units',
        Number(p.minStock || 5),
        Number(p.costPrice || 0),
        Number(p.retailPrice || 0),
        Number(p.marginPercent || 0),
        p.taxExempt ? 1 : 0,
        p.urgent ? 1 : 0,
        p.dosageNote || '',
        p.shelfLocation || '',
        p.kephisTagged ? 1 : 0,
      ]
    );

    logAudit(
      user.storeId,
      user.username,
      'PRODUCT_CREATED',
      `Added new SKU ${p.name} (${id}) - Retail KES ${p.retailPrice} by ${user.username}.`
    );

    return NextResponse.json({ success: true, id }, { status: 201 });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
