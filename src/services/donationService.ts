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
  WakalahInformation,
} from '../types';

export { getDonationTimestamp, sortDonationsByLatest };

function parseWakalahInfo(val: unknown): WakalahInformation[] | undefined {
  if (!val) return undefined;
  if (Array.isArray(val)) return val as WakalahInformation[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed as WakalahInformation[];
      if (parsed && typeof parsed === 'object') return [parsed as WakalahInformation];
    } catch {
      return undefined;
    }
  }
  if (typeof val === 'object') return [val as WakalahInformation];
  return undefined;
}

function extractMissingColumn(error: { message?: string } | null | undefined): string | null {
  const msg = error?.message || '';
  const match =
    msg.match(/Could not find the '([^']+)' column/) ||
    msg.match(/column "([^"]+)" of relation/) ||
    msg.match(/column '([^']+)'/);
  return match ? match[1] : null;
}

function mapRow(row: Record<string, unknown>): Donation {
  const breakdownArray = parseMonthlyBreakdown(
    row.monthlyBreakdown ?? row.monthly_breakdown
  );

  return {
    id: (row.id as string) || `don_${Date.now()}`,
    transactionId: (row.transactionId || row.transaction_id) as string,
    utrNumber: (row.utrNumber || row.utr_number) as string,
    donorName: (row.donorName || row.donor_name) as string,
    donorId: (row.donorId || row.donor_id || 'anonymous') as string,
    donorRole: (row.donorRole || row.donor_role) as UserRole,
    campaignId: (row.campaignId || row.campaign_id || 'general') as string,
    campaignTitle: (row.campaignTitle || row.campaign_title) as string,
    communityName: (row.communityName || row.community_name) as string,
    amountINR: Number(row.amountINR ?? row.amount_inr ?? 0),
    category: (row.category as DonationCategory) || 'General',
    isOutsideCommunity: Boolean(row.isOutsideCommunity ?? row.is_outside_community ?? false),
    paymentMethod: ((row.paymentMethod || row.payment_method) as Donation['paymentMethod']) || 'UPI',
    payment_method: ((row.payment_method || row.paymentMethod) as string) || 'UPI',
    paymentScreenshotUrl: (row.paymentScreenshotUrl || row.payment_screenshot_url) as string | undefined,
    status: ((row.status as Donation['status']) || 'verified'),
    date: (row.date as string) || '',
    created_at: (row.created_at as string) || undefined,
    receiptNumber: (row.receiptNumber || row.receipt_number) as string,
    district: (row.district as string) || undefined,
    wakalahInformation: parseWakalahInfo(row.wakalahInformation ?? row.wakalah_information),
    paymentType: (row.paymentType || row.payment_type) as string | undefined,
    payment_type: (row.payment_type || row.paymentType) as string | undefined,
    femaleMemberId: (row.femaleMemberId || row.female_member_id) as string | undefined,
    female_member_id: (row.female_member_id || row.femaleMemberId) as string | undefined,
    femaleMemberName: (row.femaleMemberName || row.female_member_name) as string | undefined,
    female_member_name: (row.female_member_name || row.femaleMemberName) as string | undefined,
    billingMonth: (row.billingMonth || row.billing_month) as string | undefined,
    billing_month: (row.billing_month || row.billingMonth) as string | undefined,
    monthlyBreakdown: breakdownArray,
    monthly_breakdown: breakdownArray,
  };
}

