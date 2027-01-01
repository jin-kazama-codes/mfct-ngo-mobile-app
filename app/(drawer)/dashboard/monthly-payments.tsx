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
  getDonationBillingMonth,
  isMonthlyOptedIn,
  parseMonthlyBreakdown,
} from '../../../src/lib/monthlyPaymentUtils';
import {
  createMonthlyPayment,
  getMonthlyPayments,
  MonthlyPaymentRecord,
  updateMonthlyPaymentStatus,
} from '../../../src/services/monthlyPaymentService';
import { getAccountDetails } from '../../../src/services/adminService';
import { getFemaleFamilyMembers, getMemberBankDetails, getMemberNominees } from '../../../src/services/memberService';
import { getUsers } from '../../../src/services/userService';
import { uploadImageToSupabase } from '../../../src/services/storageService';
import {
  startMobileRazorpayPayment,
  RazorpayCancelledError,
} from '../../../src/services/razorpayService';
import { AccountDetails, Donation, FemaleFamilyMember, Language, MemberBankDetails, MemberNominee, User } from '../../../src/types';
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
  Eye,
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  IndianRupee,
  ChevronLeft,
  ChevronRight,
  XCircle,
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
  const [adminStatusFilter, setAdminStatusFilter] = useState<'all' | 'paid' | 'pending' | 'unpaid'>('all');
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

  // Admin View Details Modal state
  interface MemberDetailsTarget {
    memberType: 'primary' | 'secondary';
    userId?: string;
    femaleMemberId?: string;
    fallbackName: string;
    user?: User | null;
    femaleMember?: FemaleFamilyMember | null;
    primaryUser?: User | null;
  }
  const [detailsTarget, setDetailsTarget] = useState<MemberDetailsTarget | null>(null);
  const [detailsExtraRecords, setDetailsExtraRecords] = useState<MonthlyPaymentRecord[]>([]);
  const [detailsNominees, setDetailsNominees] = useState<MemberNominee[]>([]);
  const [detailsBankAccounts, setDetailsBankAccounts] = useState<MemberBankDetails[]>([]);
  const [loadingDetailsRecords, setLoadingDetailsRecords] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [monthPickerTarget, setMonthPickerTarget] = useState<'admin' | 'pay' | null>(null);
  const [pickerYear, setPickerYear] = useState<number>(() => new Date().getFullYear());
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<MonthlyPaymentRecord | null>(null);
  const [rejectTarget, setRejectTarget] = useState<MonthlyPaymentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const openMonthPicker = (target: 'admin' | 'pay') => {
    const currentVal = target === 'admin' ? selectedAdminMonth : payBillingMonth;
    const yr = parseInt((currentVal || '').split('-')[0], 10);
    setPickerYear(Number.isFinite(yr) && yr > 2000 ? yr : new Date().getFullYear());
    setMonthPickerTarget(target);
  };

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
            memberType: payMemberType,
            billingMonth,
            donorName,
            userId: activeUser?.id || '',
            donorRole: activeUser?.role || 'member',
            femaleMemberId: selectedFemale?.id || '',
            femaleMemberName: selectedFemale?.name || '',
            communityName: activeUser?.communityName || 'Mohammad Faeem Charitable Trust (MFCT)',
            district: activeUser?.district || '',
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
          donorAvatar: payMemberType === 'secondary' ? (selectedFemale?.photo_url || activeUser?.avatar) : activeUser?.avatar,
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
        donorAvatar: payMemberType === 'secondary' ? (selectedFemale?.photo_url || activeUser?.avatar) : activeUser?.avatar,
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

  const adminBaseRecords = useMemo(() => {
    if (!isAdminViewer) return records;
    const m = selectedAdminMonth.trim();
    if (!m) return records;
    return records.filter((rec) => getDonationBillingMonth(rec as Donation) === m);
  }, [isAdminViewer, records, selectedAdminMonth]);

  const totalAmount = useMemo(
    () => adminBaseRecords.reduce((acc, r) => acc + Number(r.amountINR || 0), 0),
    [adminBaseRecords]
  );
  const primaryTotal = useMemo(
    () =>
      adminBaseRecords
        .filter((r) => r.memberType === 'primary')
        .reduce((acc, r) => acc + Number(r.amountINR || 0), 0),
    [adminBaseRecords]
  );
  const secondaryTotal = useMemo(
    () =>
      adminBaseRecords
        .filter((r) => r.memberType === 'secondary')
        .reduce((acc, r) => acc + Number(r.amountINR || 0), 0),
    [adminBaseRecords]
  );
  const primaryCount = useMemo(
    () => adminBaseRecords.filter((r) => r.memberType === 'primary').length,
    [adminBaseRecords]
  );
  const secondaryCount = useMemo(
    () => adminBaseRecords.filter((r) => r.memberType === 'secondary').length,
    [adminBaseRecords]
  );

  const adminFilteredRecords = useMemo(() => {
    if (!isAdminViewer) return filteredRecords;
    return adminBaseRecords.filter((rec) => {
      if (memberFilter === 'primary' && rec.memberType === 'secondary') return false;
      if (memberFilter === 'secondary' && rec.memberType === 'primary') return false;
      return true;
    });
  }, [isAdminViewer, filteredRecords, adminBaseRecords, memberFilter]);

  const monthRecordsAll = useMemo(() => {
    const m = selectedAdminMonth.trim();
    return records.filter((rec) => {
      if (rec.status === 'rejected') return false;
      if (!m) return true;
      return getDonationBillingMonth(rec as Donation) === m;
    });
  }, [records, selectedAdminMonth]);

  const monthVerifiedRecordsAll = useMemo(
    () => monthRecordsAll.filter((rec) => rec.status === 'verified'),
    [monthRecordsAll]
  );

  const monthPaidRecords = useMemo(() => {
    return adminFilteredRecords.filter((rec) => rec.status === 'verified');
  }, [adminFilteredRecords]);

  const allUnpaidMembers = useMemo(() => {
    if (!isAdminViewer) return [];
    const paidPrimaryIds = new Set<string>();
    const paidFemaleIds = new Set<string>();

    for (const r of monthRecordsAll) {
      const breakdown = parseMonthlyBreakdown(r.monthlyBreakdown ?? r.monthly_breakdown);
      if (breakdown && breakdown.length > 0) {
        for (const b of breakdown) {
          if (b.targetType === 'primary' && (r.userId || r.donorId)) {
            paidPrimaryIds.add(r.userId || r.donorId || '');
          } else if (b.targetType === 'female' && b.targetId) {
            paidFemaleIds.add(b.targetId);
          }
        }
        continue;
      }
      if (r.memberType === 'secondary') {
        const fIds = (r.femaleMemberId || r.female_member_id || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        for (const fid of fIds) paidFemaleIds.add(fid);
      } else {
        const uid = r.userId || r.donorId || '';
        if (uid) paidPrimaryIds.add(uid);
      }
    }

    const list: {
      id: string;
      rawId: string;
      primaryUserId?: string;
      name: string;
      memberType: 'primary' | 'secondary';
      subtitle: string;
      phone: string;
      amount: number;
    }[] = [];

    for (const u of allUsers) {
      if (u.status === 'rejected' || !isMonthlyOptedIn(u.monthly_payment ?? u.monthlyPayment)) continue;
      if (!paidPrimaryIds.has(u.id)) {
        list.push({
          id: `u_${u.id}`,
          rawId: u.id,
          name: u.name || 'Member',
          memberType: 'primary',
          subtitle: u.district || u.city || tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary Member'),
          phone: u.phone || '',
          amount: PRIMARY_MONTHLY_FEE_INR,
        });
      }
    }

    for (const f of allFemaleMembers) {
      if (f.status === 'rejected' || !isMonthlyOptedIn(f.monthly_payment)) continue;
      if (!paidFemaleIds.has(f.id)) {
        list.push({
          id: `f_${f.id}`,
          rawId: f.id,
          primaryUserId: f.user_id,
          name: f.name || 'Female Member',
          memberType: 'secondary',
          subtitle: f.relation || tr('महिला सदस्य', 'خاتون رکن', 'Female Member'),
          phone: f.phone || '',
          amount: FEMALE_MONTHLY_FEE_INR,
        });
      }
    }

    return list;
  }, [isAdminViewer, monthRecordsAll, allUsers, allFemaleMembers, tr]);

  const unpaidMembers = useMemo(() => {
    if (memberFilter === 'primary') return allUnpaidMembers.filter((m) => m.memberType === 'primary');
    if (memberFilter === 'secondary') return allUnpaidMembers.filter((m) => m.memberType === 'secondary');
    return allUnpaidMembers;
  }, [allUnpaidMembers, memberFilter]);

  const pendingRecordsAll = useMemo(
    () =>
      adminBaseRecords.filter(
        (r) => r.status === 'pending_verification' || (r.status as string) === 'pending'
      ),
    [adminBaseRecords]
  );

  const pendingRecords = useMemo(
    () =>
      adminFilteredRecords.filter(
        (r) => r.status === 'pending_verification' || (r.status as string) === 'pending'
      ),
    [adminFilteredRecords]
  );

  const memberTabCounts = useMemo(() => {
    if (isAdminViewer && adminStatusFilter === 'unpaid') {
      return {
        all: allUnpaidMembers.length,
        primary: allUnpaidMembers.filter((m) => m.memberType === 'primary').length,
        secondary: allUnpaidMembers.filter((m) => m.memberType === 'secondary').length,
      };
    }
    if (isAdminViewer && adminStatusFilter === 'paid') {
      return {
        all: monthVerifiedRecordsAll.length,
        primary: monthVerifiedRecordsAll.filter((r) => r.memberType !== 'secondary').length,
        secondary: monthVerifiedRecordsAll.filter((r) => r.memberType === 'secondary').length,
      };
    }
    if (isAdminViewer && adminStatusFilter === 'pending') {
      return {
        all: pendingRecordsAll.length,
        primary: pendingRecordsAll.filter((r) => r.memberType !== 'secondary').length,
        secondary: pendingRecordsAll.filter((r) => r.memberType === 'secondary').length,
      };
    }
    if (isAdminViewer) {
      return {
        all: adminBaseRecords.length,
        primary: adminBaseRecords.filter((r) => r.memberType !== 'secondary').length,
        secondary: adminBaseRecords.filter((r) => r.memberType === 'secondary').length,
      };
    }
    return {
      all: records.length,
      primary: primaryCount,
      secondary: secondaryCount,
    };
  }, [isAdminViewer, adminStatusFilter, allUnpaidMembers, monthVerifiedRecordsAll, pendingRecordsAll, adminBaseRecords, records.length, primaryCount, secondaryCount]);

  const activeRecordsSource =
    isAdminViewer && adminStatusFilter === 'paid'
      ? monthPaidRecords
      : isAdminViewer && adminStatusFilter === 'pending'
        ? pendingRecords
        : isAdminViewer
          ? adminFilteredRecords
          : filteredRecords;
  const activeTotalCount =
    isAdminViewer && adminStatusFilter === 'unpaid'
      ? unpaidMembers.length
      : activeRecordsSource.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalCount / PAGE_SIZE));
  const validPage = Math.min(currentPage, totalPages);
  const startIndex = (validPage - 1) * PAGE_SIZE;
  const paginatedRecords = activeRecordsSource.slice(startIndex, startIndex + PAGE_SIZE);
  const paginatedUnpaid = unpaidMembers.slice(startIndex, startIndex + PAGE_SIZE);

  const handleVerifyPayment = (rec: MonthlyPaymentRecord) => {
    if (!isAdminViewer || actionLoadingId) return;
    setVerifyTarget(rec);
  };

  const handleConfirmVerify = async () => {
    if (!isAdminViewer || !verifyTarget || actionLoadingId) return;
    try {
      setActionLoadingId(verifyTarget.id);
      await updateMonthlyPaymentStatus(verifyTarget.id, 'verified');
      setVerifyTarget(null);
      emitDonationsUpdated();
      await loadData();
    } catch (err: any) {
      Alert.alert(
        tr('त्रुटि', 'خرابی', 'Error'),
        err?.message || 'Failed to verify payment.'
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!isAdminViewer || !rejectTarget || actionLoadingId) return;
    try {
      setActionLoadingId(rejectTarget.id);
      await updateMonthlyPaymentStatus(
        rejectTarget.id,
        'rejected',
        rejectReason.trim() || undefined
      );
      setRejectTarget(null);
      setRejectReason('');
      emitDonationsUpdated();
      await loadData();
    } catch (err: any) {
      Alert.alert(
        tr('त्रुटि', 'خرابی', 'Error'),
        err?.message || 'Failed to reject payment.'
      );
    } finally {
      setActionLoadingId(null);
    }
  };

  const openMemberDetails = useCallback(
    async (opts: {
      memberType: 'primary' | 'secondary';
      userId?: string;
      femaleMemberId?: string;
      fallbackName: string;
    }) => {
      const cleanUserId = opts.userId && opts.userId !== 'anonymous' ? opts.userId : undefined;
      const cleanFemaleId = opts.femaleMemberId || undefined;

      const femaleMember =
        opts.memberType === 'secondary' && cleanFemaleId
          ? allFemaleMembers.find((f) => f.id === cleanFemaleId) || null
          : null;

      const resolvedPrimaryId = cleanUserId || femaleMember?.user_id;
      const primaryUser = resolvedPrimaryId
        ? allUsers.find((u) => u.id === resolvedPrimaryId) || null
        : null;

      setDetailsExtraRecords([]);
      setDetailsNominees([]);
      setDetailsBankAccounts([]);
      setDetailsTarget({
        memberType: opts.memberType,
        userId: resolvedPrimaryId,
        femaleMemberId: cleanFemaleId,
        fallbackName: opts.fallbackName,
        user: opts.memberType === 'primary' ? primaryUser : null,
        femaleMember,
        primaryUser,
      });

      if (resolvedPrimaryId) {
        try {
          setLoadingDetailsRecords(true);
          const [fetched, nominees, bankAccounts] = await Promise.all([
            getMonthlyPayments({ userId: resolvedPrimaryId }).catch(() => []),
            getMemberNominees(resolvedPrimaryId).catch(() => []),
            getMemberBankDetails(resolvedPrimaryId).catch(() => []),
          ]);
          setDetailsExtraRecords(fetched || []);
          setDetailsNominees(nominees || []);
          setDetailsBankAccounts(bankAccounts || []);
        } catch {
          // Ignore; falls back to already-loaded records
        } finally {
          setLoadingDetailsRecords(false);
        }
      }
    },
    [allUsers, allFemaleMembers]
  );

  const detailsPayments = useMemo(() => {
    if (!detailsTarget) return [];
    const byId = new Map<string, MonthlyPaymentRecord>();
    for (const r of records) byId.set(r.id, r);
    for (const r of detailsExtraRecords) byId.set(r.id, r);
    const merged = Array.from(byId.values());

    const filtered = merged.filter((r) => {
      if (detailsTarget.memberType === 'secondary') {
        const fid = r.femaleMemberId || r.female_member_id;
        if (detailsTarget.femaleMemberId && fid) {
          return fid === detailsTarget.femaleMemberId;
        }
        return (
          r.memberType === 'secondary' &&
          (r.femaleMemberName || '').trim().toLowerCase() ===
            detailsTarget.fallbackName.trim().toLowerCase()
        );
      }

      const uid = r.userId || r.donorId;
      if (detailsTarget.userId && uid && uid !== 'anonymous') {
        return uid === detailsTarget.userId;
      }
      return (
        (r.donorName || '').trim().toLowerCase() ===
        detailsTarget.fallbackName.trim().toLowerCase()
      );
    });

    return filtered.sort((a, b) => {
      const ta = new Date(a.created_at || a.date || 0).getTime() || 0;
      const tb = new Date(b.created_at || b.date || 0).getTime() || 0;
      return tb - ta;
    });
  }, [detailsTarget, records, detailsExtraRecords]);

  const detailsLinkedFemales = useMemo(() => {
    if (!detailsTarget || detailsTarget.memberType !== 'primary' || !detailsTarget.userId) {
      return [];
    }
    return allFemaleMembers.filter((f) => f.user_id === detailsTarget.userId);
  }, [detailsTarget, allFemaleMembers]);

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
          <View className="flex-row items-center justify-between gap-2 mb-4">
            <View className="flex-row items-center gap-2.5 flex-1">
              <View className="w-10 h-10 rounded-2xl bg-white/20 items-center justify-center shrink-0">
                <Calendar color="#ffffff" size={20} />
              </View>
              <View className="flex-1">
                <Text className="text-emerald-100 text-[11px] font-bold uppercase tracking-wider" numberOfLines={1}>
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
              className="flex-row items-center gap-1 rounded-xl bg-white px-3 py-2 shadow-sm shrink-0"
            >
              <Plus size={14} color="#047857" />
              <Text className="text-xs font-extrabold text-emerald-800" numberOfLines={1}>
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

          {isAdminViewer ? (
            <View className="flex-row gap-2.5 mt-2.5">
              <TouchableOpacity
                onPress={() => {
                  setAdminStatusFilter('paid');
                  setCurrentPage(1);
                }}
                activeOpacity={0.8}
                className="flex-1 rounded-2xl bg-emerald-950/35 border border-emerald-400/30 p-3"
              >
                <Text className="text-emerald-200 text-[10px] font-bold uppercase">
                  {tr('इस माह भुगतान किया', 'اس ماہ ادائیگی کی', 'Paid This Month')}
                </Text>
                <Text className="text-white text-lg font-black mt-0.5">
                  {monthPaidRecords.length} {tr('सदस्य', 'ارکان', 'Members')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setAdminStatusFilter('unpaid');
                  setCurrentPage(1);
                }}
                activeOpacity={0.8}
                className="flex-1 rounded-2xl bg-rose-950/40 border border-rose-400/35 p-3"
              >
                <Text className="text-rose-200 text-[10px] font-bold uppercase">
                  {tr('भुगतान बाकी है', 'ادائیگی باقی ہے', 'Remaining (Unpaid)')}
                </Text>
                <Text className="text-white text-lg font-black mt-0.5">
                  {unpaidMembers.length} {tr('सदस्य', 'ارکان', 'Members')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {/* Filter Chips */}
        <View className="flex-row gap-2 mb-4">
          {(
            [
              { id: 'all', label: tr('सभी', 'تمام', 'All'), count: memberTabCounts.all, icon: Users },
              { id: 'primary', label: tr('प्राथमिक', 'پرائمری', 'Primary'), count: memberTabCounts.primary, icon: UserIcon },
              { id: 'secondary', label: tr('द्वितीयक', 'سیکنڈری', 'Secondary'), count: memberTabCounts.secondary, icon: Heart },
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
              <TouchableOpacity
                onPress={() => openMonthPicker('admin')}
                activeOpacity={0.8}
                className="flex-row items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5"
              >
                <Calendar size={13} color={isDark ? '#6ee7b7' : '#047857'} />
                <Text className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {selectedAdminMonth
                    ? formatBillingMonthLabel(selectedAdminMonth, lang)
                    : tr('माह चुनें', 'مہینہ منتخب کریں', 'Select Month')}
                </Text>
              </TouchableOpacity>
            </View>
            <View className="gap-2">
              {(
                [
                  [
                    { id: 'all', label: tr('सभी रिकॉर्ड', 'تمام ریکارڈ', 'All'), count: adminFilteredRecords.length },
                    { id: 'paid', label: tr('भुगतान किया', 'ادائیگی کی', 'Paid'), count: monthPaidRecords.length },
                  ],
                  [
                    { id: 'pending', label: tr('लंबित', 'زیر التواء', 'Pending'), count: pendingRecords.length },
                    { id: 'unpaid', label: tr('बाकी', 'باقی', 'Unpaid'), count: unpaidMembers.length },
                  ],
                ] as const
              ).map((row, rIdx) => (
                <View key={rIdx} className="flex-row gap-2">
                  {row.map((tab) => {
                    const active = adminStatusFilter === tab.id;
                    const activeBg =
                      tab.id === 'paid'
                        ? 'bg-emerald-600 border-emerald-600'
                        : tab.id === 'pending'
                          ? 'bg-amber-600 border-amber-600'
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
                        className={`flex-1 items-center justify-center py-2.5 px-2 rounded-xl border ${
                          active
                            ? activeBg
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <Text
                          className={`text-[11px] font-extrabold ${active ? 'text-white' : 'text-slate-700 dark:text-slate-300'}`}
                          numberOfLines={1}
                        >
                          {tab.label} ({tab.count})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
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
                  <View className="items-end gap-2">
                    <Text className="text-base font-black text-rose-600 dark:text-rose-400">
                      ₹{m.amount}
                    </Text>
                    <TouchableOpacity
                      onPress={() =>
                        openMemberDetails({
                          memberType: m.memberType,
                          userId: m.memberType === 'primary' ? m.rawId : m.primaryUserId,
                          femaleMemberId: m.memberType === 'secondary' ? m.rawId : undefined,
                          fallbackName: m.name,
                        })
                      }
                      activeOpacity={0.8}
                      className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800"
                    >
                      <Eye size={12} color={isDark ? '#7dd3fc' : '#0369a1'} />
                      <Text className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300">
                        {tr('विवरण देखें', 'تفصیلات دیکھیں', 'View Details')}
                      </Text>
                    </TouchableOpacity>
                  </View>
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

                      {(() => {
                        const displayName = isSecondary && rec.femaleMemberName ? rec.femaleMemberName : rec.donorName;
                        const recUserId = rec.userId || rec.user_id || rec.donorId;
                        const matchedFemale = isSecondary
                          ? allFemaleMembers.find((f) => f.id === (rec.femaleMemberId || rec.female_member_id))
                          : undefined;
                        const matchedUser = recUserId
                          ? allUsers.find((u) => u.id === recUserId)
                          : undefined;
                        const avatarSrc =
                          rec.donorAvatar ||
                          (isSecondary ? matchedFemale?.photo_url : matchedUser?.avatar) ||
                          matchedUser?.avatar;
                        const resolvedAvatar =
                          avatarSrc && !avatarSrc.startsWith('file://')
                            ? avatarSrc
                            : `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName || 'M')}&background=065f46&color=fff`;

                        return (
                          <View className="flex-row items-center gap-2.5">
                            <Image
                              source={{ uri: resolvedAvatar }}
                              className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800"
                            />
                            <View className="flex-1">
                              <Text className="text-sm font-extrabold text-slate-900 dark:text-white">
                                {displayName}
                              </Text>
                              {isSecondary ? (
                                <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {tr('प्राथमिक:', 'پرائمری:', 'Primary:')} {rec.donorName}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        );
                      })()}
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

                    <View className="flex-row flex-wrap items-center justify-end gap-1.5">
                      {isAdminViewer && rec.paymentScreenshotUrl ? (
                        <TouchableOpacity
                          onPress={() => setPreviewImageUrl(rec.paymentScreenshotUrl || null)}
                          activeOpacity={0.8}
                          className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                        >
                          <ImageIcon size={12} color={isDark ? '#cbd5e1' : '#334155'} />
                          <Text className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                            {tr('रसीद', 'تصویر', 'Proof')}
                          </Text>
                        </TouchableOpacity>
                      ) : null}

                      {isAdminViewer && (rec.status === 'pending_verification' || (rec.status as string) === 'pending') ? (
                        <>
                          <TouchableOpacity
                            onPress={() => handleVerifyPayment(rec)}
                            disabled={actionLoadingId === rec.id}
                            activeOpacity={0.8}
                            className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600"
                          >
                            {actionLoadingId === rec.id ? (
                              <ActivityIndicator size="small" color="#ffffff" />
                            ) : (
                              <>
                                <CheckCircle2 size={12} color="#ffffff" />
                                <Text className="text-[11px] font-extrabold text-white">
                                  {tr('सत्यापित', 'تصدیق', 'Verify')}
                                </Text>
                              </>
                            )}
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => {
                              setRejectTarget(rec);
                              setRejectReason('');
                            }}
                            disabled={actionLoadingId === rec.id}
                            activeOpacity={0.8}
                            className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600"
                          >
                            <XCircle size={12} color="#ffffff" />
                            <Text className="text-[11px] font-extrabold text-white">
                              {tr('अस्वीकार', 'مسترد', 'Reject')}
                            </Text>
                          </TouchableOpacity>
                        </>
                      ) : null}

                      {isAdminViewer ? (
                        <TouchableOpacity
                          onPress={() =>
                            openMemberDetails({
                              memberType: isSecondary ? 'secondary' : 'primary',
                              userId: rec.userId || rec.donorId,
                              femaleMemberId: rec.femaleMemberId || rec.female_member_id,
                              fallbackName:
                                isSecondary && rec.femaleMemberName
                                  ? rec.femaleMemberName
                                  : rec.donorName,
                            })
                          }
                          activeOpacity={0.8}
                          className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800"
                        >
                          <Eye size={12} color={isDark ? '#7dd3fc' : '#0369a1'} />
                          <Text className="text-[11px] font-extrabold text-sky-700 dark:text-sky-300">
                            {tr('विवरण देखें', 'تفصیلات دیکھیں', 'View Details')}
                          </Text>
                        </TouchableOpacity>
                      ) : null}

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
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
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
                    {tr('माह चुनें', 'مہینہ منتخب کریں', 'Billing Month')}
                  </Text>
                  <TouchableOpacity
                    onPress={() => openMonthPicker('pay')}
                    activeOpacity={0.8}
                    className="flex-row items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-3"
                  >
                    <Text className="text-sm font-bold text-slate-900 dark:text-slate-50" numberOfLines={1}>
                      {payBillingMonth
                        ? formatBillingMonthLabel(payBillingMonth, lang)
                        : tr('माह चुनें', 'مہینہ منتخب کریں', 'Select Month')}
                    </Text>
                    <Calendar size={16} color={isDark ? '#6ee7b7' : '#047857'} />
                  </TouchableOpacity>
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
                    payMethod === 'UPI' ? (
                      <View className="bg-slate-900 p-5 rounded-3xl border border-emerald-500/30 items-center mb-4">
                        <View className="w-[220px] h-[220px] max-w-[90%] items-center justify-center rounded-3xl bg-white overflow-hidden border-4 border-white">
                          {accountDetails.qr_code_url ? (
                            <Image
                              source={{ uri: accountDetails.qr_code_url }}
                              style={{ width: '100%', height: '100%', transform: [{ scale: 1.46 }] }}
                              resizeMode="cover"
                            />
                          ) : (
                            <Text className="text-center text-xs font-medium text-slate-600 px-3">
                              {tr('QR कोड उपलब्ध नहीं है', 'QR کوڈ دستیاب نہیں ہے', 'QR code is not available')}
                            </Text>
                          )}
                        </View>
                        {accountDetails.upi_id && accountDetails.upi_id.trim().toUpperCase() !== 'N/A' ? (
                          <TouchableOpacity
                            onPress={() => handleCopyDetail(accountDetails.upi_id || '', 'upi')}
                            className="flex-row items-center gap-2 rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 mt-3"
                          >
                            <Text className="text-xs font-mono font-bold text-amber-300">
                              UPI: {accountDetails.upi_id}
                            </Text>
                            {copiedKey === 'upi' ? <Check size={14} color="#34d399" /> : <Copy size={14} color="#fcd34d" />}
                          </TouchableOpacity>
                        ) : null}
                        <Text className="text-[11px] text-slate-300 text-center mt-3">
                          {tr(
                            'Google Pay, PhonePe, Paytm या BHIM UPI द्वारा स्कैन करें',
                            'Google Pay, PhonePe, Paytm یا BHIM ایپ سے اسکین کریں',
                            'Scan using Google Pay, PhonePe, Paytm, or BHIM UPI'
                          )}
                        </Text>
                      </View>
                    ) : (
                    <View className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 mb-4">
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
                    </View>
                    )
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

      {/* Admin Member & Payment Details Modal */}
      <Modal
        visible={Boolean(detailsTarget)}
        transparent
        animationType="slide"
        onRequestClose={() => setDetailsTarget(null)}
      >
        <View className="flex-1 justify-end bg-slate-900/65">
          <View className="max-h-[90%] rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
            {/* Modal Header */}
            <View className="flex-row items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <View className="flex-row items-center gap-2.5 flex-1 pr-2">
                <View className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950/70 items-center justify-center">
                  <Eye size={18} color={isDark ? '#7dd3fc' : '#0284c7'} />
                </View>
                <View className="flex-1">
                  <Text
                    className="text-base font-extrabold text-slate-900 dark:text-slate-50"
                    numberOfLines={1}
                  >
                    {detailsTarget?.memberType === 'secondary'
                      ? detailsTarget?.femaleMember?.name || detailsTarget?.fallbackName
                      : detailsTarget?.user?.name || detailsTarget?.fallbackName}
                  </Text>
                  <Text className="text-[11px] text-slate-500 dark:text-slate-400" numberOfLines={1}>
                    {detailsTarget?.memberType === 'secondary'
                      ? `${tr('द्वितीयक सदस्य', 'سیکنڈری ممبر', 'Secondary Member')}${
                          detailsTarget?.femaleMember?.relation
                            ? ` • ${detailsTarget.femaleMember.relation}`
                            : ''
                        }`
                      : `${tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary Member')}${
                          detailsTarget?.user?.membershipId
                            ? ` • ${detailsTarget.user.membershipId}`
                            : ''
                        }`}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setDetailsTarget(null)}
                className="w-8 h-8 rounded-full items-center justify-center bg-slate-100 dark:bg-slate-800"
              >
                <X size={18} color={isDark ? '#94a3b8' : '#475569'} />
              </TouchableOpacity>
            </View>

            {detailsTarget && (
              <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 36 }}>
                {/* Member Profile & Details */}
                {(() => {
                  const u = detailsTarget.user;
                  const f = detailsTarget.femaleMember;
                  const p = detailsTarget.primaryUser;
                  const isSec = detailsTarget.memberType === 'secondary';
                  const avatarSrc = isSec ? f?.photo_url : u?.avatar;
                  const displayName = (isSec ? f?.name : u?.name) || detailsTarget.fallbackName;
                  const statusVal = (isSec ? f?.status : u?.status) || '—';
                  const monthlyOpted = isSec
                    ? isMonthlyOptedIn(f?.monthly_payment)
                    : isMonthlyOptedIn(u?.monthly_payment ?? u?.monthlyPayment);
                  const autopayStatus = isSec
                    ? f?.autopay_status
                    : u?.autopay_status || u?.autopayStatus;

                  return (
                    <View className="mb-5">
                      <View className="flex-row items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 mb-3">
                        <Image
                          source={{
                            uri:
                              avatarSrc && !avatarSrc.startsWith('file://')
                                ? avatarSrc
                                : `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&background=065f46&color=fff`,
                          }}
                          className="w-14 h-14 rounded-2xl bg-slate-200 dark:bg-slate-800"
                        />
                        <View className="flex-1">
                          <View className="flex-row flex-wrap items-center gap-1.5">
                            <Text className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {displayName}
                            </Text>
                            {u?.isVerified && !isSec ? (
                              <View className="flex-row items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60">
                                <ShieldCheck size={10} color="#10b981" />
                                <Text className="text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                                  {tr('सत्यापित', 'تصدیق شدہ', 'Verified')}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <View className="flex-row flex-wrap gap-1.5 mt-1.5">
                            <View className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800">
                              <Text className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-200">
                                {statusVal}
                              </Text>
                            </View>
                            <View
                              className={`px-2 py-0.5 rounded ${
                                monthlyOpted
                                  ? 'bg-emerald-100 dark:bg-emerald-950/60'
                                  : 'bg-slate-200 dark:bg-slate-800'
                              }`}
                            >
                              <Text
                                className={`text-[10px] font-bold ${
                                  monthlyOpted
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {tr('मासिक:', 'ماہانہ:', 'Monthly:')}{' '}
                                {monthlyOpted ? tr('सक्रिय', 'فعال', 'Active') : tr('नहीं', 'نہیں', 'No')}
                              </Text>
                            </View>
                            {autopayStatus ? (
                              <View className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60">
                                <Text className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  Autopay: {autopayStatus}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        </View>
                      </View>

                      {/* Info Grid */}
                      <View className="gap-2">
                        <View className="flex-row gap-2">
                          <View className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                            <Text className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                              {tr('फ़ोन नंबर', 'فون نمبر', 'Phone')}
                            </Text>
                            <View className="flex-row items-center gap-1">
                              <Phone size={12} color="#059669" />
                              <Text className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                {(isSec ? f?.phone : u?.phone) || '—'}
                              </Text>
                            </View>
                          </View>

                          {isSec ? (
                            <View className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                              <Text className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                                {tr('उम्र / जन्म तिथि', 'عمر / تاریخ پیدائش', 'Age / DOB')}
                              </Text>
                              <Text className="text-xs font-bold text-slate-800 dark:text-slate-200">
                                {f?.age ? `${f.age} yrs` : '—'}
                                {f?.date_of_birth ? ` (${f.date_of_birth})` : ''}
                              </Text>
                            </View>
                          ) : (
                            <View className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                              <Text className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                                {tr('ईमेल', 'ای میل', 'Email')}
                              </Text>
                              <View className="flex-row items-center gap-1">
                                <Mail size={12} color="#059669" />
                                <Text
                                  className="text-xs font-bold text-slate-800 dark:text-slate-200 flex-1"
                                  numberOfLines={1}
                                >
                                  {u?.email || '—'}
                                </Text>
                              </View>
                            </View>
                          )}
                        </View>

                        <View className="flex-row gap-2">
                          <View className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                            <Text className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                              {isSec
                                ? tr('प्राथमिक सदस्य', 'پرائمری ممبر', 'Primary Member')
                                : tr('पिता का नाम', 'والد کا نام', "Father's Name")}
                            </Text>
                            <Text className="text-xs font-bold text-slate-800 dark:text-slate-200">
                              {isSec
                                ? p
                                  ? `${p.name}${p.phone ? ` (${p.phone})` : ''}`
                                  : '—'
                                : u?.fatherName || u?.father_name || '—'}
                            </Text>
                          </View>

                          <View className="flex-1 p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                            <Text className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                              {tr('जिला / शहर', 'ضلع / شہر', 'District / City')}
                            </Text>
                            <View className="flex-row items-center gap-1">
                              <MapPin size={12} color="#059669" />
                              <Text
                                className="text-xs font-bold text-slate-800 dark:text-slate-200 flex-1"
                                numberOfLines={1}
                              >
                                {[
                                  isSec ? p?.district : u?.district,
                                  isSec ? p?.city : u?.city,
                                  isSec ? p?.state : u?.state,
                                ]
                                  .filter(Boolean)
                                  .join(', ') || '—'}
                              </Text>
                            </View>
                          </View>
                        </View>

                        <View className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                          <Text className="text-[10px] font-bold uppercase text-slate-400 mb-1">
                            {tr('पूरा पता', 'مکمل پتہ', 'Full Address')}
                          </Text>
                          <Text className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {(isSec ? f?.address || p?.address : u?.address) || '—'}
                            {!isSec && (u?.pincode || u?.pin_code)
                              ? ` • PIN: ${u.pincode || u.pin_code}`
                              : ''}
                          </Text>
                          {!isSec && u && (u.houseNo || u.house_no || u.villageTown || u.village_town || u.postOffice || u.post_office || u.block || u.tehsil) ? (
                            <Text className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              {[
                                (u.houseNo || u.house_no) ? `${tr('मकान नं.', 'مکان نمبر', 'House No')}: ${u.houseNo || u.house_no}` : '',
                                (u.villageTown || u.village_town) ? `${tr('गाँव/कस्बा', 'گاؤں/قصبہ', 'Village/Town')}: ${u.villageTown || u.village_town}` : '',
                                (u.postOffice || u.post_office) ? `${tr('डाकघर', 'ڈاکخانہ', 'Post Office')}: ${u.postOffice || u.post_office}` : '',
                                u.block ? `${tr('ब्लॉक', 'بلاک', 'Block')}: ${u.block}` : '',
                                u.tehsil ? `${tr('तहसील', 'تحصیل', 'Tehsil')}: ${u.tehsil}` : '',
                              ]
                                .filter(Boolean)
                                .join(' • ')}
                            </Text>
                          ) : null}
                        </View>

                        {/* Aadhaar & Document Details */}
                        {(() => {
                          const aadhaarNum = isSec ? f?.aadhaar_number : undefined;
                          const aadhaarFront = isSec ? f?.aadhaar_front_url : u?.aadhaarFrontUrl;
                          const aadhaarBack = isSec ? f?.aadhaar_back_url : u?.aadhaarBackUrl;
                          const extraDoc = !isSec ? u?.documentUrl : undefined;
                          return (
                            <View className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40">
                              <View className="flex-row flex-wrap items-center justify-between gap-2 mb-2">
                                <Text className="text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-300">
                                  {tr('आधार व दस्तावेज़', 'آدھار اور دستاویزات', 'Aadhaar & Documents')}
                                </Text>
                                {aadhaarNum ? (
                                  <View className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800">
                                    <Text className="text-[11px] font-mono font-bold text-slate-800 dark:text-slate-100">
                                      {tr('आधार:', 'آدھار:', 'Aadhaar:')} {aadhaarNum}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                              {aadhaarFront || aadhaarBack || extraDoc ? (
                                <View className="flex-row gap-2">
                                  {aadhaarFront ? (
                                    <TouchableOpacity
                                      onPress={() => setPreviewImageUrl(aadhaarFront)}
                                      activeOpacity={0.85}
                                      className="flex-1 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    >
                                      <Image source={{ uri: aadhaarFront }} className="w-full h-20" resizeMode="cover" />
                                      <Text className="text-[10px] font-bold text-center py-1 text-slate-700 dark:text-slate-200">
                                        {tr('आधार फ्रंट', 'آدھار فرنٹ', 'Front')}
                                      </Text>
                                    </TouchableOpacity>
                                  ) : null}
                                  {aadhaarBack ? (
                                    <TouchableOpacity
                                      onPress={() => setPreviewImageUrl(aadhaarBack)}
                                      activeOpacity={0.85}
                                      className="flex-1 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    >
                                      <Image source={{ uri: aadhaarBack }} className="w-full h-20" resizeMode="cover" />
                                      <Text className="text-[10px] font-bold text-center py-1 text-slate-700 dark:text-slate-200">
                                        {tr('आधार बैक', 'آدھار بیک', 'Back')}
                                      </Text>
                                    </TouchableOpacity>
                                  ) : null}
                                  {extraDoc ? (
                                    <TouchableOpacity
                                      onPress={() => setPreviewImageUrl(extraDoc)}
                                      activeOpacity={0.85}
                                      className="flex-1 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                    >
                                      <Image source={{ uri: extraDoc }} className="w-full h-20" resizeMode="cover" />
                                      <Text className="text-[10px] font-bold text-center py-1 text-slate-700 dark:text-slate-200">
                                        {tr('दस्तावेज़', 'دستاویز', 'Document')}
                                      </Text>
                                    </TouchableOpacity>
                                  ) : null}
                                </View>
                              ) : (
                                <Text className="text-[11px] text-slate-400 italic">
                                  {tr('कोई आधार फोटो अपलोड नहीं है', 'کوئی آدھار تصویر اپ لوڈ نہیں ہے', 'No Aadhaar photo uploaded')}
                                </Text>
                              )}
                            </View>
                          );
                        })()}

                        {/* Registration & Other Details */}
                        {(() => {
                          const regFee = isSec ? f?.fee_amount : u?.membershipFee;
                          const regMethod = isSec ? f?.payment_method : u?.paymentMethod;
                          const regUtr = isSec ? f?.payment_utr : u?.paymentUtr;
                          const regShot = isSec ? f?.payment_screenshot_url : u?.paymentScreenshotUrl;
                          const rejReason = isSec ? f?.rejection_reason : (u?.rejection_reason || u?.rejectionReason);

                          return (
                            <View className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                              <Text className="text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 mb-2">
                                {tr('पंजीकरण व अन्य विवरण', 'رجسٹریشن اور دیگر تفصیلات', 'Registration & Other Details')}
                              </Text>
                              <View className="flex-row flex-wrap gap-y-2">
                                {!isSec && u?.communityName ? (
                                  <View className="w-1/2 pr-2">
                                    <Text className="text-[10px] text-slate-400">{tr('समुदाय', 'کمیونٹی', 'Community')}</Text>
                                    <Text className="text-xs font-semibold text-slate-800 dark:text-slate-200">{u.communityName}</Text>
                                  </View>
                                ) : null}
                                {!isSec && u?.religion ? (
                                  <View className="w-1/2 pr-2">
                                    <Text className="text-[10px] text-slate-400">{tr('धर्म', 'مذہب', 'Religion')}</Text>
                                    <Text className="text-xs font-semibold text-slate-800 dark:text-slate-200">{u.religion}</Text>
                                  </View>
                                ) : null}
                                {!isSec && (u?.helpType || u?.help_type) ? (
                                  <View className="w-1/2 pr-2">
                                    <Text className="text-[10px] text-slate-400">{tr('सहायता प्रकार', 'مدد کی قسم', 'Help Type')}</Text>
                                    <Text className="text-xs font-semibold text-slate-800 dark:text-slate-200">{u.helpType || u.help_type}</Text>
                                  </View>
                                ) : null}
                                {regFee !== undefined && regFee !== null ? (
                                  <View className="w-1/2 pr-2">
                                    <Text className="text-[10px] text-slate-400">{tr('पंजीकरण शुल्क', 'رجسٹریشن فیس', 'Registration Fee')}</Text>
                                    <Text className="text-xs font-bold text-emerald-600 dark:text-emerald-400">₹{regFee}</Text>
                                  </View>
                                ) : null}
                                {regMethod ? (
                                  <View className="w-1/2 pr-2">
                                    <Text className="text-[10px] text-slate-400">{tr('भुगतान माध्यम', 'ادائیگی کا طریقہ', 'Payment Method')}</Text>
                                    <Text className="text-xs font-semibold text-slate-800 dark:text-slate-200">{regMethod}</Text>
                                  </View>
                                ) : null}
                                {regUtr ? (
                                  <View className="w-1/2 pr-2">
                                    <Text className="text-[10px] text-slate-400">{tr('पंजीकरण UTR', 'رجسٹریشن UTR', 'Registration UTR')}</Text>
                                    <Text className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">{regUtr}</Text>
                                  </View>
                                ) : null}
                              </View>
                              {regShot ? (
                                <TouchableOpacity
                                  onPress={() => setPreviewImageUrl(regShot)}
                                  className="flex-row items-center gap-1.5 mt-2"
                                >
                                  <Eye size={13} color={isDark ? '#38bdf8' : '#0284c7'} />
                                  <Text className="text-xs font-bold text-sky-600 dark:text-sky-400">
                                    {tr('पंजीकरण भुगतान स्क्रीनशॉट देखें', 'رجسٹریشن اسکرین شاٹ دیکھیں', 'View Registration Payment Screenshot')}
                                  </Text>
                                </TouchableOpacity>
                              ) : null}
                              {rejReason ? (
                                <Text className="text-xs font-semibold text-rose-600 dark:text-rose-400 mt-1.5">
                                  {tr('अस्वीकृति कारण:', 'مسترد کرنے کی وجہ:', 'Rejection Reason:')} {rejReason}
                                </Text>
                              ) : null}
                            </View>
                          );
                        })()}

                        {!isSec && u ? (
                          <View className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/70 dark:border-slate-800">
                            <Text className="text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                              {tr('भूमिका व शामिल तिथि', 'کردار اور شمولیت کی تاریخ', 'Role & Join Date')}
                            </Text>
                            <Text className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {u.role?.toUpperCase()}
                              {u.districtRole || u.district_role ? ` (${u.districtRole || u.district_role})` : ''}
                              {' • '}
                              {u.joinDate
                                ? new Date(u.joinDate).toLocaleDateString('en-IN', {
                                    day: '2-digit',
                                    month: 'short',
                                    year: 'numeric',
                                  })
                                : '—'}
                            </Text>
                          </View>
                        ) : null}

                        {!isSec && detailsLinkedFemales.length > 0 ? (
                          <View className="p-3 rounded-xl bg-pink-50 dark:bg-pink-950/30 border border-pink-200 dark:border-pink-800">
                            <Text className="text-[10px] font-bold uppercase text-pink-600 dark:text-pink-300 mb-0.5">
                              {tr('जुड़े महिला सदस्य', 'منسلک خواتین اراکین', 'Linked Female Members')}
                            </Text>
                            <Text className="text-xs font-bold text-pink-800 dark:text-pink-200">
                              {detailsLinkedFemales.map((fm) => fm.name).join(', ')}
                            </Text>
                          </View>
                        ) : null}

                        {/* Nominee Details */}
                        {detailsNominees.length > 0 ? (
                          <View className="p-3.5 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/40 gap-2">
                            <Text className="text-[10px] font-extrabold uppercase text-emerald-800 dark:text-emerald-300">
                              {tr('नॉमिनी विवरण (Nominee)', 'نامزد کی تفصیلات', 'Nominee Details')}
                            </Text>
                            {detailsNominees.map((nom) => (
                              <View
                                key={nom.id}
                                className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-900"
                              >
                                <Text className="text-xs font-bold text-slate-900 dark:text-white">
                                  {nom.nominee_name} ({nom.relation})
                                </Text>
                                <Text className="text-[11px] text-slate-500 font-mono mt-0.5">
                                  Ph: {nom.phone} • Share: {nom.share_percentage || 100}%
                                </Text>
                                {nom.aadhaar_number ? (
                                  <Text className="text-[11px] text-slate-600 dark:text-slate-300 font-mono mt-0.5">
                                    Aadhaar: {nom.aadhaar_number}
                                  </Text>
                                ) : null}
                              </View>
                            ))}
                          </View>
                        ) : null}

                        {/* Bank Account Details */}
                        {detailsBankAccounts.length > 0 ? (
                          <View className="p-3.5 rounded-2xl bg-teal-50/60 dark:bg-teal-950/20 border border-teal-200/70 dark:border-teal-800/40 gap-2">
                            <Text className="text-[10px] font-extrabold uppercase text-teal-800 dark:text-teal-300">
                              {tr('बैंक खाता विवरण (Bank)', 'بینک کی تفصیلات', 'Bank Account Details')}
                            </Text>
                            {detailsBankAccounts.map((b) => (
                              <View
                                key={b.id}
                                className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-teal-100 dark:border-teal-900"
                              >
                                <Text className="text-xs font-bold text-slate-900 dark:text-white uppercase">
                                  {b.bank_name} ({b.account_holder_name})
                                </Text>
                                <Text className="text-[11px] text-slate-500 font-mono mt-0.5">
                                  A/C: {b.account_number} • IFSC: {b.ifsc_code}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })()}

                {/* All Monthly Payments Section */}
                <View className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <View className="flex-row items-center justify-between mb-3">
                    <View className="flex-row items-center gap-1.5">
                      <IndianRupee size={16} color="#059669" />
                      <Text className="text-sm font-black text-slate-900 dark:text-white">
                        {tr('सभी मासिक भुगतान', 'تمام ماہانہ ادائیگیاں', 'All Monthly Payments')} ({detailsPayments.length})
                      </Text>
                    </View>
                    {(() => {
                      const verifiedList = detailsPayments.filter((p) => p.status === 'verified');
                      const verifiedSum = verifiedList.reduce(
                        (acc, p) => acc + Number(p.amountINR || 0),
                        0
                      );
                      return (
                        <View className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60">
                          <Text className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                            ₹{verifiedSum.toLocaleString('en-IN')} ({verifiedList.length})
                          </Text>
                        </View>
                      );
                    })()}
                  </View>

                  {loadingDetailsRecords && detailsPayments.length === 0 ? (
                    <View className="py-6 items-center">
                      <ActivityIndicator size="small" color="#059669" />
                    </View>
                  ) : detailsPayments.length === 0 ? (
                    <View className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 items-center">
                      <Text className="text-xs text-slate-500 dark:text-slate-400 text-center">
                        {tr(
                          'इस सदस्य का कोई मासिक भुगतान रिकॉर्ड नहीं मिला।',
                          'اس رکن کا کوئی ماہانہ ادائیگی ریکارڈ نہیں ملا۔',
                          'No monthly payment records found for this member.'
                        )}
                      </Text>
                    </View>
                  ) : (
                    <View className="gap-2.5">
                      {detailsPayments.map((p) => {
                        const mLabel = p.billingMonth
                          ? formatBillingMonthLabel(p.billingMonth, lang)
                          : '—';
                        const isSecRow = p.memberType === 'secondary';
                        return (
                          <View
                            key={p.id}
                            className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800"
                          >
                            <View className="flex-row items-start justify-between gap-2">
                              <View className="flex-1">
                                <View className="flex-row flex-wrap items-center gap-1.5 mb-1">
                                  <Text className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                                    {mLabel}
                                  </Text>
                                  <View
                                    className={`px-2 py-0.5 rounded-full ${
                                      isSecRow
                                        ? 'bg-pink-100 dark:bg-pink-950/50'
                                        : 'bg-blue-100 dark:bg-blue-950/50'
                                    }`}
                                  >
                                    <Text
                                      className={`text-[9px] font-bold ${
                                        isSecRow
                                          ? 'text-pink-700 dark:text-pink-300'
                                          : 'text-blue-700 dark:text-blue-300'
                                      }`}
                                    >
                                      {isSecRow
                                        ? `${tr('द्वितीयक', 'سیکنڈری', 'Secondary')}${p.femaleMemberName ? `: ${p.femaleMemberName}` : ''}`
                                        : tr('प्राथमिक', 'پرائمری', 'Primary')}
                                    </Text>
                                  </View>
                                  <View
                                    className={`px-2 py-0.5 rounded-full ${
                                      p.status === 'verified'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/50'
                                        : p.status === 'pending_verification' || (p.status as string) === 'pending'
                                          ? 'bg-amber-100 dark:bg-amber-950/50'
                                          : 'bg-rose-100 dark:bg-rose-950/50'
                                    }`}
                                  >
                                    <Text
                                      className={`text-[9px] font-bold ${
                                        p.status === 'verified'
                                          ? 'text-emerald-700 dark:text-emerald-300'
                                          : p.status === 'pending_verification' || (p.status as string) === 'pending'
                                            ? 'text-amber-700 dark:text-amber-300'
                                            : 'text-rose-700 dark:text-rose-300'
                                      }`}
                                    >
                                      {p.status === 'verified'
                                        ? tr('सत्यापित', 'تصدیق شدہ', 'Verified')
                                        : p.status === 'pending_verification' || (p.status as string) === 'pending'
                                          ? tr('लंबित', 'زیر التواء', 'Pending')
                                          : tr('अस्वीकृत', 'مسترد', 'Rejected')}
                                    </Text>
                                  </View>
                                </View>
                                <Text className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                  {p.date || '—'} • {p.paymentMethod || 'UPI'}
                                </Text>
                                {p.utrNumber || p.transactionId ? (
                                  <Text className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                    UTR: {p.utrNumber || p.transactionId}
                                  </Text>
                                ) : null}
                              </View>

                              <View className="items-end gap-1.5">
                                <Text className="text-sm font-black text-emerald-600 dark:text-emerald-400">
                                  ₹{Number(p.amountINR || 0).toLocaleString('en-IN')}
                                </Text>
                                {p.paymentScreenshotUrl ? (
                                  <TouchableOpacity
                                    onPress={() => setPreviewImageUrl(p.paymentScreenshotUrl!)}
                                    className="flex-row items-center gap-1 px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800"
                                  >
                                    <Eye size={11} color={isDark ? '#e2e8f0' : '#334155'} />
                                    <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-200">
                                      {tr('रसीद', 'تصویر', 'Proof')}
                                    </Text>
                                  </TouchableOpacity>
                                ) : null}
                                {p.status === 'verified' ? (
                                  <TouchableOpacity
                                    onPress={() => handleDownloadSlip(p)}
                                    disabled={downloadingId === p.id}
                                    className="flex-row items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400"
                                  >
                                    {downloadingId === p.id ? (
                                      <ActivityIndicator size="small" color="#064e3b" />
                                    ) : (
                                      <>
                                        <Download size={11} color="#064e3b" />
                                        <Text className="text-[10px] font-extrabold text-emerald-950">
                                          {tr('पर्ची', 'پرچی', 'Slip')}
                                        </Text>
                                      </>
                                    )}
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Full-Screen Image Preview Modal */}
      <Modal
        visible={Boolean(previewImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <View className="flex-1 bg-black/90 justify-center items-center p-4">
          <TouchableOpacity
            onPress={() => setPreviewImageUrl(null)}
            className="absolute top-12 right-5 z-10 w-10 h-10 rounded-full bg-white/20 items-center justify-center"
          >
            <X size={22} color="#ffffff" />
          </TouchableOpacity>
          {previewImageUrl ? (
            <Image
              source={{ uri: previewImageUrl }}
              className="w-full h-[75%]"
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>

      {/* Month & Year Picker Modal */}
      <Modal
        visible={Boolean(monthPickerTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setMonthPickerTarget(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setMonthPickerTarget(null)}
          className="flex-1 bg-slate-900/65 justify-center items-center p-5"
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={() => {}}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5"
          >
            {/* Header */}
            <View className="flex-row items-center justify-between mb-4">
              <View className="flex-row items-center gap-2">
                <Calendar size={18} color="#059669" />
                <Text className="text-base font-extrabold text-slate-900 dark:text-white">
                  {tr('माह चुनें', 'مہینہ منتخب کریں', 'Select Month')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setMonthPickerTarget(null)}
                className="w-8 h-8 rounded-full items-center justify-center bg-slate-100 dark:bg-slate-800"
              >
                <X size={16} color={isDark ? '#94a3b8' : '#475569'} />
              </TouchableOpacity>
            </View>

            {/* Year Selector */}
            <View className="flex-row items-center justify-between bg-slate-50 dark:bg-slate-800 rounded-2xl px-4 py-2.5 mb-4 border border-slate-200 dark:border-slate-700">
              <TouchableOpacity
                onPress={() => setPickerYear((y) => y - 1)}
                className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <ChevronLeft size={16} color={isDark ? '#e2e8f0' : '#334155'} />
              </TouchableOpacity>
              <Text className="text-base font-black text-slate-900 dark:text-white">
                {pickerYear}
              </Text>
              <TouchableOpacity
                onPress={() => setPickerYear((y) => y + 1)}
                className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <ChevronRight size={16} color={isDark ? '#e2e8f0' : '#334155'} />
              </TouchableOpacity>
            </View>

            {/* 12 Months Grid */}
            <View className="flex-row flex-wrap gap-2 mb-4">
              {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
                (label, idx) => {
                  const mm = String(idx + 1).padStart(2, '0');
                  const key = `${pickerYear}-${mm}`;
                  const activeVal =
                    monthPickerTarget === 'admin' ? selectedAdminMonth : payBillingMonth;
                  const isSelected = activeVal === key;
                  return (
                    <TouchableOpacity
                      key={key}
                      onPress={() => {
                        if (monthPickerTarget === 'admin') {
                          setSelectedAdminMonth(key);
                          setCurrentPage(1);
                        } else if (monthPickerTarget === 'pay') {
                          setPayBillingMonth(key);
                        }
                        setMonthPickerTarget(null);
                      }}
                      activeOpacity={0.8}
                      className={`w-[31%] py-3 rounded-xl items-center border ${
                        isSelected
                          ? 'bg-emerald-600 border-emerald-600'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <Text
                        className={`text-xs font-extrabold ${
                          isSelected ? 'text-white' : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {label}
                      </Text>
                    </TouchableOpacity>
                  );
                }
              )}
            </View>

            {/* Quick Current Month Button */}
            <TouchableOpacity
              onPress={() => {
                const current = getBillingMonthKey();
                if (monthPickerTarget === 'admin') {
                  setSelectedAdminMonth(current);
                  setCurrentPage(1);
                } else if (monthPickerTarget === 'pay') {
                  setPayBillingMonth(current);
                }
                setMonthPickerTarget(null);
              }}
              className="py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 items-center"
            >
              <Text className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                {tr('वर्तमान माह चुनें', 'موجودہ مہینہ منتخب کریں', 'Select Current Month')}
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Verify Confirmation Modal (matching UTR Audit) */}
      <Modal
        visible={Boolean(verifyTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => !actionLoadingId && setVerifyTarget(null)}
      >
        <View className="flex-1 bg-black/60 items-center justify-center p-5">
          <View className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 items-center">
            <View
              className="w-16 h-16 rounded-full items-center justify-center mb-4"
              style={{ backgroundColor: '#10b98120' }}
            >
              <CheckCircle2 color="#10b981" size={32} />
            </View>
            <Text className="text-lg font-black text-slate-900 dark:text-white text-center mb-2">
              {tr('भुगतान सत्यापित करें?', 'ادائیگی کی تصدیق کریں؟', 'Verify Monthly Payment?')}
            </Text>
            {verifyTarget ? (
              <Text className="text-xs text-slate-500 dark:text-slate-400 text-center leading-5 mb-6">
                {tr('क्या आप वाकई ', 'کیا آپ واقعی ', 'Are you sure you want to verify this payment of ')}
                <Text className="font-bold text-emerald-600 dark:text-emerald-400">
                  ₹{Number(verifyTarget.amountINR || 0).toLocaleString('en-IN')}
                </Text>
                {tr(' का भुगतान ', ' کی ادائیگی ', ' from ')}
                <Text className="font-bold text-slate-900 dark:text-white">
                  {verifyTarget.memberType === 'secondary' && verifyTarget.femaleMemberName
                    ? verifyTarget.femaleMemberName
                    : verifyTarget.donorName}
                </Text>
                {tr(
                  ' से सत्यापित करना चाहते हैं? यह कार्रवाई वापस नहीं ली जा सकती।',
                  ' سے تصدیق کرنا چاہتے ہیں؟ یہ عمل واپس نہیں لیا جا سکتا۔',
                  '? This action cannot be undone.'
                )}
              </Text>
            ) : null}
            <View className="flex-row gap-3 w-full">
              <TouchableOpacity
                onPress={() => setVerifyTarget(null)}
                disabled={Boolean(actionLoadingId)}
                className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 items-center"
              >
                <Text className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {tr('रद्द करें', 'منسوخ', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmVerify}
                disabled={Boolean(actionLoadingId)}
                className="flex-1 py-3 rounded-xl bg-emerald-600 items-center"
              >
                {verifyTarget && actionLoadingId === verifyTarget.id ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text className="text-xs font-extrabold text-white">
                    {tr('हाँ, सत्यापित करें', 'ہاں، تصدیق کریں', 'Yes, Verify')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        visible={Boolean(rejectTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setRejectTarget(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          className="flex-1 bg-black/60 items-center justify-center p-5"
        >
          <View className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-base font-black text-slate-900 dark:text-white">
                {tr('भुगतान अस्वीकार करें', 'ادائیگی مسترد کریں', 'Reject Monthly Payment')}
              </Text>
              <TouchableOpacity onPress={() => setRejectTarget(null)} className="p-1">
                <X size={18} color={isDark ? '#94a3b8' : '#64748b'} />
              </TouchableOpacity>
            </View>
            {rejectTarget ? (
              <Text className="text-xs text-slate-600 dark:text-slate-300 mb-3">
                {rejectTarget.donorName} • ₹{Number(rejectTarget.amountINR || 0).toLocaleString('en-IN')}
                {rejectTarget.utrNumber ? ` • UTR: ${rejectTarget.utrNumber}` : ''}
              </Text>
            ) : null}
            <Text className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              {tr('अस्वीकृति का कारण (वैकल्पिक)', 'مسترد کرنے کی وجہ (اختیاری)', 'Rejection Reason (Optional)')}
            </Text>
            <TextInput
              value={rejectReason}
              onChangeText={setRejectReason}
              multiline
              numberOfLines={3}
              placeholder={tr('जैसे: UTR मेल नहीं खाया / अमान्य स्क्रीनशॉट...', 'مثلاً: UTR میچ نہیں ہوا / غلط اسکرین شاٹ...', 'e.g. UTR mismatch / unclear screenshot...')}
              placeholderTextColor="#94a3b8"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-xs text-slate-900 dark:text-slate-50 mb-4"
              style={{ minHeight: 76, textAlignVertical: 'top' }}
            />
            <View className="flex-row justify-end gap-2">
              <TouchableOpacity
                onPress={() => setRejectTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"
              >
                <Text className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {tr('रद्द करें', 'منسوخ', 'Cancel')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmReject}
                disabled={Boolean(rejectTarget && actionLoadingId === rejectTarget.id)}
                className="px-4 py-2.5 rounded-xl bg-rose-600"
              >
                <Text className="text-xs font-bold text-white">
                  {rejectTarget && actionLoadingId === rejectTarget.id
                    ? tr('प्रक्रिया जारी...', 'جاری ہے...', 'Rejecting...')
                    : tr('अस्वीकार करें', 'مسترد کریں', 'Confirm Reject')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
