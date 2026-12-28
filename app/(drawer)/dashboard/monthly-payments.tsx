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
  Modal,
  TextInput,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { useColorScheme } from 'nativewind';
import { MONTHLY_EVENTS, emitDonationsUpdated, useAppState } from '../../../src/context/AppStateProvider';
import {
  FEMALE_MONTHLY_FEE_INR,
  PRIMARY_MONTHLY_FEE_INR,
  formatBillingMonthLabel,
  getBillingMonthKey,
  isMonthlyOptedIn,
  parseMonthlyBreakdown,
} from '../../../src/lib/monthlyPaymentUtils';
import {
  createMonthlyPayment,
  getMonthlyPayments,
  MonthlyPaymentRecord,
} from '../../../src/services/monthlyPaymentService';
import { getAccountDetails } from '../../../src/services/adminService';
import { getFemaleFamilyMembers } from '../../../src/services/memberService';
import { getUsers } from '../../../src/services/userService';
import { uploadImageToSupabase } from '../../../src/services/storageService';
import {
  startMobileRazorpayPayment,
  RazorpayCancelledError,
} from '../../../src/services/razorpayService';
import { AccountDetails, Donation, FemaleFamilyMember, Language, User } from '../../../src/types';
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
  Plus,
  X,
  CreditCard,
  QrCode,
  Copy,
  Check,
  Camera,
  Image as ImageIcon,
  Upload,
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
  const [adminStatusFilter, setAdminStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [selectedAdminMonth, setSelectedAdminMonth] = useState(() => getBillingMonthKey());
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [allFemaleMembers, setAllFemaleMembers] = useState<FemaleFamilyMember[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Manual Monthly Payment Modal state
  const [payModalVisible, setPayModalVisible] = useState(false);
  const [accountDetails, setAccountDetails] = useState<AccountDetails | null>(null);
  const [femaleMembers, setFemaleMembers] = useState<FemaleFamilyMember[]>([]);
  const [payMemberType, setPayMemberType] = useState<'primary' | 'secondary'>('primary');
  const [selectedFemaleId, setSelectedFemaleId] = useState('');
  const [payAmount, setPayAmount] = useState(String(PRIMARY_MONTHLY_FEE_INR));
  const [payBillingMonth, setPayBillingMonth] = useState(() => getBillingMonthKey());
  const [payMethod, setPayMethod] = useState<'Razorpay' | 'UPI' | 'Bank Transfer'>('Razorpay');
  const [payUtr, setPayUtr] = useState('');
  const [payScreenshotUri, setPayScreenshotUri] = useState('');
  const [showScreenshotPicker, setShowScreenshotPicker] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [submittingPay, setSubmittingPay] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [data, usersList, femaleList] = await Promise.all([
        getMonthlyPayments(
          isAdminViewer || !activeUser?.id ? undefined : { userId: activeUser.id }
        ),
        isAdminViewer ? getUsers().catch(() => []) : Promise.resolve([]),
        isAdminViewer ? getFemaleFamilyMembers().catch(() => []) : Promise.resolve([]),
      ]);
      setRecords(data || []);
      if (isAdminViewer) {
        setAllUsers(usersList || []);
        setAllFemaleMembers(femaleList || []);
      }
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

  useEffect(() => {
    getAccountDetails()
      .then((list) => {
        if (list && list.length > 0) setAccountDetails(list[0]);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeUser?.id) return;
    getFemaleFamilyMembers(activeUser.id)
      .then((list) => {
        setFemaleMembers(list || []);
        if (list && list.length > 0) {
          setSelectedFemaleId((prev) => prev || list[0].id);
        }
      })
      .catch(() => {});
  }, [activeUser?.id]);

  const openManualPayModal = () => {
    setPayMemberType('primary');
    setPayAmount(String(PRIMARY_MONTHLY_FEE_INR));
    setPayBillingMonth(getBillingMonthKey());
    setPayMethod('Razorpay');
    setPayUtr('');
    setPayScreenshotUri('');
    setPayModalVisible(true);
  };

  const handleCopyDetail = (value: string, key: string) => {
    if (!value) return;
    if (typeof navigator !== 'undefined' && (navigator as any).clipboard) {
      (navigator as any).clipboard.writeText(value);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handlePickScreenshot = async (source: 'camera' | 'gallery') => {
    setShowScreenshotPicker(false);
    try {
      const permission =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (permission.status !== 'granted') {
        Alert.alert(
          tr('अनुमति आवश्यक', 'اجازت درکار ہے', 'Permission Required'),
          source === 'camera'
            ? tr('फोटो लेने के लिए कैमरे की अनुमति आवश्यक है।', 'تصویر لینے کے لیے کیمرے کی اجازت درکار ہے۔', 'Camera permission is required.')
            : tr('स्क्रीनशॉट चुनने के लिए गैलरी अनुमति आवश्यक है।', 'رسید منتخب کرنے کے لیے گیلری کی اجازت درکار ہے۔', 'Gallery permission is required.')
        );
        return;
      }

      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: source === 'gallery',
        quality: 0.8,
      };
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setPayScreenshotUri(result.assets[0].uri);
      }
    } catch (err) {
      console.warn('Screenshot picker error:', err);
    }
  };

  const handleSubmitManualPayment = async () => {
    const numericAmount = Number(payAmount);
    if (!numericAmount || numericAmount <= 0) {
      Alert.alert(
        tr('सूचना', 'نوٹس', 'Notice'),
        tr('कृपया मान्य राशि दर्ज करें।', 'براہ کرم درست رقم درج کریں۔', 'Please enter a valid amount.')
      );
      return;
    }

    if (payMethod !== 'Razorpay') {
      if (!payUtr.trim()) {
        Alert.alert(
          tr('सूचना', 'نوٹس', 'Notice'),
          tr('कृपया UTR / ट्रांजैक्शन नंबर दर्ज करें।', 'براہ کرم UTR / ٹرانزیکشن نمبر درج کریں۔', 'Please enter UTR / Transaction reference number.')
        );
        return;
      }
      if (!payScreenshotUri) {
        Alert.alert(
          tr('सूचना', 'نوٹس', 'Notice'),
          tr('कृपया भुगतान स्क्रीनशॉट अपलोड करें।', 'براہ کرم ادائیگی کا اسکرین شاٹ اپلوڈ کریں۔', 'Please upload payment screenshot.')
        );
        return;
      }
    }

    const selectedFemale =
      payMemberType === 'secondary'
        ? femaleMembers.find((f) => f.id === selectedFemaleId)
        : undefined;

    if (payMemberType === 'secondary' && femaleMembers.length > 0 && !selectedFemale) {
      Alert.alert(
        tr('सूचना', 'نوٹس', 'Notice'),
        tr('कृपया महिला परिवार सदस्य चुनें।', 'براہ کرم خاتون خاندانی رکن منتخب کریں۔', 'Please select a female family member.')
      );
      return;
    }

    setSubmittingPay(true);
    try {
      const donorName = activeUser?.name || 'MFCT Member';
      const billingMonth = payBillingMonth.trim() || getBillingMonthKey();

      if (payMethod === 'Razorpay') {
        const proof = await startMobileRazorpayPayment({
          amountINR: numericAmount,
          purpose: 'donation',
          description: `Monthly Fee (${billingMonth}) - ${
            payMemberType === 'secondary' ? (selectedFemale?.name || 'Female Member') : donorName
          }`.slice(0, 100),
          notes: {
            paymentType: payMemberType === 'secondary' ? 'female_monthly' : 'member_monthly',
            billingMonth,
            donorName,
          },
          prefill: {
            name: donorName,
            contact: activeUser?.phone || '',
            email: activeUser?.email || '',
          },
        });

        await createMonthlyPayment({
          userId: activeUser?.id,
          donorId: activeUser?.id,
          donorName,
          donorRole: activeUser?.role || 'member',
          memberType: payMemberType,
          paymentType: payMemberType === 'secondary' ? 'female_monthly' : 'member_monthly',
          femaleMemberId: selectedFemale?.id,
          femaleMemberName: selectedFemale?.name,
          amountINR: numericAmount,
          billingMonth,
          paymentMethod: 'Razorpay',
          transactionId: proof.paymentId,
          razorpayPaymentId: proof.paymentId,
          communityName: activeUser?.communityName || 'Mohammad Faeem Charitable Trust (MFCT)',
          district: activeUser?.district,
          status: 'verified',
        });

        emitDonationsUpdated();
        setPayModalVisible(false);
        await loadData();

        Alert.alert(
          tr('भुगतान सफल', 'ادائیگی کامیاب', 'Payment Successful'),
          tr(
            'आपका मासिक भुगतान Razorpay के माध्यम से सफलतापूर्वक सत्यापित हो गया है।',
            'آپ کی ماہانہ ادائیگی Razorpay کے ذریعے کامیابی سے تصدیق ہو گئی ہے۔',
            'Your monthly payment has been verified via Razorpay.'
          )
        );
        return;
      }

      let uploadedUrl = payScreenshotUri;
      if (!payScreenshotUri.startsWith('http')) {
        uploadedUrl = await uploadImageToSupabase(payScreenshotUri, 'receipts');
      }

      await createMonthlyPayment({
        userId: activeUser?.id,
        donorId: activeUser?.id,
        donorName,
        donorRole: activeUser?.role || 'member',
        memberType: payMemberType,
        paymentType: payMemberType === 'secondary' ? 'female_monthly' : 'member_monthly',
        femaleMemberId: selectedFemale?.id,
        femaleMemberName: selectedFemale?.name,
        amountINR: numericAmount,
        billingMonth,
        paymentMethod: payMethod,
        utrNumber: payUtr.trim(),
        paymentScreenshotUrl: uploadedUrl,
        communityName: activeUser?.communityName || 'Mohammad Faeem Charitable Trust (MFCT)',
        district: activeUser?.district,
        status: 'pending_verification',
      });

      emitDonationsUpdated();
      setPayModalVisible(false);
      await loadData();

      Alert.alert(
        tr('भुगतान सबमिट हो गया', 'ادائیگی جمع ہو گئی', 'Payment Submitted'),
        tr(
          'आपका मैनुअल मासिक भुगतान सत्यापन के लिए सबमिट कर दिया गया है।',
          'آپ کی ماہانہ ادائیگی تصدیق کے لیے جمع کر دی گئی ہے۔',
          'Your manual monthly payment has been submitted for verification.'
        )
      );
    } catch (err: any) {
      if (err instanceof RazorpayCancelledError) {
        return;
      }
      Alert.alert(
        tr('त्रुटि', 'خرابی', 'Error'),
        err?.message || tr('भुगतान सबमिट करने में समस्या आई।', 'ادائیگی جمع کرنے میں خرابی آئی۔', 'Failed to submit monthly payment.')
      );
    } finally {
      setSubmittingPay(false);
    }
  };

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
    () => records.filter((r) => r.memberType === 'primary').length,
    [records]
  );
  const secondaryCount = useMemo(
    () => records.filter((r) => r.memberType === 'secondary').length,
    [records]
  );

  const monthRecordsAll = useMemo(() => {
    const m = selectedAdminMonth.trim();
    return records.filter((rec) => {
      if (rec.status === 'rejected') return false;
      if (!m) return true;
      const direct = rec.billingMonth || rec.billing_month || '';
      return direct === m;
    });
  }, [records, selectedAdminMonth]);

  const monthPaidRecords = useMemo(() => {
    return monthRecordsAll.filter((rec) => {
      if (memberFilter === 'primary' && rec.memberType === 'secondary') return false;
      if (memberFilter === 'secondary' && rec.memberType === 'primary') return false;
      return true;
    });
  }, [monthRecordsAll, memberFilter]);

  const unpaidMembers = useMemo(() => {
    if (!isAdminViewer) return [];
    const paidPrimaryIds = new Set(
      monthRecordsAll
        .filter((r) => r.memberType !== 'secondary')
        .map((r) => r.userId || r.donorId || '')
        .filter(Boolean)
    );
    const paidFemaleIds = new Set(
      monthRecordsAll
        .filter((r) => r.memberType === 'secondary')
        .map((r) => r.femaleMemberId || r.female_member_id || '')
        .filter(Boolean)
    );

    const list: {
      id: string;
      name: string;
      memberType: 'primary' | 'secondary';
      subtitle: string;
      phone: string;
      amount: number;
    }[] = [];

    if (memberFilter !== 'secondary') {
      for (const u of allUsers) {
        if (u.status === 'rejected' || !isMonthlyOptedIn(u.monthly_payment ?? u.monthlyPayment)) continue;
        if (!paidPrimaryIds.has(u.id)) {
          list.push({
            id: `u_${u.id}`,
            name: u.name || 'Member',
            memberType: 'primary',
            subtitle: u.district || u.city || tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary Member'),
            phone: u.phone || '',
            amount: PRIMARY_MONTHLY_FEE_INR,
          });
        }
      }
    }

    if (memberFilter !== 'primary') {
      for (const f of allFemaleMembers) {
        if (f.status === 'rejected' || !isMonthlyOptedIn(f.monthly_payment)) continue;
        if (!paidFemaleIds.has(f.id)) {
          list.push({
            id: `f_${f.id}`,
            name: f.name || 'Female Member',
            memberType: 'secondary',
            subtitle: f.relation || tr('महिला सदस्य', 'خاتون رکن', 'Female Member'),
            phone: f.phone || '',
            amount: FEMALE_MONTHLY_FEE_INR,
          });
        }
      }
    }

    return list;
  }, [isAdminViewer, monthRecordsAll, memberFilter, allUsers, allFemaleMembers, tr]);

  const activeRecordsSource =
    isAdminViewer && adminStatusFilter === 'paid' ? monthPaidRecords : filteredRecords;
  const activeTotalCount =
    isAdminViewer && adminStatusFilter === 'unpaid'
      ? unpaidMembers.length
      : activeRecordsSource.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalCount / PAGE_SIZE));
  const validPage = Math.min(currentPage, totalPages);
  const startIndex = (validPage - 1) * PAGE_SIZE;
  const paginatedRecords = activeRecordsSource.slice(startIndex, startIndex + PAGE_SIZE);
  const paginatedUnpaid = unpaidMembers.slice(startIndex, startIndex + PAGE_SIZE);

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
            <TouchableOpacity
              onPress={openManualPayModal}
              activeOpacity={0.85}
              className="flex-row items-center gap-1.5 rounded-xl bg-white px-3 py-2 shadow-sm"
            >
              <Plus size={14} color="#047857" />
              <Text className="text-xs font-extrabold text-emerald-800">
                {tr('भुगतान करें', 'ادائیگی کریں', 'Pay Now')}
              </Text>
            </TouchableOpacity>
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

        {/* Admin Paid / Unpaid Filter & Month Selector */}
        {isAdminViewer && (
          <View className="mb-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
            <View className="flex-row items-center justify-between gap-2 mb-2.5">
              <Text className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tr('एडमिन भुगतान स्थिति', 'ایڈمن ادائیگی کی صورتحال', 'Admin Payment Status')}
              </Text>
              <TextInput
                value={selectedAdminMonth}
                onChangeText={(v) => {
                  setSelectedAdminMonth(v);
                  setCurrentPage(1);
                }}
                placeholder="YYYY-MM"
                placeholderTextColor="#94a3b8"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-slate-100 w-24 text-center"
              />
            </View>
            <View className="flex-row gap-2">
              {(
                [
                  { id: 'all', label: tr('सभी रिकॉर्ड', 'تمام ریکارڈ', 'All Records'), count: records.length },
                  { id: 'paid', label: tr('भुगतान किया', 'ادائیگی کی', 'Paid'), count: monthPaidRecords.length },
                  { id: 'unpaid', label: tr('बाकी (Unpaid)', 'باقی (Unpaid)', 'Unpaid'), count: unpaidMembers.length },
                ] as const
              ).map((tab) => {
                const active = adminStatusFilter === tab.id;
                const activeBg =
                  tab.id === 'paid'
                    ? 'bg-emerald-600 border-emerald-600'
                    : tab.id === 'unpaid'
                      ? 'bg-rose-600 border-rose-600'
                      : 'bg-slate-800 border-slate-800 dark:bg-emerald-700 dark:border-emerald-700';
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => {
                      setAdminStatusFilter(tab.id);
                      setCurrentPage(1);
                    }}
                    className={`flex-1 items-center justify-center py-2 px-1.5 rounded-xl border ${
                      active
                        ? activeBg
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <Text className={`text-[11px] font-extrabold ${active ? 'text-white' : 'text-slate-700 dark:text-slate-300'}`} numberOfLines={1}>
                      {tab.label} ({tab.count})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Records / Unpaid List */}
        {isAdminViewer && adminStatusFilter === 'unpaid' ? (
          unpaidMembers.length === 0 ? (
            <View className="bg-white dark:bg-slate-900 rounded-3xl p-8 items-center justify-center border border-slate-200 dark:border-slate-800 my-2">
              <CheckCircle2 color="#10b981" size={44} />
              <Text className="text-slate-700 dark:text-slate-300 font-bold text-sm mt-3">
                {tr('इस माह सभी सदस्यों ने भुगतान कर दिया है!', 'اس ماہ تمام اراکین نے ادائیگی کر دی ہے!', 'All members have paid for this month!')}
              </Text>
            </View>
          ) : (
            <View className="gap-3">
              {paginatedUnpaid.map((m) => (
                <View
                  key={m.id}
                  className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-rose-200 dark:border-rose-900/50 shadow-sm flex-row items-center justify-between gap-3"
                >
                  <View className="flex-1">
                    <View className="flex-row items-center gap-2 mb-1">
                      <View className={`px-2 py-0.5 rounded-md ${m.memberType === 'secondary' ? 'bg-pink-100 dark:bg-pink-950/60' : 'bg-blue-100 dark:bg-blue-950/60'}`}>
                        <Text className={`text-[10px] font-extrabold ${m.memberType === 'secondary' ? 'text-pink-700 dark:text-pink-300' : 'text-blue-700 dark:text-blue-300'}`}>
                          {m.memberType === 'secondary' ? tr('महिला सदस्य', 'خاتون رکن', 'Female') : tr('प्राथमिक', 'پرائمری', 'Primary')}
                        </Text>
                      </View>
                      <View className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60">
                        <Text className="text-[10px] font-extrabold text-rose-700 dark:text-rose-300">
                          {tr('भुगतान बाकी', 'ادائیگی باقی', 'Unpaid')}
                        </Text>
                      </View>
                    </View>
                    <Text className="text-sm font-extrabold text-slate-900 dark:text-white" numberOfLines={1}>
                      {m.name}
                    </Text>
                    <Text className="text-xs text-slate-500 dark:text-slate-400 mt-0.5" numberOfLines={1}>
                      {m.subtitle}{m.phone ? ` • ${m.phone}` : ''}
                    </Text>
                  </View>
                  <Text className="text-base font-black text-rose-600 dark:text-rose-400">
                    ₹{m.amount}
                  </Text>
                </View>
              ))}
            </View>
          )
        ) : activeRecordsSource.length === 0 ? (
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
                              : 'bg-blue-100 dark:bg-blue-950/50'
                          }`}
                        >
                          {isSecondary ? (
                            <Heart size={10} color={isDark ? '#f9a8d4' : '#be185d'} />
                          ) : (
                            <UserIcon size={10} color={isDark ? '#93c5fd' : '#1d4ed8'} />
                          )}
                          <Text
                            className={`text-[10px] font-extrabold ${
                              isSecondary
                                ? 'text-pink-700 dark:text-pink-300'
                                : 'text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            {isSecondary
                              ? tr('द्वितीयक सदस्य', 'سیکنڈری ممبر', 'Secondary')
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

        {activeTotalCount > PAGE_SIZE && (
          <View className="mt-4">
            <PaginationControl
              currentPage={validPage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
              totalItems={activeTotalCount}
              pageSize={PAGE_SIZE}
            />
          </View>
        )}
      </ScrollView>

      {/* Manual Monthly Payment Modal */}
      <Modal
        visible={payModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPayModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="flex-1 justify-end bg-slate-900/65"
        >
          <View className="max-h-[90%] rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
            <View className="flex-row items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <View className="flex-row items-center gap-2.5 flex-1">
                <View className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950 items-center justify-center">
                  <CreditCard size={18} color="#059669" />
                </View>
                <View className="flex-1">
                  <Text className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                    {tr('मैनुअल मासिक भुगतान', 'مینوئل ماہانہ ادائیگی', 'Manual Monthly Payment')}
                  </Text>
                  <Text className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tr('UPI या बैंक ट्रांसफर से शुल्क जमा करें', 'UPI یا بینک ٹرانسفر سے ادائیگی کریں', 'Pay monthly fee via UPI or Bank Transfer')}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setPayModalVisible(false)}
                className="w-8 h-8 rounded-full items-center justify-center bg-slate-100 dark:bg-slate-800"
              >
                <X size={18} color={isDark ? '#94a3b8' : '#475569'} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
              {/* Member Type */}
              <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                {tr('सदस्य प्रकार चुनें', 'ممبر کی قسم منتخب کریں', 'Select Member Type')}
              </Text>
              <View className="flex-row gap-2.5 mb-4">
                <TouchableOpacity
                  onPress={() => {
                    setPayMemberType('primary');
                    setPayAmount(String(PRIMARY_MONTHLY_FEE_INR));
                  }}
                  className={`flex-1 rounded-2xl border p-3 ${
                    payMemberType === 'primary'
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800'
                  }`}
                >
                  <Text className={`text-xs font-extrabold ${payMemberType === 'primary' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>
                    {tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary Member')}
                  </Text>
                  <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ₹{PRIMARY_MONTHLY_FEE_INR} / {tr('माह', 'ماہ', 'mo')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setPayMemberType('secondary');
                    setPayAmount(String(FEMALE_MONTHLY_FEE_INR));
                  }}
                  className={`flex-1 rounded-2xl border p-3 ${
                    payMemberType === 'secondary'
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800'
                  }`}
                >
                  <Text className={`text-xs font-extrabold ${payMemberType === 'secondary' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>
                    {tr('महिला परिवार सदस्य', 'خاتون رکن', 'Female Member')}
                  </Text>
                  <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    ₹{FEMALE_MONTHLY_FEE_INR} / {tr('माह', 'ماہ', 'mo')}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Select Female Member if Secondary */}
              {payMemberType === 'secondary' && (
                <View className="mb-4">
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                    {tr('महिला सदस्य चुनें', 'خاتون رکن منتخب کریں', 'Select Female Member')}
                  </Text>
                  {femaleMembers.length === 0 ? (
                    <Text className="text-xs text-amber-600 dark:text-amber-400">
                      {tr('कोई महिला सदस्य पंजीकृत नहीं है', 'کوئی خاتون رکن رجسٹرڈ نہیں ہے', 'No female family member registered yet')}
                    </Text>
                  ) : (
                    <View className="gap-2">
                      {femaleMembers.map((fm) => {
                        const selected = fm.id === selectedFemaleId;
                        return (
                          <TouchableOpacity
                            key={fm.id}
                            onPress={() => setSelectedFemaleId(fm.id)}
                            className={`flex-row items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                              selected
                                ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800'
                            }`}
                          >
                            <Text className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {fm.name} ({fm.relation})
                            </Text>
                            {selected && <Check size={16} color="#059669" />}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>
              )}

              {/* Amount & Billing Month */}
              <View className="flex-row gap-3 mb-4">
                <View className="flex-1">
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr('राशि (₹) *', 'رقم (₹) *', 'Amount (₹) *')}
                  </Text>
                  <TextInput
                    value={payAmount}
                    onChangeText={(v) => setPayAmount(v.replace(/\D/g, ''))}
                    keyboardType="numeric"
                    placeholder="100"
                    placeholderTextColor="#94a3b8"
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-3 text-sm font-bold text-slate-900 dark:text-slate-50"
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr('माह (YYYY-MM)', 'مہینہ (YYYY-MM)', 'Month (YYYY-MM)')}
                  </Text>
                  <TextInput
                    value={payBillingMonth}
                    onChangeText={setPayBillingMonth}
                    placeholder="2026-12"
                    placeholderTextColor="#94a3b8"
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-3 text-sm font-bold text-slate-900 dark:text-slate-50"
                  />
                </View>
              </View>

              {/* Payment Method */}
              <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                {tr('भुगतान माध्यम', 'ادائیگی کا طریقہ', 'Payment Method')}
              </Text>
              <View className="flex-row gap-2 mb-4">
                {(['Razorpay', 'UPI', 'Bank Transfer'] as const).map((method) => {
                  const active = payMethod === method;
                  return (
                    <TouchableOpacity
                      key={method}
                      onPress={() => setPayMethod(method)}
                      className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border py-3 px-2 ${
                        active
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/50'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800'
                      }`}
                    >
                      {method === 'UPI' ? (
                        <QrCode size={14} color={active ? '#059669' : '#64748b'} />
                      ) : (
                        <CreditCard size={14} color={active ? '#059669' : '#64748b'} />
                      )}
                      <Text className={`text-[11px] font-extrabold ${active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`} numberOfLines={1}>
                        {method}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {payMethod === 'Razorpay' ? (
                <View className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 mb-5">
                  <Text className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                    {tr('तुरंत ऑनलाइन भुगतान (Razorpay)', 'فوری آن لائن ادائیگی (Razorpay)', 'Instant Online Payment (Razorpay)')}
                  </Text>
                  <Text className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-1 leading-4">
                    {tr(
                      'UPI, डेबिट/क्रेडिट कार्ड या नेटबैंकिंग से तुरंत भुगतान करें। भुगतान होते ही रसीद स्वतः सत्यापित हो जाएगी।',
                      'UPI، کارڈ یا نیٹ بینکنگ سے فوری ادائیگی کریں۔ ادائیگی کے فوراً بعد رسید تصدیق ہو جائے گی۔',
                      'Pay securely via UPI, Cards, or NetBanking. Your monthly payment is verified automatically.'
                    )}
                  </Text>
                </View>
              ) : (
                <>
                  {/* NGO Account / UPI Details Box */}
                  {accountDetails && (
                    <View className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 mb-4">
                      {payMethod === 'UPI' ? (
                        <View className="items-center">
                          {accountDetails.qr_code_url ? (
                            <Image
                              source={{ uri: accountDetails.qr_code_url }}
                              style={{ width: 140, height: 140, borderRadius: 12, marginBottom: 10 }}
                              resizeMode="contain"
                            />
                          ) : null}
                          {accountDetails.upi_id ? (
                            <TouchableOpacity
                              onPress={() => handleCopyDetail(accountDetails.upi_id || '', 'upi')}
                              className="flex-row items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2"
                            >
                              <Text className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                UPI: {accountDetails.upi_id}
                              </Text>
                              {copiedKey === 'upi' ? <Check size={14} color="#059669" /> : <Copy size={14} color="#64748b" />}
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ) : (
                        <View className="gap-1.5">
                          {accountDetails.account_holder_name ? (
                            <Text className="text-xs font-bold text-slate-800 dark:text-slate-100">
                              {accountDetails.account_holder_name}
                            </Text>
                          ) : null}
                          {accountDetails.bank_name ? (
                            <Text className="text-xs text-slate-600 dark:text-slate-300">
                              {accountDetails.bank_name} {accountDetails.branch_name ? `(${accountDetails.branch_name})` : ''}
                            </Text>
                          ) : null}
                          {accountDetails.account_number ? (
                            <TouchableOpacity
                              onPress={() => handleCopyDetail(accountDetails.account_number || '', 'acc')}
                              className="flex-row items-center justify-between rounded-lg bg-white dark:bg-slate-900 px-3 py-2 border border-slate-200 dark:border-slate-700 mt-1"
                            >
                              <Text className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                                A/C: {accountDetails.account_number}
                              </Text>
                              {copiedKey === 'acc' ? <Check size={14} color="#059669" /> : <Copy size={14} color="#64748b" />}
                            </TouchableOpacity>
                          ) : null}
                          {accountDetails.ifsc_code ? (
                            <TouchableOpacity
                              onPress={() => handleCopyDetail(accountDetails.ifsc_code || '', 'ifsc')}
                              className="flex-row items-center justify-between rounded-lg bg-white dark:bg-slate-900 px-3 py-2 border border-slate-200 dark:border-slate-700"
                            >
                              <Text className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                                IFSC: {accountDetails.ifsc_code}
                              </Text>
                              {copiedKey === 'ifsc' ? <Check size={14} color="#059669" /> : <Copy size={14} color="#64748b" />}
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      )}
                    </View>
                  )}

                  {/* UTR Number */}
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr('UTR / ट्रांजैक्शन नंबर *', 'UTR / ٹرانزیکشن نمبر *', 'UTR / Transaction Reference *')}
                  </Text>
                  <TextInput
                    value={payUtr}
                    onChangeText={setPayUtr}
                    placeholder={tr('उदा. 412345678901', 'مثال: 412345678901', 'e.g. 412345678901')}
                    placeholderTextColor="#94a3b8"
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-3 text-sm font-medium text-slate-900 dark:text-slate-50 mb-4"
                  />

                  {/* Payment Screenshot (Camera + Gallery) */}
                  <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    {tr('भुगतान स्क्रीनशॉट *', 'ادائیگی کا اسکرین شاٹ *', 'Payment Screenshot *')}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setShowScreenshotPicker(true)}
                    activeOpacity={0.75}
                    className="rounded-2xl border border-dashed border-emerald-500/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 items-center justify-center mb-5"
                  >
                    {payScreenshotUri ? (
                      <View className="items-center">
                        <Image
                          source={{ uri: payScreenshotUri }}
                          style={{ width: 120, height: 120, borderRadius: 12, marginBottom: 8 }}
                          resizeMode="cover"
                        />
                        <Text className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                          {tr('स्क्रीनशॉट बदलें (कैमरा / गैलरी)', 'اسکرین شاٹ تبدیل کریں', 'Change Screenshot (Camera / Gallery)')}
                        </Text>
                      </View>
                    ) : (
                      <View className="items-center">
                        <Upload size={24} color="#059669" />
                        <Text className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-2">
                          {tr('स्क्रीनशॉट अपलोड करें (कैमरा / गैलरी)', 'اسکرین شاٹ اپلوڈ کریں', 'Upload Screenshot (Camera / Gallery)')}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </>
              )}

              {/* Submit Button */}
              <TouchableOpacity
                onPress={handleSubmitManualPayment}
                disabled={submittingPay}
                activeOpacity={0.85}
                className="rounded-2xl bg-emerald-600 py-3.5 items-center justify-center shadow-sm"
              >
                {submittingPay ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text className="text-sm font-extrabold text-white">
                    {payMethod === 'Razorpay'
                      ? tr(`Razorpay से ₹${payAmount || 0} भुगतान करें`, `Razorpay سے ₹${payAmount || 0} ادا کریں`, `Pay ₹${payAmount || 0} with Razorpay`)
                      : tr('मासिक भुगतान सबमिट करें', 'ماہانہ ادائیگی جمع کریں', 'Submit Monthly Payment')}
                  </Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>

          {/* Camera / Gallery Picker Overlay */}
          {showScreenshotPicker && (
            <TouchableOpacity
              activeOpacity={1}
              onPress={() => setShowScreenshotPicker(false)}
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.65)',
                justifyContent: 'flex-end',
              }}
            >
              <View
                onStartShouldSetResponder={() => true}
                className="rounded-t-3xl bg-white dark:bg-slate-900 p-5 border-t border-slate-200 dark:border-slate-800"
              >
                <View className="flex-row items-center justify-between mb-4">
                  <Text className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                    {tr('भुगतान स्क्रीनशॉट अपलोड करें', 'ادائیگی کی رسید اپلوڈ کریں', 'Upload Payment Screenshot')}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setShowScreenshotPicker(false)}
                    className="h-8 w-8 rounded-full items-center justify-center bg-slate-100 dark:bg-slate-800"
                  >
                    <X color="#64748b" size={18} />
                  </TouchableOpacity>
                </View>
                <View className="flex-row gap-3 mb-4">
                  <TouchableOpacity
                    onPress={() => handlePickScreenshot('camera')}
                    activeOpacity={0.7}
                    className="flex-1 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800 p-4"
                  >
                    <View className="mb-2 h-12 w-12 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-950">
                      <Camera color="#059669" size={24} />
                    </View>
                    <Text className="text-[13px] font-bold text-slate-900 dark:text-slate-50">
                      {tr('कैमरा का उपयोग करें', 'کیمرا استعمال کریں', 'Use Camera')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handlePickScreenshot('gallery')}
                    activeOpacity={0.7}
                    className="flex-1 items-center justify-center rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800 p-4"
                  >
                    <View className="mb-2 h-12 w-12 items-center justify-center rounded-full bg-blue-50 dark:bg-blue-950">
                      <ImageIcon color="#2563eb" size={24} />
                    </View>
                    <Text className="text-[13px] font-bold text-slate-900 dark:text-slate-50">
                      {tr('गैलरी से चुनें', 'گیلری سے منتخب کریں', 'Choose from Gallery')}
                    </Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  onPress={() => setShowScreenshotPicker(false)}
                  className="items-center justify-center rounded-[14px] py-3.5 bg-slate-100 dark:bg-slate-800"
                >
                  <Text className="text-sm font-bold text-slate-500 dark:text-slate-400">
                    {tr('रद्द करें', 'منسوخ کریں', 'Cancel')}
                  </Text>
                </TouchableOpacity>
              </View>
            </TouchableOpacity>
          )}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
