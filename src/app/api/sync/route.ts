// src/app/api/sync/route.ts — Multi-device Supabase Sync API (Orders, Live Admin Chats, Store Config)
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

function getSupabaseAdmin() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (
    !url ||
    !key ||
    !url.startsWith('https://') ||
    url.includes('your-') ||
    url.includes('example.supabase.co') ||
    key.includes('your-') ||
    key.includes('placeholder')
  ) {
    return null;
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET() {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ configured: false });
  }
  try {
    const [storeRes, ordersRes, chatsRes] = await Promise.all([
      supabase.from('sync_store_state').select('data, updated_at').eq('id', 'main').maybeSingle(),
      supabase.from('sync_orders').select('payload, created_at').order('created_at', { ascending: false }).limit(200),
      supabase.from('sync_admin_chats').select('*').order('last_updated', { ascending: false }).limit(200)
    ]);

    if (storeRes.error || ordersRes.error || chatsRes.error) {
      return NextResponse.json({
        configured: true,
        error: storeRes.error?.message || ordersRes.error?.message || chatsRes.error?.message || 'Chưa tạo bảng đồng bộ trên Supabase'
      }, { status: 200 });
    }

    const orders = (ordersRes.data || []).map((r: any) => r.payload).filter(Boolean);
    const adminChats = (chatsRes.data || []).map((r: any) => ({
      id: r.id,
      customerName: r.customer_name || 'Khách truy cập',
      unreadByAdmin: Number(r.unread_by_admin || 0),
      unreadByCustomer: Number(r.unread_by_customer || 0),
      lastUpdated: Number(r.last_updated || 0),
      messages: Array.isArray(r.messages) ? r.messages : []
    }));

    return NextResponse.json({
      configured: true,
      storeState: storeRes.data?.data || null,
      orders,
      adminChats
    });
  } catch (err: any) {
    return NextResponse.json({ configured: true, error: err?.message || 'Lỗi đồng bộ Supabase' }, { status: 200 });
  }
}

export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ configured: false });
  }
  try {
    const body = await req.json();
    const { action, payload } = body || {};

    if (action === 'save_store' && payload) {
      const { error } = await supabase.from('sync_store_state').upsert({
        id: 'main',
        data: payload,
        updated_at: new Date().toISOString()
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if ((action === 'create_order' || action === 'update_order') && payload && payload.id) {
      const { error } = await supabase.from('sync_orders').upsert({
        id: String(payload.id),
        order_code: String(payload.code || payload.id),
        customer_name: String(payload.customerName || ''),
        customer_phone: String(payload.customerPhone || ''),
        status: String(payload.status || 'Chờ xác nhận'),
        total: Number(payload.total || 0),
        payload,
        updated_at: new Date().toISOString()
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    if (action === 'upsert_chat' && payload && payload.id) {
      const { error } = await supabase.from('sync_admin_chats').upsert({
        id: String(payload.id),
        customer_name: String(payload.customerName || 'Khách truy cập'),
        unread_by_admin: Number(payload.unreadByAdmin || 0),
        unread_by_customer: Number(payload.unreadByCustomer || 0),
        messages: Array.isArray(payload.messages) ? payload.messages : [],
        last_updated: Number(payload.lastUpdated || Date.now()),
        updated_at: new Date().toISOString()
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: 'Action không hợp lệ' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || 'Lỗi ghi dữ liệu đồng bộ' }, { status: 500 });
  }
}
