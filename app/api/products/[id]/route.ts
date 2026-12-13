import { NextResponse } from 'next/server';
import { execute, queryOne } from '@/lib/db/index';
import { requireAuth, assertRole, requireActiveSubscription, AuthError } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(request);
    requireActiveSubscription(user);

    const { id } = await params;
    const body = await request.json();

    const product = queryOne<any>('SELECT * FROM products WHERE id = ? AND store_id = ?;', [id, user.storeId]);
    if (!product) {
      return NextResponse.json({ error: 'Product not found in your store' }, { status: 404 });
    }

    if (body.retailPrice !== undefined) {
      assertRole(user, ['admin', 'manager']);
      const nextPrice = Number(body.retailPrice);
      if (isNaN(nextPrice) || nextPrice < 0) {
        return NextResponse.json({ error: 'Invalid retail price' }, { status: 400 });
      }
      execute('UPDATE products SET retailPrice = ? WHERE id = ? AND store_id = ?;', [nextPrice, id, user.storeId]);
      logAudit(
        user.storeId,
        user.username,
        'PRODUCT_PRICE_CHANGED',
        `Updated retail price of ${product.name} (${id}) from KES ${product.retailPrice} to KES ${nextPrice}.`
      );
    }

    if (body.stockCount !== undefined) {
      const nextStock = Number(body.stockCount);
      if (isNaN(nextStock) || nextStock < 0) {
        return NextResponse.json({ error: 'Invalid stock count' }, { status: 400 });
      }
      if (nextStock > product.stockCount) {
        assertRole(user, ['admin', 'manager']);
      }
      execute('UPDATE products SET stockCount = ? WHERE id = ? AND store_id = ?;', [nextStock, id, user.storeId]);
      logAudit(
        user.storeId,
        user.username,
        'PRODUCT_STOCK_UPDATED',
        `Updated stock of ${product.name} (${id}) from ${product.stockCount} to ${nextStock}.`
      );
    }

    const updated = queryOne('SELECT * FROM products WHERE id = ? AND store_id = ?;', [id, user.storeId]);
    return NextResponse.json(updated);
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
