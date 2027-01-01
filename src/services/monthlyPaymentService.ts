import { supabase, supabaseAdmin } from '../lib/supabase';
import {
  getDonationTimestamp,
  parseMonthlyBreakdown,
  sortDonationsByLatest,
} from '../lib/monthlyPaymentUtils';
import {
  Donation,
  DonationCategory,
  MonthlyPaymentBreakdownItem,
  UserRole,
} from '../types';

export interface MonthlyPaymentRecord extends Donation {
  userId?: string;
  user_id?: string;
  donorAvatar?: string;
  donor_avatar?: string;
  memberType?: 'primary' | 'secondary';
  member_type?: 'primary' | 'secondary';
  razorpaySubscriptionId?: string;
  razorpay_subscription_id?: string;
  razorpayPaymentId?: string;
  razorpay_payment_id?: string;
  rejection_reason?: string;
  updated_at?: string;
}

function extractMissingColumn(error: { message?: string } | null | undefined): string | null {
  const msg = error?.message || '';
  const match =
    msg.match(/Could not find the '([^']+)' column/) ||
    msg.match(/column "([^"]+)" of relation/) ||
    msg.match(/column '([^']+)'/);
  return match ? match[1] : null;
}

export function mapMonthlyPaymentRow(row: Record<string, unknown>): MonthlyPaymentRecord {
  const breakdownArray = parseMonthlyBreakdown(
    row.monthlyBreakdown ?? row.monthly_breakdown
  );
  const rawPaymentType = ((row.paymentType || row.payment_type || 'member_monthly') as string).trim();
  const rawFemaleId = (row.femaleMemberId || row.female_member_id) as string | undefined;
  const rawMemberType = ((row.memberType || row.member_type || '') as string).trim();
  const memberType: 'primary' | 'secondary' =
    rawMemberType === 'secondary' || rawMemberType === 'primary'
      ? rawMemberType
      : rawPaymentType === 'female_monthly' || Boolean(rawFemaleId)
        ? 'secondary'
        : 'primary';

  const resolvedUserId = (row.userId || row.user_id || row.donorId || row.donor_id || 'anonymous') as string;

  return {
    id: (row.id as string) || `mp_${Date.now()}`,
    transactionId: (row.transactionId || row.transaction_id) as string,
    utrNumber: (row.utrNumber || row.utr_number) as string,
    donorName: (row.donorName || row.donor_name || 'MFCT Member') as string,
    donorId: resolvedUserId,
    userId: resolvedUserId,
    user_id: resolvedUserId,
    donorRole: (row.donorRole || row.donor_role || 'member') as UserRole,
    donorAvatar: (row.donor_avatar || row.donorAvatar) as string | undefined,
    campaignId: 'general',
    campaignTitle:
      (row.campaignTitle ||
        row.campaign_title ||
        (memberType === 'secondary' ? 'Monthly Fee - Secondary Member' : 'Monthly Fee - Primary Member')) as string,
    communityName: (row.communityName || row.community_name || 'Mohammad Faeem Charitable Trust (MFCT)') as string,
    amountINR: Number(row.amountINR ?? row.amount_inr ?? 0),
    category: (row.category as DonationCategory) || undefined,
    isOutsideCommunity: false,
    paymentMethod: ((row.paymentMethod || row.payment_method) as Donation['paymentMethod']) || 'UPI',
    payment_method: ((row.payment_method || row.paymentMethod) as string) || 'UPI',
    paymentScreenshotUrl: (row.paymentScreenshotUrl || row.payment_screenshot_url) as string | undefined,
    status: ((row.status as Donation['status']) || 'verified'),
    rejection_reason: (row.rejection_reason || row.rejectionReason) as string | undefined,
    date: (row.date || row.created_at || '') as string,
    created_at: (row.created_at as string) || undefined,
    updated_at: (row.updated_at as string) || undefined,
    receiptNumber: (row.receiptNumber || row.receipt_number) as string,
    district: (row.district as string) || undefined,
    memberType,
    member_type: memberType,
    paymentType: rawPaymentType,
    payment_type: rawPaymentType,
    femaleMemberId: rawFemaleId,
    female_member_id: rawFemaleId,
    femaleMemberName: (row.femaleMemberName || row.female_member_name) as string | undefined,
    female_member_name: (row.female_member_name || row.femaleMemberName) as string | undefined,
    billingMonth: (row.billingMonth || row.billing_month) as string | undefined,
    billing_month: (row.billing_month || row.billingMonth) as string | undefined,
    monthlyBreakdown: breakdownArray,
    monthly_breakdown: breakdownArray,
    razorpaySubscriptionId: (row.razorpaySubscriptionId || row.razorpay_subscription_id) as string | undefined,
    razorpay_subscription_id: (row.razorpay_subscription_id || row.razorpaySubscriptionId) as string | undefined,
    razorpayPaymentId: (row.razorpayPaymentId || row.razorpay_payment_id) as string | undefined,
    razorpay_payment_id: (row.razorpay_payment_id || row.razorpayPaymentId) as string | undefined,
  };
}

