import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  DeviceEventEmitter,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'nativewind';
import { MONTHLY_EVENTS, useAppState } from '../../../src/context/AppStateProvider';
import {
  formatBillingMonthLabel,
  parseMonthlyBreakdown,
} from '../../../src/lib/monthlyPaymentUtils';
import {
  getMonthlyPayments,
  MonthlyPaymentRecord,
} from '../../../src/services/monthlyPaymentService';
import { Donation, Language } from '../../../src/types';
import { MyDonationsListSkeleton } from '../../../src/components/SkeletonLoader';
import {
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Download,
  Heart,
  User as UserIcon,
  Users,
  IndianRupee,
} from 'lucide-react-native';
import { getLanguageCode } from '../../../src/lib/translateEntity';
import { downloadDonationPaymentSlipPdf } from '../../../src/services/receiptPdfService';
import { PaginationControl } from '../../../src/components/PaginationControl';

const PAGE_SIZE = 6;
type MemberFilter = 'all' | 'primary' | 'secondary';

export default function MonthlyPaymentsScreen() {
  const { activeUser, currentRole } = useAppState();
  const { t, i18n } = useTranslation();
  const lang = getLanguageCode(i18n.language) as Language;
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';

  const tr = (hi: string, ur: string, en: string) =>
    lang === 'hi' ? hi : lang === 'ur' ? ur : en;

  const isAdminViewer =
    currentRole === 'super_admin' ||
    currentRole === 'executive_admin' ||
    currentRole === 'district_finance_coord' ||
    activeUser?.role === 'super_admin' ||
    activeUser?.role === 'executive_admin';

  const [records, setRecords] = useState<MonthlyPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [memberFilter, setMemberFilter] = useState<MemberFilter>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const data = await getMonthlyPayments(
        isAdminViewer || !activeUser?.id ? undefined : { userId: activeUser.id }
      );
      setRecords(data || []);
    } catch (err) {
      console.warn('Error loading monthly payments:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeUser?.id, isAdminViewer]);

  useEffect(() => {
    loadData();
    const sub = DeviceEventEmitter.addListener(MONTHLY_EVENTS.DONATIONS_UPDATED, loadData);
    return () => sub.remove();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    setCurrentPage(1);
    loadData();
  };

  const filteredRecords = useMemo(() => {
    return records.filter((rec) => {
      if (memberFilter === 'primary' && rec.memberType === 'secondary') return false;
      if (memberFilter === 'secondary' && rec.memberType === 'primary') return false;
      return true;
    });
  }, [records, memberFilter]);

  const totalAmount = useMemo(
    () => records.reduce((acc, r) => acc + Number(r.amountINR || 0), 0),
    [records]
  );
  const primaryTotal = useMemo(
    () =>
      records
        .filter((r) => r.memberType === 'primary')
        .reduce((acc, r) => acc + Number(r.amountINR || 0), 0),
    [records]
  );
  const secondaryTotal = useMemo(
    () =>
      records
        .filter((r) => r.memberType === 'secondary')
        .reduce((acc, r) => acc + Number(r.amountINR || 0), 0),
    [records]
  );
  const primaryCount = useMemo(
    () => records.filter((r) => r.memberType === 'primary' || r.memberType === 'combined').length,
    [records]
  );
  const secondaryCount = useMemo(
    () => records.filter((r) => r.memberType === 'secondary' || r.memberType === 'combined').length,
    [records]
  );

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const validPage = Math.min(currentPage, totalPages);
  const startIndex = (validPage - 1) * PAGE_SIZE;
  const paginatedRecords = filteredRecords.slice(startIndex, startIndex + PAGE_SIZE);

  const handleDownloadSlip = async (rec: MonthlyPaymentRecord) => {
    if (downloadingId) return;
    try {
      setDownloadingId(rec.id);
      const result = await downloadDonationPaymentSlipPdf(rec as Donation);
      Alert.alert(
        tr('भुगतान पर्ची तैयार है', 'ادائیگی سلپ تیار ہے', 'Payment Slip Ready'),
        `${tr('मासिक भुगतान पर्ची डाउनलोड हो गई है:', 'ماہانہ ادائیگی سلپ ڈاؤن لوڈ ہو گئی ہے:', 'Monthly payment slip downloaded:')}\n${result.filename}`
      );
    } catch (error) {
      Alert.alert(
        tr('डाउनलोड विफल', 'ڈاؤن لوڈ ناکام', 'Download Error'),
        error instanceof Error ? error.message : 'Could not generate payment slip.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return <MyDonationsListSkeleton isDark={isDark} />;
  }

  return (
    <View className="flex-1 bg-slate-50 dark:bg-slate-950">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#10b981']} />
        }
      >
        {/* Header Summary Card */}
        <View className="bg-emerald-700 dark:bg-emerald-900 rounded-3xl p-5 mb-5 border border-emerald-600/50">
          <View className="flex-row items-center justify-between mb-4">
            <View className="flex-row items-center gap-2.5 flex-1">
              <View className="w-10 h-10 rounded-2xl bg-white/20 items-center justify-center">
                <Calendar color="#ffffff" size={20} />
              </View>
              <View className="flex-1">
                <Text className="text-emerald-100 text-[11px] font-bold uppercase tracking-wider">
                  {t('admin.tabMonthlyPayments', tr('मासिक भुगतान', 'ماہانہ ادائیگی', 'Monthly Payment'))}
                </Text>
                <Text className="text-white text-xs opacity-85" numberOfLines={1}>
                  {tr('प्राथमिक एवं द्वितीयक सदस्य रिकॉर्ड', 'پرائمری اور سیکنڈری ممبر ریکارڈ', 'Primary & Secondary Member Records')}
                </Text>
              </View>
            </View>

            {!isAdminViewer && (
              <TouchableOpacity
                onPress={() =>
                  router.push({
                    pathname: '/(stacks)/donation',
                    params: { initialMode: 'monthly_fee', preselectedIds: 'primary' },
                  })
                }
                activeOpacity={0.85}
                className="bg-amber-400 px-3 py-2 rounded-xl flex-row items-center gap-1"
              >
                <IndianRupee color="#064e3b" size={13} />
                <Text className="text-emerald-950 font-extrabold text-xs">
                  {tr('जमा करें', 'ادائیگی', 'Pay')}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <View className="pt-3 border-t border-white/15">
            <Text className="text-emerald-100 text-xs font-medium">
              {tr('कुल मासिक भुगतान', 'کل ماہانہ ادائیگی', 'Total Monthly Payments')}
            </Text>
            <Text className="text-white text-3xl font-black mt-0.5">
              ₹{totalAmount.toLocaleString('en-IN')}
            </Text>
          </View>

          <View className="flex-row gap-2.5 mt-3">
            <View className="flex-1 rounded-2xl bg-white/10 p-3">
              <Text className="text-emerald-100 text-[10px] font-bold uppercase">
                {tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary Member')}
              </Text>
              <Text className="text-white text-base font-extrabold mt-0.5">
                ₹{primaryTotal.toLocaleString('en-IN')}
              </Text>
              <Text className="text-emerald-200/80 text-[10px]">
                {primaryCount} {tr('भुगतान', 'ادائیگیاں', 'paid')}
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white/10 p-3">
              <Text className="text-emerald-100 text-[10px] font-bold uppercase">
                {tr('द्वितीयक सदस्य', 'سیکنڈری ممبر', 'Secondary Member')}
              </Text>
              <Text className="text-white text-base font-extrabold mt-0.5">
                ₹{secondaryTotal.toLocaleString('en-IN')}
              </Text>
              <Text className="text-emerald-200/80 text-[10px]">
                {secondaryCount} {tr('भुगतान', 'ادائیگیاں', 'paid')}
              </Text>
            </View>
          </View>
        </View>

        {/* Filter Chips */}
        <View className="flex-row gap-2 mb-4">
          {(
            [
              { id: 'all', label: tr('सभी', 'تمام', 'All'), count: records.length, icon: Users },
              { id: 'primary', label: tr('प्राथमिक', 'پرائمری', 'Primary'), count: primaryCount, icon: UserIcon },
              { id: 'secondary', label: tr('द्वितीयक', 'سیکنڈری', 'Secondary'), count: secondaryCount, icon: Heart },
            ] as const
          ).map((chip) => {
            const active = memberFilter === chip.id;
            const Icon = chip.icon;
            return (
              <TouchableOpacity
                key={chip.id}
                onPress={() => {
                  setMemberFilter(chip.id);
                  setCurrentPage(1);
                }}
                activeOpacity={0.8}
                className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border ${
                  active
                    ? 'bg-emerald-700 border-emerald-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                }`}
              >
                <Icon color={active ? '#ffffff' : isDark ? '#94a3b8' : '#475569'} size={13} />
                <Text
                  className={`text-xs font-bold ${
                    active ? 'text-white' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {chip.label} ({chip.count})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Records List */}
        {filteredRecords.length === 0 ? (
          <View className="bg-white dark:bg-slate-900 rounded-3xl p-8 items-center justify-center border border-slate-200 dark:border-slate-800 my-2">
            <Calendar color="#94a3b8" size={44} />
            <Text className="text-slate-700 dark:text-slate-300 font-bold text-sm mt-3">
              {tr('कोई मासिक भुगतान नहीं मिला', 'کوئی ماہانہ ادائیگی نہیں ملی', 'No monthly payments yet')}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-xs text-center mt-1">
              {tr(
                'प्राथमिक और द्वितीयक सदस्य के मासिक भुगतान यहाँ अलग से दिखेंगे।',
                'پرائمری اور سیکنڈری ممبر کی ماہانہ ادائیگیاں یہاں الگ دکھائی دیں گی۔',
                'Primary and Secondary member monthly payments will appear here separately.'
              )}
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {paginatedRecords.map((rec) => {
              const isSecondary = rec.memberType === 'secondary';
              const isCombined = rec.memberType === 'combined';
              const breakdown = parseMonthlyBreakdown(rec.monthlyBreakdown ?? rec.monthly_breakdown);
              const monthLabel = rec.billingMonth
                ? formatBillingMonthLabel(rec.billingMonth, lang)
                : '';

              return (
                <View
                  key={rec.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800"
                >
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1">
                      <View className="flex-row flex-wrap items-center gap-1.5 mb-1.5">
                        <View
                          className={`flex-row items-center gap-1 px-2 py-0.5 rounded-full ${
                            isSecondary
                              ? 'bg-pink-100 dark:bg-pink-950/50'
                              : isCombined
                                ? 'bg-purple-100 dark:bg-purple-950/50'
                                : 'bg-blue-100 dark:bg-blue-950/50'
                          }`}
                        >
                          {isSecondary ? (
                            <Heart size={10} color={isDark ? '#f9a8d4' : '#be185d'} />
                          ) : isCombined ? (
                            <Users size={10} color={isDark ? '#d8b4fe' : '#7e22ce'} />
                          ) : (
                            <UserIcon size={10} color={isDark ? '#93c5fd' : '#1d4ed8'} />
                          )}
                          <Text
                            className={`text-[10px] font-extrabold ${
                              isSecondary
                                ? 'text-pink-700 dark:text-pink-300'
                                : isCombined
                                  ? 'text-purple-700 dark:text-purple-300'
                                  : 'text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {isSecondary
                              ? tr('द्वितीयक सदस्य', 'سیکنڈری ممبر', 'Secondary')
                              : isCombined
                                ? tr('दोनों', 'دونوں', 'Combined')
                                : tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary')}
                          </Text>
                        </View>

                        {monthLabel ? (
                          <View className="flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/50">
                            <CalendarCheck2 size={10} color={isDark ? '#6ee7b7' : '#047857'} />
                            <Text className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              {monthLabel}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {isSecondary && rec.femaleMemberName ? rec.femaleMemberName : rec.donorName}
                      </Text>
                      {isSecondary ? (
                        <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {tr('प्राथमिक:', 'پرائمری:', 'Primary:')} {rec.donorName}
                        </Text>
                      ) : null}
                      {breakdown && breakdown.length > 0 ? (
                        <View className="flex-row flex-wrap gap-1 mt-1.5">
                          {breakdown.map((b, idx) => (
                            <Text
                              key={`${b.targetId}-${idx}`}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                            >
                              {b.targetName}: ₹{b.amountINR}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                    </View>

                    <View className="items-end">
                      <Text className="text-base font-black text-emerald-600 dark:text-emerald-400">
                        ₹{Number(rec.amountINR || 0).toLocaleString('en-IN')}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        {rec.status === 'verified' ? (
                          <>
                            <CheckCircle2 size={12} color="#10b981" />
                            <Text className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                              {tr('सत्यापित', 'تصدیق شدہ', 'Verified')}
                            </Text>
                          </>
                        ) : rec.status === 'pending_verification' || (rec.status as string) === 'pending' ? (
                          <>
                            <Clock size={12} color="#f59e0b" />
                            <Text className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                              {tr('लंबित', 'زیر التواء', 'Pending')}
                            </Text>
                          </>
                        ) : (
                          <>
                            <AlertCircle size={12} color="#ef4444" />
                            <Text className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              {tr('अस्वीकृत', 'مسترد', 'Rejected')}
                            </Text>
                          </>
                        )}
                      </View>
                    </View>
                  </View>

                  <View className="flex-row items-center justify-between pt-3 mt-3 border-t border-slate-100 dark:border-slate-800">
                    <View className="flex-1 pr-2">
                      <Text className="text-[10px] text-slate-400 font-medium" numberOfLines={1}>
                        {rec.date || '—'} • {rec.paymentMethod || 'UPI'}
                      </Text>
                      {rec.utrNumber ? (
                        <Text className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5" numberOfLines={1}>
                          UTR: {rec.utrNumber}
                        </Text>
                      ) : null}
                    </View>

                    {rec.status === 'verified' ? (
                      <TouchableOpacity
                        onPress={() => handleDownloadSlip(rec)}
                        disabled={downloadingId === rec.id}
                        className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400"
                      >
                        {downloadingId === rec.id ? (
                          <ActivityIndicator size="small" color="#064e3b" />
                        ) : (
                          <>
                            <Download size={12} color="#064e3b" />
                            <Text className="text-[11px] font-extrabold text-emerald-950">
                              {tr('पर्ची', 'پرچی', 'Slip')}
                            </Text>
                          </>
                        )}
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {filteredRecords.length > PAGE_SIZE && (
          <View className="mt-4">
            <PaginationControl
              currentPage={validPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={filteredRecords.length}
              pageSize={PAGE_SIZE}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}
