import { NextResponse } from 'next/server';
import { requireAuth, AuthError } from '@/lib/auth';
import { queryOne } from '@/lib/db/index';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    const store = queryOne<{ store_name: string }>(
      'SELECT store_name FROM store_subscription WHERE store_id = ?;',
      [user.storeId]
    );

    return NextResponse.json({
      user: {
        id: user.id,
        storeId: user.storeId,
        storeName: store?.store_name || 'AgroFlow Store',
        username: user.username,
        name: user.name,
        role: user.role,
      },
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }
}