export async function getMonthlyPayments(options?: {
  userId?: string;
  memberType?: 'primary' | 'secondary';
}): Promise<MonthlyPaymentRecord[]> {
  try {
    const client = supabaseAdmin || supabase;
    let query = client
      .from('monthly_payments')
      .select('*')
      .order('created_at', { ascending: false });

    if (options?.userId) {
      query = query.or(`user_id.eq.${options.userId},donor_id.eq.${options.userId}`);
    }
    if (options?.memberType) {
      query = query.eq('member_type', options.memberType);
    }

    const { data, error } = await query;
    if (!error && data && data.length > 0) {
      return sortDonationsByLatest(data.map(mapMonthlyPaymentRow)) as MonthlyPaymentRecord[];
    }

    // Fallback to web API (uses supabaseAdmin on server, bypasses RLS if mobile lacks admin key)
    const apiBase = (
      process.env.EXPO_PUBLIC_API_URL || 'https://www.mfcttrust.com'
    ).replace(/\/+$/, '');
    const params = new URLSearchParams();
    if (options?.userId) params.append('userId', options.userId);
    if (options?.memberType) params.append('memberType', options.memberType);
    params.append('limit', '300');

    try {
      const res = await fetch(`${apiBase}/api/monthly-payments?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.data) && json.data.length > 0) {
          return sortDonationsByLatest(json.data.map(mapMonthlyPaymentRow)) as MonthlyPaymentRecord[];
        }
      }
    } catch {
      // Ignore network fallback failure
    }

    if (error) {
      if (error.message?.includes('does not exist') || error.message?.includes('schema cache')) {
        return [];
      }
      throw error;
    }

    return sortDonationsByLatest((data ?? []).map(mapMonthlyPaymentRow)) as MonthlyPaymentRecord[];
  } catch (err) {
    console.warn('getMonthlyPayments warning:', err);
    return [];
  }
}

export async function createMonthlyPayment(
  input: Partial<MonthlyPaymentRecord> & {
    amountINR: number;
    donorName: string;
    memberType?: 'primary' | 'secondary';
  }
): Promise<MonthlyPaymentRecord> {
  const userId =
    !input.userId && (!input.donorId || input.donorId === 'anonymous')
      ? null
      : input.userId || input.donorId || null;
  const fId = input.femaleMemberId || input.female_member_id || null;
  const fName = input.femaleMemberName || input.female_member_name || null;

  const pType =
    input.paymentType ||
    input.payment_type ||
    (fId ? 'female_monthly' : 'member_monthly');

  const memberType: 'primary' | 'secondary' =
    input.memberType ||
    input.member_type ||
    (pType === 'female_monthly' || Boolean(fId) ? 'secondary' : 'primary');

  const now = new Date();
  const nowIso = now.toISOString();
  const breakdown: MonthlyPaymentBreakdownItem[] | undefined =
    input.monthlyBreakdown ?? input.monthly_breakdown;

  const payload: Record<string, any> = {
    id: input.id || `mp_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
    transaction_id: input.transactionId || `TXN${Math.floor(100000000 + Math.random() * 900000000)}`,
    utr_number: input.utrNumber?.trim() || null,
    receipt_number: input.receiptNumber || `MP-${Date.now().toString().slice(-6)}`,
    user_id: userId,
    donor_id: userId,
    donor_name: input.donorName.trim(),
    donor_role: input.donorRole || 'member',
    donor_avatar: input.donorAvatar || (input as any).donor_avatar || null,
    member_type: memberType,
    payment_type: pType,
    female_member_id: fId,
    female_member_name: fName,
    amount_inr: Number(input.amountINR || 0),
    billing_month: input.billingMonth || input.billing_month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
    monthly_breakdown: breakdown && breakdown.length > 0 ? JSON.stringify(breakdown) : null,
    payment_method: input.paymentMethod || 'UPI',
    payment_screenshot_url: input.paymentScreenshotUrl || null,
    razorpay_subscription_id: input.razorpaySubscriptionId || input.razorpay_subscription_id || null,
    razorpay_payment_id: input.razorpayPaymentId || input.razorpay_payment_id || null,
    campaign_title:
      input.campaignTitle ||
      (memberType === 'secondary'
        ? `Monthly Fee - ${fName || 'Secondary Member'}`
        : `Monthly Fee - Primary (${input.donorName.trim()})`),
    community_name: input.communityName || 'Mohammad Faeem Charitable Trust (MFCT)',
    district: input.district || null,
    status: input.status || 'pending_verification',
    date: input.date || now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    created_at: nowIso,
    updated_at: nowIso,
  };

  // Idempotency guard by UTR / Razorpay paymentId
  if (payload.utr_number) {
    const { data: existing } = await supabase
      .from('monthly_payments')
      .select('*')
      .eq('utr_number', payload.utr_number)
      .limit(1)
      .maybeSingle();
    if (existing) {
      return mapMonthlyPaymentRow(existing);
    }
  }
  if (payload.razorpay_payment_id) {
    const { data: existingRzp } = await supabase
      .from('monthly_payments')
      .select('*')
      .eq('razorpay_payment_id', payload.razorpay_payment_id)
      .limit(1)
      .maybeSingle();
    if (existingRzp) {
      return mapMonthlyPaymentRow(existingRzp);
    }
  }

  const currentPayload = { ...payload };
  let data: any = null;
  let error: any = null;

  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await supabase.from('monthly_payments').insert(currentPayload).select().single();
    data = res.data;
    error = res.error;
    if (!error) break;
    const missingCol = extractMissingColumn(error);
    if (missingCol && currentPayload[missingCol] !== undefined) {
      delete currentPayload[missingCol];
      continue;
    }
    break;
  }

  if (error) {
    // Fallback to backend API (uses supabaseAdmin, bypasses RLS if client insert was blocked)
    const apiBase = (process.env.EXPO_PUBLIC_API_URL || 'https://www.mfcttrust.com').replace(/\/+$/, '');
    try {
      const apiRes = await fetch(`${apiBase}/api/monthly-payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...payload,
          amountINR: payload.amount_inr,
          donorName: payload.donor_name,
          donorAvatar: payload.donor_avatar,
          memberType: payload.member_type,
          paymentType: payload.payment_type,
          billingMonth: payload.billing_month,
          paymentMethod: payload.payment_method,
          razorpayPaymentId: payload.razorpay_payment_id,
          utrNumber: payload.utr_number,
        }),
      });
      const apiJson = await apiRes.json().catch(() => null);
      if (apiRes.ok && apiJson?.success && apiJson?.data) {
        return mapMonthlyPaymentRow(apiJson.data);
      }
    } catch {
      // Fall through to throw original error
    }
    throw error;
  }

  return mapMonthlyPaymentRow(data);
}

export async function updateMonthlyPaymentStatus(
  id: string,
  status: Donation['status'],
  rejectionReason?: string
): Promise<void> {
  const apiBase = (
    process.env.EXPO_PUBLIC_API_URL || 'https://www.mfcttrust.com'
  ).replace(/\/+$/, '');

  try {
    const res = await fetch(`${apiBase}/api/monthly-payments`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        status,
        rejectionReason: rejectionReason ?? null,
        rejection_reason: rejectionReason ?? null,
      }),
    });
    if (res.ok) {
      return;
    }
  } catch {
    // Fallback to direct Supabase update if API is unreachable
  }

  const client = supabaseAdmin || supabase;
  const patch: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (rejectionReason !== undefined) {
    patch.rejection_reason = rejectionReason || null;
  }

  const { error } = await client
    .from('monthly_payments')
    .update(patch)
    .eq('id', id);

  if (error) throw error;
}

export { getDonationTimestamp };
