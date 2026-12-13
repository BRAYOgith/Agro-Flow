import { NextResponse } from 'next/server';
import { queryAll, execute } from '@/lib/db/index';
import { requireAuth, requireActiveSubscription, sanitizeHeaderValue, AuthError } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { FarmerRecord } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);

    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const search = searchParams.get('search');
    const coop = searchParams.get('coop');

    let sql = 'SELECT * FROM farmers WHERE store_id = ?';
    const params: any[] = [user.storeId];

    if (status && status !== 'All') {
      sql += ' AND status = ?';
      params.push(status);
    }

    if (coop && coop !== 'All') {
      sql += ' AND cooperative = ?';
      params.push(coop);
    }

    if (search && search.trim() !== '') {
      sql += ' AND (name LIKE ? OR phone LIKE ? OR nationalId LIKE ? OR cooperative LIKE ?)';
      const s = `%${search.trim()}%`;
      params.push(s, s, s, s);
    }

    sql += ' ORDER BY name ASC';

    const farmers = queryAll<FarmerRecord>(sql, params);
    return NextResponse.json(farmers);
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
    requireActiveSubscription(user);

    const f: FarmerRecord = await request.json();
    const id = f.id || `FARM-${user.storeId.slice(-4)}-${Math.floor(1000 + Math.random() * 9000)}`;

    const cleanName = sanitizeHeaderValue(f.name);
    const cleanPhone = sanitizeHeaderValue(f.phone);
    const cleanNationalId = sanitizeHeaderValue(f.nationalId || 'PENDING');
    const cleanCooperative = sanitizeHeaderValue(f.cooperative || 'Independent');
    const cleanLocation = sanitizeHeaderValue(f.location || '');

    if (!cleanName || !cleanPhone) {
      return NextResponse.json({ error: 'Farmer name and phone are required.' }, { status: 400 });
    }

    execute(
      `INSERT INTO farmers (
        id, store_id, nationalId, name, phone, location, acreage, crops, cooperative,
        coopMemberNo, verificationStatus, creditLimit, outstandingBalance, dueDate,
        daysOverdue, lastPurchaseDate, status, notes, soilPh, agronomistAdvisor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        user.storeId,
        cleanNationalId,
        cleanName,
        cleanPhone,
        cleanLocation,
        Number(f.acreage || 0),
        f.crops || '',
        cleanCooperative,
        f.coopMemberNo || '',
        f.verificationStatus || 'Verified',
        Number(f.creditLimit || 0),
        Number(f.outstandingBalance || 0),
        f.dueDate || '',
        Number(f.daysOverdue || 0),
        f.lastPurchaseDate || new Date().toISOString().slice(0, 10),
        f.status || 'good',
        f.notes || '',
        f.soilPh ?? null,
        f.agronomistAdvisor || '',
      ]
    );

    logAudit(
      user.storeId,
      user.username,
      'FARMER_RECORD_CREATED',
      `Registered new farmer ${cleanName} (${id}) under cooperative ${cleanCooperative} by ${user.username}.`
    );

    return NextResponse.json({ success: true, id }, { status: 201 });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
