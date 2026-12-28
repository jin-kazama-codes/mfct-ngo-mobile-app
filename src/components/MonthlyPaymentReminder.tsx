import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, Text, TouchableOpacity, Modal, DeviceEventEmitter } from 'react-native';
import { BellRing, Calendar, CreditCard, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { router, useFocusEffect } from 'expo-router';
import { MONTHLY_EVENTS } from '../context/AppStateProvider';
import { getMonthlyPayments, MonthlyPaymentRecord } from '../services/monthlyPaymentService';
import { getFemaleFamilyMembers } from '../services/memberService';
import {
  FEMALE_MONTHLY_FEE_INR,
  PRIMARY_MONTHLY_FEE_INR,
  formatBillingMonthLabel,
  getBillingMonthKey,
  isMonthlyOptedIn,
} from '../lib/monthlyPaymentUtils';
import { FemaleFamilyMember, Language, User } from '../types';
import { getLanguageCode } from '../lib/translateEntity';

let hasShownDashboardPopup = false;

interface MonthlyPaymentReminderProps {
  user: User | null | undefined;
  showPopupOnMount?: boolean;
  onPayPress?: () => void;
}

export const MonthlyPaymentReminder: React.FC<MonthlyPaymentReminderProps> = ({
  user,
  showPopupOnMount = false,
  onPayPress,
}) => {
  const { i18n } = useTranslation();
  const lang = getLanguageCode(i18n.language) as Language;

  const tr = (hi: string, ur: string, en: string) =>
    lang === 'hi' ? hi : lang === 'ur' ? ur : en;

  const [records, setRecords] = useState<MonthlyPaymentRecord[]>([]);
  const [femaleMembers, setFemaleMembers] = useState<FemaleFamilyMember[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [popupVisible, setPopupVisible] = useState(false);

  const currentMonth = getBillingMonthKey();
  const monthLabel = formatBillingMonthLabel(currentMonth, lang);

  const loadReminderData = useCallback(async () => {
    if (!user?.id) {
      setLoaded(false);
      return;
    }
    try {
      const [payments, females] = await Promise.all([
        getMonthlyPayments({ userId: user.id }).catch(() => []),
        getFemaleFamilyMembers(user.id).catch(() => []),
      ]);
      setRecords(payments || []);
      setFemaleMembers(females || []);
    } finally {
      setLoaded(true);
    }
  }, [user?.id]);

  useEffect(() => {
    loadReminderData();
    const sub1 = DeviceEventEmitter.addListener(MONTHLY_EVENTS.DONATIONS_UPDATED, loadReminderData);
    const sub2 = DeviceEventEmitter.addListener(MONTHLY_EVENTS.FEMALE_MEMBERS_UPDATED, loadReminderData);
    return () => {
      sub1.remove();
      sub2.remove();
    };
  }, [loadReminderData]);

  useFocusEffect(
    useCallback(() => {
      loadReminderData();
    }, [loadReminderData])
  );

  const { totalDue, unpaidLabels } = useMemo(() => {
    if (!user?.id || !loaded) return { totalDue: 0, unpaidLabels: [] as string[] };

    const monthPayments = records.filter((r) => {
      if (r.status === 'rejected') return false;
      const m = r.billingMonth || r.billing_month || '';
      return m === currentMonth;
    });

    const primaryPaid = monthPayments.some((r) => r.memberType !== 'secondary');
    const paidFemaleIds = new Set(
      monthPayments
        .filter((r) => r.memberType === 'secondary')
        .map((r) => r.femaleMemberId || r.female_member_id || '')
        .filter(Boolean)
    );

    let due = 0;
    const labels: string[] = [];

    const primaryOptedIn = isMonthlyOptedIn(user.monthly_payment ?? user.monthlyPayment);
    if (primaryOptedIn && !primaryPaid) {
      due += PRIMARY_MONTHLY_FEE_INR;
      labels.push(`${user.name || tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary Member')} (₹${PRIMARY_MONTHLY_FEE_INR})`);
    }

    for (const fm of femaleMembers) {
      if (fm.status === 'rejected') continue;
      if (isMonthlyOptedIn(fm.monthly_payment) && !paidFemaleIds.has(fm.id)) {
        due += FEMALE_MONTHLY_FEE_INR;
        labels.push(`${fm.name} (₹${FEMALE_MONTHLY_FEE_INR})`);
      }
    }

    return { totalDue: due, unpaidLabels: labels };
  }, [user, loaded, records, femaleMembers, currentMonth, tr]);

  useEffect(() => {
    if (showPopupOnMount && loaded && totalDue > 0 && !hasShownDashboardPopup) {
      hasShownDashboardPopup = true;
      setPopupVisible(true);
    }
  }, [showPopupOnMount, loaded, totalDue]);

  if (!user?.id || !loaded || totalDue <= 0) {
    return null;
  }

  const handlePayNow = () => {
    setPopupVisible(false);
    if (onPayPress) {
      onPayPress();
    } else {
      router.push('/(drawer)/dashboard/monthly-payments');
    }
  };

  return (
    <>
      {/* Reminder Banner Card */}
      <View className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 shadow-sm mb-4">
        <View className="flex-row items-start gap-3">
          <View className="w-10 h-10 rounded-xl bg-amber-500/20 items-center justify-center mt-0.5">
            <BellRing size={20} color="#d97706" />
          </View>
          <View className="flex-1">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-xs font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                {tr('मासिक भुगतान रिमाइंडर', 'ماہانہ ادائیگی یاددہانی', 'Monthly Payment Reminder')}
              </Text>
              <View className="px-2 py-0.5 rounded-full bg-amber-500/20">
                <Text className="text-[10px] font-extrabold text-amber-800 dark:text-amber-300">
                  {monthLabel}
                </Text>
              </View>
            </View>

            <Text className="text-sm font-black text-slate-900 dark:text-white mt-1">
              {tr(
                `आपका ₹${totalDue} मासिक शुल्क बाकी है`,
                `آپ کا ₹${totalDue} ماہانہ فیس باقی ہے`,
                `Your ₹${totalDue} monthly fee is due`
              )}
            </Text>

            <Text className="text-xs text-slate-600 dark:text-slate-300 mt-0.5" numberOfLines={2}>
              {unpaidLabels.join(' • ')}
            </Text>

            <TouchableOpacity
              onPress={handlePayNow}
              activeOpacity={0.85}
              className="mt-3 flex-row items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 px-4 self-start"
            >
              <CreditCard size={14} color="#ffffff" />
              <Text className="text-xs font-extrabold text-white">
                {tr(`अभी भुगतान करें (₹${totalDue})`, `ابھی ادا کریں (₹${totalDue})`, `Pay Now (₹${totalDue})`)}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Auto Popup Modal on Dashboard */}
      {popupVisible && (
        <Modal
          visible={popupVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setPopupVisible(false)}
        >
          <View className="flex-1 items-center justify-center bg-slate-950/70 px-5">
            <View className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/60 p-6 shadow-2xl">
              <View className="flex-row items-center justify-between mb-3">
                <View className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950 items-center justify-center">
                  <BellRing size={24} color="#d97706" />
                </View>
                <TouchableOpacity
                  onPress={() => setPopupVisible(false)}
                  className="w-8 h-8 rounded-full items-center justify-center bg-slate-100 dark:bg-slate-800"
                >
                  <X size={18} color="#64748b" />
                </TouchableOpacity>
              </View>

              <Text className="text-lg font-black text-slate-900 dark:text-white">
                {tr('मासिक सहयोग रिमाइंडर', 'ماہانہ تعاون یاددہانی', 'Monthly Support Reminder')}
              </Text>
              <View className="flex-row items-center gap-1.5 mt-1 mb-3">
                <Calendar size={14} color="#d97706" />
                <Text className="text-xs font-bold text-amber-700 dark:text-amber-400">
                  {monthLabel}
                </Text>
              </View>

              <Text className="text-sm text-slate-600 dark:text-slate-300 leading-5 mb-3">
                {tr(
                  `आपने मासिक भुगतान सक्रिय किया हुआ है, लेकिन ${monthLabel} के लिए ₹${totalDue} का भुगतान अभी बाकी है:`,
                  `آپ نے ماہانہ ادائیگی آن کی ہوئی ہے، لیکن ${monthLabel} کے لیے ₹${totalDue} کی ادائیگی باقی ہے:`,
                  `You have opted into monthly support, and your payment of ₹${totalDue} for ${monthLabel} is pending:`
                )}
              </Text>

              <View className="rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 mb-5 gap-1.5">
                {unpaidLabels.map((lbl, idx) => (
                  <Text key={idx} className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    • {lbl}
                  </Text>
                ))}
              </View>

              <View className="flex-row gap-3">
                <TouchableOpacity
                  onPress={() => setPopupVisible(false)}
                  className="flex-1 rounded-xl py-3 items-center justify-center bg-slate-100 dark:bg-slate-800"
                >
                  <Text className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {tr('बाद में', 'بعد میں', 'Later')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handlePayNow}
                  className="flex-[2] rounded-xl py-3 items-center justify-center bg-emerald-600 flex-row gap-1.5"
                >
                  <CreditCard size={15} color="#ffffff" />
                  <Text className="text-xs font-extrabold text-white">
                    {tr(`₹${totalDue} भुगतान करें`, `₹${totalDue} ادا کریں`, `Pay ₹${totalDue} Now`)}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
};