export async function getDonations(donorId?: string): Promise<Donation[]> {
  try {
    const client = supabaseAdmin || supabase;
    let query = client.from('donations').select('*').order('created_at', { ascending: false });
    if (donorId) query = query.eq('donor_id', donorId);
    const { data, error } = await query;

    let rows: Record<string, unknown>[] = !error && data ? data : [];

    if (error || rows.length === 0) {
      const apiBase = (
        process.env.EXPO_PUBLIC_API_URL || 'https://www.mfcttrust.com'
      ).replace(/\/+$/, '');
      const params = new URLSearchParams();
      if (donorId) params.append('donorId', donorId);
      params.append('limit', '200');
      try {
        const res = await fetch(`${apiBase}/api/donations?${params.toString()}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.data) && json.data.length > 0) {
            rows = json.data;
          }
        }
      } catch {
        // Ignore network fallback failure
      }
      if (error && rows.length === 0) throw error;
    }

    const regularOnly = rows.filter((r: Record<string, unknown>) => {
      const pType = String(r.payment_type || r.paymentType || '').trim();
      if (pType === 'member_monthly' || pType === 'female_monthly') {
        return false;
      }
      const title = String(r.campaign_title || r.campaignTitle || '').toLowerCase();
      if (!pType && title.startsWith('monthly fee')) {
        return false;
      }
      return true;
    });
    return sortDonationsByLatest(regularOnly.map(mapRow));
  } catch (err) {
    console.warn('getDonations warning:', err);
    return [];
  }
}

export async function getRecentDonations(limit = 10): Promise<Donation[]> {
  try {
    const { data, error } = await supabase
      .from('donations')
      .select('*')
      .order('date', { ascending: false })
      .limit(Math.max(limit * 3, 50));
    if (error) throw error;
    const regularOnly = (data ?? []).filter((r: Record<string, unknown>) => {
      const pType = String(r.payment_type || r.paymentType || '').trim();
      if (pType === 'member_monthly' || pType === 'female_monthly') {
        return false;
      }
      const title = String(r.campaign_title || r.campaignTitle || '').toLowerCase();
      if (!pType && title.startsWith('monthly fee')) {
        return false;
      }
      return true;
    });
    return sortDonationsByLatest(regularOnly.map(mapRow)).slice(0, limit);
  } catch (err) {
    console.warn('getRecentDonations warning:', err);
    return [];
  }
}

export interface CreateDonationInput extends Omit<Donation, 'id'> {
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
}

export async function createDonation(donation: CreateDonationInput): Promise<Donation> {
  if (!donation.donorName.trim()) {
    throw new Error('Donor name is required');
  }
  if (!Number.isFinite(donation.amountINR) || donation.amountINR <= 0) {
    throw new Error('Donation amount must be greater than zero');
  }
  const trimmedUtr = donation.utrNumber?.trim() || '';
  const isRazorpayPaymentId = /^pay_[A-Za-z0-9]+$/.test(trimmedUtr) || Boolean(donation.razorpayPaymentId);
  if (trimmedUtr && !isRazorpayPaymentId && !/^\d{12}$/.test(trimmedUtr)) {
    throw new Error('If provided, a valid 12-digit UTR is required');
  }
  if (donation.paymentScreenshotUrl && donation.paymentScreenshotUrl.trim() && !donation.paymentScreenshotUrl.trim().startsWith('http')) {
    throw new Error('Payment screenshot must be a valid URL');
  }

  // Idempotency guard for verified Razorpay retries
  if (isRazorpayPaymentId && trimmedUtr) {
    const { data: existing } = await supabase
      .from('donations')
      .select('*')
      .eq('utr_number', trimmedUtr)
      .limit(1)
      .maybeSingle();
    if (existing) {
      return mapRow(existing);
    }
  }

  const campaignId = (!donation.campaignId || donation.campaignId === 'general') ? null : donation.campaignId;
  const donorId = (!donation.donorId || donation.donorId === 'anonymous') ? null : donation.donorId;
  const breakdown = donation.monthlyBreakdown ?? donation.monthly_breakdown;
  const isVerifiedRazorpay = Boolean(donation.razorpayPaymentId && donation.razorpayOrderId && donation.razorpaySignature);

  const payload: Record<string, any> = {
    id: `don_${Date.now()}`,
    transaction_id: donation.razorpayOrderId || donation.transactionId || `TXN${Math.floor(100000000 + Math.random() * 900000000)}`,
    utr_number: donation.razorpayPaymentId || trimmedUtr || null,
    donor_name: donation.donorName.trim(),
    donor_id: donorId,
    donor_role: donation.donorRole || 'member',
    campaign_id: campaignId,
    campaign_title: donation.campaignTitle || 'General Fund',
    community_name: donation.communityName || 'Mohammad Faeem Charitable Trust (MFCT)',
    amount_inr: Number(donation.amountINR || 0),
    category: donation.category || 'General',
    is_outside_community: Boolean(donation.isOutsideCommunity),
    payment_method: donation.paymentMethod || 'UPI',
    payment_screenshot_url: donation.paymentScreenshotUrl || null,
    status: isVerifiedRazorpay ? 'verified' : (donation.status || 'pending_verification'),
    date: donation.date || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    receipt_number: donation.receiptNumber || `RCP-${Date.now().toString().slice(-6)}`,
    district: donation.district || null,
    wakalahInformation: donation.wakalahInformation
      ? JSON.stringify(donation.wakalahInformation)
      : null,
  };

  const pType = donation.paymentType || donation.payment_type;
  const fId = donation.femaleMemberId || donation.female_member_id;
  const fName = donation.femaleMemberName || donation.female_member_name;
  const bMonth = donation.billingMonth || donation.billing_month;

  // Route monthly fee payments to the dedicated monthly_payments table
  const isMonthlyRecord =
    pType === 'member_monthly' ||
    pType === 'female_monthly';
  if (isMonthlyRecord) {
    const memberType: 'primary' | 'secondary' =
      pType === 'female_monthly' || Boolean(fId)
        ? 'secondary'
        : 'primary';

    const monthlyPayload: Record<string, any> = {
      id: `mp_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`,
      transaction_id: donation.razorpayOrderId || donation.transactionId || `TXN${Math.floor(100000000 + Math.random() * 900000000)}`,
      utr_number: donation.razorpayPaymentId || trimmedUtr || null,
      receipt_number: donation.receiptNumber || `MP-${Date.now().toString().slice(-6)}`,
      user_id: donorId,
      donor_id: donorId,
      donor_name: donation.donorName.trim(),
      donor_role: donation.donorRole || 'member',
      member_type: memberType,
      payment_type: pType,
      female_member_id: fId || null,
      female_member_name: fName || null,
      amount_inr: Number(donation.amountINR || 0),
      billing_month: bMonth || null,
      monthly_breakdown: breakdown && breakdown.length > 0 ? JSON.stringify(breakdown) : null,
      payment_method: donation.paymentMethod || 'UPI',
      payment_screenshot_url: donation.paymentScreenshotUrl || null,
      razorpay_payment_id: donation.razorpayPaymentId || null,
      campaign_title: donation.campaignTitle || 'Monthly Fee',
      community_name: donation.communityName || 'Mohammad Faeem Charitable Trust (MFCT)',
      district: donation.district || null,
      category: donation.category || 'General',
      status: isVerifiedRazorpay ? 'verified' : (donation.status || 'pending_verification'),
      date: donation.date || new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { data: mpData, error: mpError } = await supabase
      .from('monthly_payments')
      .insert(monthlyPayload)
      .select()
      .single();

    if (!mpError && mpData) {
      return mapRow(mpData);
    }
    console.warn('Could not save monthly payment to monthly_payments table, falling back:', mpError?.message);
  }

  if (pType) payload.payment_type = pType;
  if (fId) payload.female_member_id = fId;
  if (fName) payload.female_member_name = fName;
  if (bMonth) payload.billing_month = bMonth;
  if (breakdown && breakdown.length > 0) {
    payload.monthly_breakdown = JSON.stringify(breakdown);
  }

  try {
    const currentPayload = { ...payload };
    let data: any = null;
    let error: any = null;

    for (let attempt = 0; attempt < 8; attempt++) {
      const res = await supabase.from('donations').insert(currentPayload).select().single();
      data = res.data;
      error = res.error;
      if (!error) break;

      console.warn(`Supabase donation insert attempt ${attempt + 1}:`, error.message);

      const missingCol = extractMissingColumn(error);
      if (missingCol && currentPayload[missingCol] !== undefined) {
        delete currentPayload[missingCol];
        continue;
      }

      if (
        currentPayload.campaign_id !== null &&
        (error.message?.includes('donations_campaign_id_fkey') || error.message?.includes('campaign_id'))
      ) {
        currentPayload.campaign_id = null;
        continue;
      }

      if (
        currentPayload.donor_id !== null &&
        (error.message?.includes('donations_donor_id_fkey') || error.message?.includes('donor_id'))
      ) {
        currentPayload.donor_id = null;
        continue;
      }

      if (
        currentPayload.utr_number === null &&
        (error.message?.includes('utr_number') || error.message?.includes('null value in column "utr_number"'))
      ) {
        currentPayload.utr_number = '';
        continue;
      }

      break;
    }

    if (error) {
      // Fallback to backend API (uses supabaseAdmin, bypasses RLS and updates campaign stats)
      const apiBase = (process.env.EXPO_PUBLIC_API_URL || 'https://www.mfcttrust.com').replace(/\/+$/, '');
      try {
        const apiRes = await fetch(`${apiBase}/api/donations`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            ...donation,
            campaignId: donation.campaignId || 'general',
            donorId: donation.donorId || 'anonymous',
            amountINR: Number(donation.amountINR || 0),
          }),
        });
        const apiJson = await apiRes.json().catch(() => null);
        if (apiRes.ok && apiJson?.success && apiJson?.data) {
          return mapRow(apiJson.data);
        }
      } catch {
        // Fall through to throw original error
      }
      console.error('Failed to insert donation after retries:', error);
      throw error;
    }

    if (isVerifiedRazorpay && donation.campaignId && donation.campaignId !== 'general') {
      await updateCampaignRaised(donation.campaignId, Number(donation.amountINR || 0));
    }

    return mapRow(data);
  } catch (err) {
    console.warn('createDonation error:', err);
    throw err;
  }
}

export async function updateCampaignRaised(campaignId: string, addedAmount: number): Promise<void> {
  try {
    if (campaignId.startsWith('emergency_')) {
      const cleanId = campaignId.replace('emergency_', '');
      const { data } = await supabase.from('emergency_aid_requests').select('raised_inr').eq('id', cleanId).single();
      if (data) {
        await supabase.from('emergency_aid_requests').update({
          raised_inr: (data.raised_inr || 0) + addedAmount,
        }).eq('id', cleanId);
      }
      return;
    }

    const { data: camp } = await supabase.from('campaigns').select('raised_inr, donors_count').eq('id', campaignId).single();
    if (camp) {
      await supabase.from('campaigns').update({
        raised_inr: (camp.raised_inr || 0) + addedAmount,
        donors_count: (camp.donors_count || 0) + 1,
      }).eq('id', campaignId);
    }
  } catch (err) {
    console.warn('Error updating campaign raised amount:', err);
  }
}

async function syncMonthlyFeeSnapshot(row: Record<string, unknown>): Promise<void> {
  try {
    const client = supabaseAdmin || supabase;
    const pType = ((row.payment_type || row.paymentType || '') as string).trim();
    const breakdown: MonthlyPaymentBreakdownItem[] | undefined = parseMonthlyBreakdown(
      row.monthly_breakdown ?? row.monthlyBreakdown
    );
    const title = ((row.campaign_title || row.campaignTitle || '') as string).toLowerCase();

    const isMonthly =
      pType === 'member_monthly' ||
      pType === 'female_monthly' ||
      Boolean(breakdown) ||
      title.startsWith('monthly fee');

    if (!isMonthly) return;

    const rawDate = (row.date as string) || '';
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const paymentIsoDate =
      parsedDate && !isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : new Date().toISOString();
    const utr = ((row.utr_number || row.utrNumber || '') as string).trim();
    const donorId = ((row.donor_id || row.donorId || '') as string).trim();
    const totalAmount = Number(row.amount_inr ?? row.amountINR ?? 0);

    const includesPrimary = breakdown
      ? breakdown.some((b) => b.targetType === 'primary')
      : pType === 'member_monthly' ||
        (!pType && (title.includes('primary') || title.includes('self')));

    if (includesPrimary && donorId && donorId !== 'anonymous') {
      const primaryItem = breakdown?.find((b) => b.targetType === 'primary');
      const primaryAmt = primaryItem ? Number(primaryItem.amountINR || 100) : totalAmount || 100;
      const userUpdate: Record<string, unknown> = {
        monthly_payment: 'yes',
        monthly_payment_date: paymentIsoDate,
        monthly_payment_amount: primaryAmt,
      };
      for (let i = 0; i < 4; i++) {
        const { error: uErr } = await client.from('users').update(userUpdate).eq('id', donorId);
        if (!uErr) break;
        const missing = extractMissingColumn(uErr);
        if (missing && userUpdate[missing] !== undefined) {
          delete userUpdate[missing];
          continue;
        }
        break;
      }
    }

    const femaleTargets: Array<{ id: string; amount: number }> = [];
    if (breakdown) {
      for (const b of breakdown) {
        if (b.targetType === 'female' && b.targetId) {
          femaleTargets.push({ id: b.targetId, amount: Number(b.amountINR || 50) });
        }
      }
    } else {
      const rawFemaleIds = ((row.female_member_id || row.femaleMemberId || '') as string)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const splitAmt =
        rawFemaleIds.length > 0 && totalAmount > 0 ? Math.round(totalAmount / rawFemaleIds.length) : 50;
      for (const fid of rawFemaleIds) {
        femaleTargets.push({ id: fid, amount: splitAmt });
      }
    }

    for (const target of femaleTargets) {
      const femalePayload: Record<string, unknown> = {
        monthly_payment: 'yes',
        monthly_payment_date: paymentIsoDate,
        monthly_payment_amount: target.amount,
        last_monthly_utr: utr || null,
      };

      const tryUpdateFemale = async (dbClient: any) => {
        const p = { ...femalePayload };
        for (let i = 0; i < 4; i++) {
          const { error: fErr } = await dbClient
            .from('member_female_family')
            .update(p)
            .eq('id', target.id);
          if (!fErr) return true;
          const missing = extractMissingColumn(fErr);
          if (missing && p[missing] !== undefined) {
            delete p[missing];
            continue;
          }
          return false;
        }
        return false;
      };

      const ok = await tryUpdateFemale(client);
      if (!ok && typeof (client as any).schema === 'function') {
        try {
          await tryUpdateFemale((client as any).schema('public'));
        } catch {}
      }
    }
  } catch (err) {
    console.warn('syncMonthlyFeeSnapshot warning:', err);
  }
}

export async function updateDonationStatus(
  id: string,
  status: Donation['status']
): Promise<void> {
  try {
    const client = supabaseAdmin || supabase;
    const { data, error } = await client
      .from('donations')
      .update({ status })
      .eq('id', id)
      .select();

    if (!error && data && data.length > 0) {
      if (status === 'verified') {
        const row = data[0];
        const campId = (row.campaign_id || row.campaignId) as string | undefined;
        const amount = Number(row.amount_inr ?? row.amountINR ?? 0);
        if (campId && amount > 0) {
          await updateCampaignRaised(campId, amount);
        }
        await syncMonthlyFeeSnapshot(row);
      }
      return;
    }

    // Fallback to web API (uses supabaseAdmin on server, bypasses RLS if mobile lacks admin key)
    const apiBase = (
      process.env.EXPO_PUBLIC_API_URL || 'https://www.mfcttrust.com'
    ).replace(/\/+$/, '');
    const res = await fetch(`${apiBase}/api/donations`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      throw new Error(json?.error || error?.message || `HTTP error ${res.status}`);
    }
  } catch (err) {
    console.warn('updateDonationStatus exception:', err);
    throw err;
  }
}
