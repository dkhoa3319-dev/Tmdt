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
      let emailSent = Boolean(payload.emailSent);
      if (action === 'create_order' && !emailSent && payload.customerEmail && process.env.RESEND_API_KEY) {
        try {
          const items = Array.isArray(payload.items) ? payload.items : [];
          const rowsHtml = items.map((it: any) =>
            `<li><strong>${it.name}</strong> (${it.deviceModel || ''}) × ${it.qty || it.quantity || 1} — ${(Number(it.price || it.unitPrice || 0) * Number(it.qty || it.quantity || 1)).toLocaleString('vi-VN')}đ</li>`
          ).join('');
          const storeName = payload.storeName || 'Cái tiệm lộn xộn';
          const mailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${process.env.RESEND_API_KEY}`
            },
            body: JSON.stringify({
              from: process.env.ORDER_FROM_EMAIL || `${storeName} <onboarding@resend.dev>`,
              to: [String(payload.customerEmail).trim()],
              subject: `Xác nhận đơn hàng ${payload.code} — ${storeName}`,
              html: `<h2>Cảm ơn ${payload.customerName || 'bạn'} đã đặt hàng tại ${storeName}!</h2>
                <p>Mã đơn hàng: <strong>${payload.code}</strong></p>
                <ul>${rowsHtml}</ul>
                <p><strong>Tổng thanh toán:</strong> ${Number(payload.total || 0).toLocaleString('vi-VN')}đ (${payload.paymentMethod || 'COD'})</p>
                <p><strong>Địa chỉ giao hàng:</strong> ${payload.address || ''}</p>`
            })
          });
          if (mailRes.ok) {
            emailSent = true;
            payload.emailSent = true;
          }
        } catch (e) {}
      }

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
      return NextResponse.json({ ok: true, emailSent });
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
