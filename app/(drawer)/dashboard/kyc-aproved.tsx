import React, { useState, useEffect } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    Image,
    Modal,
    TextInput,
    StyleSheet,
    Dimensions,
    Platform,
} from 'react-native';
import { getUsers, updateUser, deleteUser } from '../../../src/services/userService';
import { getFemaleFamilyMembers, updateFemaleFamilyMember } from '../../../src/services/memberService';
import { useAppState } from '../../../src/context/AppStateProvider';
import { User, FemaleFamilyMember } from '../../../src/types';
import {
    ShieldCheck,
    UserCheck,
    CheckCircle2,
    AlertCircle,
    Sparkles,
    Eye,
    Check,
    X,
    XCircle,
    FileText,
    CreditCard,
    Building2,
    MapPin,
    Mail,
    Phone,
    Clock,
    ExternalLink,
    RefreshCw,
    Search,
    Trash2,
    UserX,
    Image as ImageIcon,
    ZoomIn,
    Award,
    Heart,
    Copy,
    User as UserIcon,
} from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import { useTranslation } from 'react-i18next';
import { getLanguageCode, translateCity, translateState, translateCommunityName } from '../../../src/lib/translateEntity';
import { DynamicText } from '../../../src/components/DynamicText';
import { KycCardSkeleton } from '../../../src/components/SkeletonLoader';
import { PaginationControl } from '../../../src/components/PaginationControl';
import { copyToClipboard } from '../../../src/lib/clipboard';

interface ToastInfo {
    message: string;
    type: 'success' | 'error' | 'info';
}

type VerificationFilter = 'pending' | 'approved' | 'rejected' | 'all';

const DISTRICT_LIST = ['All', 'Bareilly', 'Pilibhit', 'Shahjahanpur', 'Budaun', 'Rampur', 'Moradabad', 'Aligarh', 'Lucknow'];

export default function KycApprovalScreen() {
    const { currentRole, activeUser } = useAppState();
    const { colorScheme } = useColorScheme();
    const { t, i18n } = useTranslation();
    const lang = getLanguageCode(i18n.language);
    const isDark = colorScheme === 'dark';

    const tr = (hi: string, ur: string, en: string) => {
        if (lang === 'hi') return hi;
        if (lang === 'ur') return ur;
        return en;
    };

    const rawRole = ((activeUser?.role || currentRole || '') as string).toLowerCase();
    const rawDistRole = (
        activeUser?.district_role ||
        activeUser?.districtRole ||
        rawRole
    ).toLowerCase().trim().replace(/\s+/g, '_');

    const isSuperOrExecutive =
        currentRole === 'super_admin' ||
        currentRole === 'executive_admin' ||
        rawRole === 'super_admin' ||
        rawRole === 'executive_admin';

    const isDistrictCoordinator =
        currentRole === 'district_coordinator' ||
        rawDistRole === 'district_coordinator' ||
        rawDistRole.includes('coordinator');

    const isCommunityAdmin =
        currentRole === 'community_admin' ||
        activeUser?.role === 'community_admin' ||
        rawRole.includes('community') ||
        rawDistRole === 'community_admin' ||
        rawDistRole.includes('community_admin');

    const districtRoleKeys = [
        'district_president',
        'district_coordinator',
        'district_gen_secretary',
        'district_secretary',
        'district_finance_coord',
    ];

    const isDistrictRole =
        districtRoleKeys.includes(currentRole as string) ||
        districtRoleKeys.includes(rawDistRole) ||
        (typeof currentRole === 'string' && currentRole.startsWith('district_')) ||
        rawDistRole.startsWith('district_') ||
        rawDistRole.includes('president') ||
        rawDistRole.includes('coordinator') ||
        rawDistRole.includes('secretary') ||
        rawDistRole.includes('finance');

    const isRestrictedToDistrict = !isSuperOrExecutive && (isDistrictRole || isCommunityAdmin);

    const districtRoleTitle =
        currentRole === 'district_president' || rawDistRole.includes('president')
            ? tr('जिला अध्यक्ष दृश्य', 'ضلعی صدر منظر', 'District President View')
            : currentRole === 'district_coordinator' || rawDistRole.includes('coordinator')
                ? tr('जिला संयोजक दृश्य', 'ضلعی کوآرڈینیٹر منظر', 'District Coordinator View')
                : currentRole === 'district_gen_secretary' || rawDistRole.includes('gen_sec')
                    ? tr('जिला महासचिव दृश्य', 'ضلعی جنرل سیکرٹری منظر', 'District General Secretary View')
                    : currentRole === 'district_secretary' || rawDistRole.includes('secretary')
                        ? tr('जिला सचिव दृश्य', 'ضلعی سیکرٹری منظر', 'District Secretary View')
                        : currentRole === 'district_finance_coord' || rawDistRole.includes('finance')
                            ? tr('जिला वित्त समन्वयक दृश्य', 'ضلعی فنانس کوآرڈینیٹر منظر', 'District Finance Coordinator View')
                            : isCommunityAdmin
                                ? tr('सामुदायिक एडमिन दृश्य', 'کمیونٹی ایڈمن منظر', 'Community Admin View')
                                : tr('जिला स्तरीय दृश्य', 'ضلعی سطحی منظر', 'District Level View');

    const userDistrict = (activeUser?.district || activeUser?.city || '').trim();
    const cleanDistrict = userDistrict
        ? userDistrict.replace(/\s+(district|chapter|city|block|zone).*$/i, '').trim() || userDistrict
        : '';

    // Authorized admins who can perform KYC approvals, rejections, and terminations
    const canPerformKycAction = isSuperOrExecutive || isDistrictCoordinator || isCommunityAdmin;

    const [users, setUsers] = useState<User[]>([]);
    const [loading, setLoading] = useState(true);
    const [processingId, setProcessingId] = useState<string | null>(null);
    const [processingAction, setProcessingAction] = useState<'approve' | 'reject' | null>(null);

    // Segmented view: Primary Member KYC vs Female Family Member KYC
    const [kycSection, setKycSection] = useState<'primary' | 'female_members'>('primary');
    const [femaleMembers, setFemaleMembers] = useState<FemaleFamilyMember[]>([]);
    const [selectedFemaleMember, setSelectedFemaleMember] = useState<FemaleFamilyMember | null>(null);
    const [rejectModalFemaleMember, setRejectModalFemaleMember] = useState<FemaleFamilyMember | null>(null);
    const [femaleProcessingId, setFemaleProcessingId] = useState<string | null>(null);
    const [femaleProcessingAction, setFemaleProcessingAction] = useState<'approve' | 'reject' | null>(null);

    // Pagination state
    const PAGE_SIZE = 10;
    const [currentPage, setCurrentPage] = useState(1);

    // Filter tab state
    const [activeFilter, setActiveFilter] = useState<VerificationFilter>('pending');

    // Search query state
    const [searchQuery, setSearchQuery] = useState('');

    // District filter state
    const [selectedDistrict, setSelectedDistrict] = useState<string>('All');

    // Detail Modal state
    const [selectedUser, setSelectedUser] = useState<User | null>(null);

    // Image Zoom Modal state
    const [previewImage, setPreviewImage] = useState<{ url: string; title: string } | null>(null);

    // Rejection Modal state (Mandatory reason)
    const [rejectModalUser, setRejectModalUser] = useState<User | null>(null);
    const [rejectionReasonInput, setRejectionReasonInput] = useState('');
    const [rejectionReasonError, setRejectionReasonError] = useState('');

    // Account Termination Modal state
    const [terminateModalUser, setTerminateModalUser] = useState<User | null>(null);
    const [terminationReasonInput, setTerminationReasonInput] = useState('');
    const [terminationReasonError, setTerminationReasonError] = useState('');
    const [terminating, setTerminating] = useState(false);

    // Toast Notification state
    const [toast, setToast] = useState<ToastInfo | null>(null);

    const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
        setToast({ message, type });
        setTimeout(() => {
            setToast(null);
        }, 3500);
    };

    const loadData = async (showLoader = true) => {
        if (showLoader) setLoading(true);
        try {
            const [data, femaleData] = await Promise.all([
                getUsers().catch(e => {
                    console.warn('Failed to load users:', e);
                    return [];
                }),
                getFemaleFamilyMembers().catch(e => {
                    console.warn('Failed to load female members:', e);
                    return [];
                }),
            ]);

            let filtered = data;
            if (isCommunityAdmin && (activeUser?.communityId || activeUser?.communityName)) {
                filtered = data.filter(u =>
                    (activeUser.communityId && u.communityId === activeUser.communityId) ||
                    (activeUser.communityName && u.communityName?.toLowerCase() === activeUser.communityName.toLowerCase())
                );
            } else if (isRestrictedToDistrict && userDistrict) {
                const target = userDistrict.toLowerCase().trim();
                const cleanTarget = (cleanDistrict || target).toLowerCase().trim();
                filtered = data.filter(u => {
                    const uDist = (u.district || '').toLowerCase().trim();
                    const uCity = (u.city || '').toLowerCase().trim();
                    const uComm = (u.communityName || '').toLowerCase().trim();
                    return (
                        uDist === target ||
                        uDist === cleanTarget ||
                        (uDist && (target.includes(uDist) || cleanTarget.includes(uDist) || uDist.includes(cleanTarget))) ||
                        uCity === target ||
                        uCity === cleanTarget ||
                        (uCity && (target.includes(uCity) || cleanTarget.includes(uCity) || uCity.includes(cleanTarget))) ||
                        (uComm && (target.includes(uComm) || cleanTarget.includes(uComm) || uComm.includes(cleanTarget)))
                    );
                });
            }
            setUsers(filtered);
            setFemaleMembers(femaleData || []);
        } catch (err: any) {
            console.error('KycApprovalScreen load error:', err);
            showToast(err?.message || 'Failed to load KYC verification list.', 'error');
        } finally {
            if (showLoader) setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
    }, [currentRole, activeUser]);

    // Normalize user status: 'pending' | 'approved' | 'rejected'
    const getUserStatus = (u: User): 'pending' | 'approved' | 'rejected' => {
        if (u.status === 'approved') return 'approved';
        if (u.status === 'reject' || u.status === 'rejected') return 'rejected';
        if (u.status === 'pending') return 'pending';
        return u.isVerified ? 'approved' : 'pending';
    };

    // Helper to send branded email notification via Resend on KYC Status change
    const sendKycEmailNotice = async (targetUser: User, status: 'approved' | 'rejected', reason?: string) => {
        if (!targetUser.email) return;
        try {
            const resendApiKey = process.env.EXPO_PUBLIC_RESEND_API_KEY || '';
            const emailFrom = process.env.EXPO_PUBLIC_EMAIL_FROM || 'MFCT Portal <info@mfcttrust.com>';
            const isApproved = status === 'approved';

            const subject = isApproved
                ? 'Congratulations! Your MFCT Membership KYC Has Been Approved'
                : 'Action Required: Update on Your MFCT Membership KYC Verification';

            const html = isApproved
                ? `
                  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; padding: 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
                    <h2 style="color: #0f3322; margin: 0 0 8px;">MFCT Portal</h2>
                    <p style="color: #64748b; font-size: 13px; margin: 0 0 16px;">Mohammad Faeem Charitable Trust</p>

                    <div style="background: #ecfdf5; border: 1.5px solid #a7f3d0; border-radius: 12px; padding: 18px; margin-bottom: 16px;">
                      <div style="display: inline-block; background: #10b981; color: #ffffff; font-size: 11px; font-weight: 800; text-transform: uppercase; padding: 3px 8px; border-radius: 4px; margin-bottom: 8px;">
                        KYC Verified & Approved
                      </div>
                      <h3 style="color: #065f46; font-size: 16px; margin: 0 0 6px; font-weight: 800;">
                        Welcome, ${targetUser.name || 'Member'}!
                      </h3>
                      <p style="color: #047857; font-size: 13px; margin: 0; line-height: 1.5;">
                        Your membership KYC documents and identity verification have been <strong>approved</strong> by the administrator.
                      </p>
                    </div>

                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 16px;">
                      <p style="color: #334155; font-size: 13px; font-weight: 700; margin: 0 0 6px;">Your account is now fully active:</p>
                      <p style="color: #64748b; font-size: 12px; line-height: 1.5; margin: 0;">
                        You can now view and download your official Digital Member ID Card and access all trust services and community campaigns in the mobile app.
                      </p>
                    </div>

                    <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; margin: 0; text-align: center;">
                      Thank you for being a part of Mohammad Faeem Charitable Trust.<br/>
                      Support desk: info@mfcttrust.com
                    </p>
                  </div>
                `
                : `
                  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; padding: 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
                    <h2 style="color: #0f3322; margin: 0 0 8px;">MFCT Portal</h2>
                    <p style="color: #64748b; font-size: 13px; margin: 0 0 16px;">Mohammad Faeem Charitable Trust</p>

                    <div style="background: #fff1f2; border: 1.5px solid #fecdd3; border-radius: 12px; padding: 18px; margin-bottom: 16px;">
                      <div style="display: inline-block; background: #e11d48; color: #ffffff; font-size: 11px; font-weight: 800; text-transform: uppercase; padding: 3px 8px; border-radius: 4px; margin-bottom: 8px;">
                        Action Required
                      </div>
                      <h3 style="color: #be123c; font-size: 16px; margin: 0 0 6px; font-weight: 800;">
                        KYC Verification Notice
                      </h3>
                      <p style="color: #334155; font-size: 13px; margin: 0; line-height: 1.5;">
                        Dear <strong>${targetUser.name || 'Member'}</strong>,<br/>
                        Your membership KYC verification could not be approved at this time.
                      </p>
                    </div>

                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 16px;">
                      <p style="color: #64748b; font-size: 11px; font-weight: 700; text-transform: uppercase; margin: 0 0 4px;">Reason for Rejection:</p>
                      <p style="color: #be123c; font-size: 13px; font-weight: 700; margin: 0;">"${reason || 'Identity documents are blurred, mismatched, or incomplete.'}"</p>
                    </div>

                    <p style="color: #1e3a8a; font-size: 12px; line-height: 1.5; margin: 0 0 16px;">
                      Please open the MFCT Mobile App or Portal, go to your Profile, and re-upload clear Aadhaar card front/back images or provide correct payment details.
                    </p>

                    <p style="color: #94a3b8; font-size: 12px; line-height: 1.5; margin: 0; text-align: center;">
                      For help, contact Mohammad Faeem Charitable Trust at info@mfcttrust.com.
                    </p>
                  </div>
                `;

            fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${resendApiKey.trim()}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    from: emailFrom,
                    to: targetUser.email.trim().toLowerCase(),
                    subject,
                    html,
                }),
            }).catch(e => console.warn(`[Mobile Resend ${status} KYC Email Error]:`, e));
        } catch (emailErr) {
            console.warn(`[Mobile Resend ${status} KYC Email Exception]:`, emailErr);
        }
    };

    // Handle KYC Approval
    const handleApprove = async (user: User) => {
        if (!canPerformKycAction) return;
        setProcessingId(user.id);
        setProcessingAction('approve');
        try {
            await updateUser(user.id, {
                status: 'approved',
                rejectionReason: '',
            });

            // Send approval email notice to user
            sendKycEmailNotice(user, 'approved');

            setUsers(prev =>
                prev.map(u =>
                    u.id === user.id
                        ? { ...u, status: 'approved', isVerified: true, rejectionReason: undefined, rejection_reason: undefined }
                        : u
                )
            );

            showToast(`KYC Approved successfully for ${user.name}!`, 'success');

            if (selectedUser?.id === user.id) {
                setSelectedUser(prev =>
                    prev ? { ...prev, status: 'approved', isVerified: true, rejectionReason: undefined, rejection_reason: undefined } : null
                );
            }
        } catch (err: any) {
            console.error('Approve KYC error:', err);
            showToast(err?.message || 'Failed to approve KYC.', 'error');
        } finally {
            setProcessingId(null);
            setProcessingAction(null);
        }
    };

    // Open Rejection Dialog
    const openRejectModal = (user: User) => {
        if (!canPerformKycAction) return;
        setRejectModalUser(user);
        setRejectionReasonInput(user.rejectionReason || user.rejection_reason || '');
        setRejectionReasonError('');
    };

    // Confirm Rejection with Mandatory Reason
    const handleConfirmReject = async () => {
        if (!rejectModalUser || !canPerformKycAction) return;
        const trimmedReason = rejectionReasonInput.trim();
        if (!trimmedReason) {
            setRejectionReasonError(
                t('admin.rejection_reason_required', 'Rejection reason is mandatory. Please specify a reason.')
            );
            return;
        }

        const user = rejectModalUser;
        setProcessingId(user.id);
        setProcessingAction('reject');
        try {
            await updateUser(user.id, {
                status: 'reject',
                rejectionReason: trimmedReason,
            });

            // Send rejection email notice to user with reason
            sendKycEmailNotice(user, 'rejected', trimmedReason);

            setUsers(prev =>
                prev.map(u =>
                    u.id === user.id
                        ? { ...u, status: 'reject', isVerified: false, rejectionReason: trimmedReason, rejection_reason: trimmedReason }
                        : u
                )
            );

            showToast(`KYC rejected for ${user.name}. Reason recorded.`, 'info');

            if (selectedUser?.id === user.id) {
                setSelectedUser(prev =>
                    prev ? { ...prev, status: 'reject', isVerified: false, rejectionReason: trimmedReason, rejection_reason: trimmedReason } : null
                );
            }

            setRejectModalUser(null);
            setRejectionReasonInput('');
            setRejectionReasonError('');
        } catch (err: any) {
            console.error('Reject KYC error:', err);
            showToast(err?.message || 'Failed to reject KYC.', 'error');
        } finally {
            setProcessingId(null);
            setProcessingAction(null);
        }
    };

    // Open Termination Dialog
    const openTerminateModal = (user: User) => {
        if (!canPerformKycAction) return;
        setTerminateModalUser(user);
        setTerminationReasonInput('');
        setTerminationReasonError('');
    };

    // Confirm Account Termination & Permanent Deletion
    const handleConfirmTerminate = async () => {
        if (!terminateModalUser || !canPerformKycAction) return;
        const reason = terminationReasonInput.trim();
        if (!reason) {
            setTerminationReasonError(
                tr(
                  'कृपया खाता समाप्त करने का कारण अवश्य दर्ज करें।',
                  'براہ کرم اکاؤنٹ ختم کرنے کی وجہ درج کریں۔',
                  'Termination reason is mandatory. Please specify a reason.'
                )
            );
            return;
        }

        const targetUser = terminateModalUser;
        setTerminating(true);
        try {
            // 1. Send termination notice email via Resend if email is available
            if (targetUser.email) {
                try {
                    const resendApiKey = process.env.EXPO_PUBLIC_RESEND_API_KEY || '';
                    const emailFrom = process.env.EXPO_PUBLIC_EMAIL_FROM || 'MFCT Portal <info@mfcttrust.com>';

                    await fetch('https://api.resend.com/emails', {
                        method: 'POST',
                        headers: {
                            'Authorization': `Bearer ${resendApiKey.trim()}`,
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            from: emailFrom,
                            to: targetUser.email.trim().toLowerCase(),
                            subject: 'Important Notice: Your MFCT Membership Account Status',
                            html: `
                              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; padding: 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;">
                                <h2 style="color: #0f3322; margin: 0 0 8px;">MFCT Portal</h2>
                                <p style="color: #64748b; font-size: 13px; margin: 0 0 16px;">Mohammad Faeem Charitable Trust</p>

                                <div style="background: #fff1f2; border: 1.5px solid #fecdd3; border-radius: 12px; padding: 16px; margin-bottom: 16px;">
                                  <h3 style="color: #be123c; margin: 0 0 6px; font-size: 15px;">Account Status Notice</h3>
                                  <p style="color: #334155; font-size: 13px; margin: 0; line-height: 1.5;">
                                    Dear <strong>${targetUser.name || 'Member'}</strong>,<br/>
                                    Your membership account has been <strong>terminated</strong> by the administrator.
                                  </p>
                                </div>

                                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; margin-bottom: 16px;">
                                  <p style="color: #64748b; font-size: 11px; font-weight: 700; text-transform: uppercase; margin: 0 0 4px;">Reason for Termination:</p>
                                  <p style="color: #0f172a; font-size: 13px; font-weight: 600; margin: 0;">"${reason}"</p>
                                </div>

                                <p style="color: #059669; font-size: 13px; line-height: 1.5; margin: 0 0 16px;">
                                  Your previous registration data has been cleared from our database. You are welcome to submit a fresh registration with correct details anytime.
                                </p>
                              </div>
                            `,
                        }),
                    });
                } catch (emailErr) {
                    console.warn('Termination notice email dispatch failed:', emailErr);
                }
            }

            // 2. Delete user row from database
            await deleteUser(targetUser.id);

            // 3. Remove user from local list
            setUsers(prev => prev.filter(u => u.id !== targetUser.id));

            if (selectedUser?.id === targetUser.id) {
                setSelectedUser(null);
            }

            showToast(`Account terminated and deleted for ${targetUser.name}.`, 'info');
            setTerminateModalUser(null);
            setTerminationReasonInput('');
            setTerminationReasonError('');
        } catch (err: any) {
            console.error('Terminate user error:', err);
            showToast(err?.message || 'Failed to terminate account.', 'error');
        } finally {
            setTerminating(false);
        }
    };

    // Users lookup map by id
    const usersMap = React.useMemo(() => {
        const map = new Map<string, User>();
        users.forEach(u => {
            map.set(u.id, u);
            if (u.membershipId) map.set(u.membershipId, u);
        });
        return map;
    }, [users]);

    const scopedFemaleMembers = React.useMemo(() => {
        if (!isRestrictedToDistrict) return femaleMembers;
        return femaleMembers.filter(m => {
            const pUser = usersMap.get(m.user_id);
            if (!pUser) return false;
            if (isCommunityAdmin && (activeUser?.communityId || activeUser?.communityName)) {
                return true;
            }
            if (userDistrict) {
                const uDist = (pUser.district || pUser.city || '').toLowerCase().trim();
                const target = (cleanDistrict || userDistrict).toLowerCase().trim();
                return !!uDist && (uDist === target || uDist.includes(target) || target.includes(uDist));
            }
            return true;
        });
    }, [femaleMembers, isRestrictedToDistrict, isCommunityAdmin, activeUser, userDistrict, cleanDistrict, usersMap]);

    const pendingUsers = users.filter(u => getUserStatus(u) === 'pending');
    const approvedUsers = users.filter(u => getUserStatus(u) === 'approved');
    const rejectedUsers = users.filter(u => getUserStatus(u) === 'rejected');

    const pendingFemaleMembers = scopedFemaleMembers.filter(m => (m.status || 'pending') === 'pending');
    const approvedFemaleMembers = scopedFemaleMembers.filter(m => m.status === 'approved');
    const rejectedFemaleMembers = scopedFemaleMembers.filter(m => m.status === 'rejected');

    // Filter Primary Users by tab + search + district
    const filteredUsers = users.filter(u => {
        const st = getUserStatus(u);
        const matchesTab =
            activeFilter === 'pending' ? st === 'pending' :
            activeFilter === 'approved' ? st === 'approved' :
            activeFilter === 'rejected' ? st === 'rejected' : true;

        const q = searchQuery.trim().toLowerCase();
        const matchesSearch =
            !q ||
            u.name?.toLowerCase().includes(q) ||
            u.phone?.toLowerCase().includes(q) ||
            u.email?.toLowerCase().includes(q) ||
            u.city?.toLowerCase().includes(q) ||
            u.district?.toLowerCase().includes(q) ||
            u.paymentUtr?.toLowerCase().includes(q) ||
            u.membershipId?.toLowerCase().includes(q);

        const dist = selectedDistrict.toLowerCase();
        const matchesDistrict =
            isRestrictedToDistrict ||
            selectedDistrict === 'All' ||
            (u.district && u.district.toLowerCase().includes(dist)) ||
            (u.city && u.city.toLowerCase().includes(dist));

        return matchesTab && matchesSearch && matchesDistrict;
    });

    // Filter Female Family Members by tab + search + district
    const filteredFemaleMembers = scopedFemaleMembers.filter(m => {
        const mStatus = m.status || 'pending';
        const matchesTab =
            activeFilter === 'pending' ? mStatus === 'pending' :
            activeFilter === 'approved' ? mStatus === 'approved' :
            activeFilter === 'rejected' ? mStatus === 'rejected' : true;

        const q = searchQuery.trim().toLowerCase();
        const pUser = usersMap.get(m.user_id);
        const matchesSearch =
            !q ||
            m.name?.toLowerCase().includes(q) ||
            m.relation?.toLowerCase().includes(q) ||
            m.phone?.toLowerCase().includes(q) ||
            m.aadhaar_number?.toLowerCase().includes(q) ||
            m.payment_utr?.toLowerCase().includes(q) ||
            pUser?.name?.toLowerCase().includes(q) ||
            pUser?.phone?.toLowerCase().includes(q);

        const dist = selectedDistrict.toLowerCase();
        const matchesDistrict =
            isRestrictedToDistrict ||
            selectedDistrict === 'All' ||
            (pUser?.district && pUser.district.toLowerCase().includes(dist)) ||
            (pUser?.city && pUser.city.toLowerCase().includes(dist));

        return matchesTab && matchesSearch && matchesDistrict;
    });

    // Reset page when filter changes
    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, activeFilter, selectedDistrict, kycSection]);

    // Primary Pagination
    const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
    const validCurrentPage = Math.min(currentPage, totalPages);
    const startIndex = (validCurrentPage - 1) * PAGE_SIZE;
    const paginatedUsers = filteredUsers.slice(startIndex, startIndex + PAGE_SIZE);

    // Female Pagination
    const totalFemalePages = Math.max(1, Math.ceil(filteredFemaleMembers.length / PAGE_SIZE));
    const validFemaleCurrentPage = Math.min(currentPage, totalFemalePages);
    const startFemaleIndex = (validFemaleCurrentPage - 1) * PAGE_SIZE;
    const paginatedFemaleMembers = filteredFemaleMembers.slice(startFemaleIndex, startFemaleIndex + PAGE_SIZE);

    // Female Member Approval Action
    const handleApproveFemaleMember = async (member: FemaleFamilyMember) => {
        if (!canPerformKycAction) return;
        setFemaleProcessingId(member.id);
        setFemaleProcessingAction('approve');
        try {
            await updateFemaleFamilyMember(member.id, {
                status: 'approved',
                rejection_reason: '',
            });
            setFemaleMembers(prev =>
                prev.map(m => (m.id === member.id ? { ...m, status: 'approved', rejection_reason: '' } : m))
            );
            if (selectedFemaleMember?.id === member.id) {
                setSelectedFemaleMember(prev => (prev ? { ...prev, status: 'approved', rejection_reason: '' } : null));
            }
            showToast(`${member.name} ${tr('सफलतापूर्वक स्वीकृत किया गया!', 'کامیابی سے منظور کیا گیا!', 'approved successfully!')}`, 'success');
        } catch (err: any) {
            console.error('Approve female member error:', err);
            showToast(err?.message || 'Failed to approve female member.', 'error');
        } finally {
            setFemaleProcessingId(null);
            setFemaleProcessingAction(null);
        }
    };

    // Open Reject Modal for Female Member
    const openRejectFemaleModal = (member: FemaleFamilyMember) => {
        if (!canPerformKycAction) return;
        setRejectModalFemaleMember(member);
        setRejectionReasonInput(member.rejection_reason || '');
        setRejectionReasonError('');
    };

    // Confirm Rejection of Female Member
    const handleConfirmRejectFemaleMember = async () => {
        if (!rejectModalFemaleMember || !canPerformKycAction) return;
        const reason = rejectionReasonInput.trim();
        if (!reason) {
            setRejectionReasonError(
                tr(
                    'कृपया अस्वीकृति का कारण अवश्य दर्ज करें।',
                    'براہ کرم مسترد کرنے کی وجہ درج کریں۔',
                    'Rejection reason is mandatory.'
                )
            );
            return;
        }

        const member = rejectModalFemaleMember;
        setFemaleProcessingId(member.id);
        setFemaleProcessingAction('reject');
        try {
            await updateFemaleFamilyMember(member.id, {
                status: 'rejected',
                rejection_reason: reason,
            });
            setFemaleMembers(prev =>
                prev.map(m => (m.id === member.id ? { ...m, status: 'rejected', rejection_reason: reason } : m))
            );
            if (selectedFemaleMember?.id === member.id) {
                setSelectedFemaleMember(prev => (prev ? { ...prev, status: 'rejected', rejection_reason: reason } : null));
            }
            showToast(`${member.name} ${tr('अस्वीकृत किया गया', 'مسترد کیا گیا', 'rejected.')}`, 'info');
            setRejectModalFemaleMember(null);
            setRejectionReasonInput('');
            setRejectionReasonError('');
        } catch (err: any) {
            console.error('Reject female member error:', err);
            showToast(err?.message || 'Failed to reject female member.', 'error');
        } finally {
            setFemaleProcessingId(null);
            setFemaleProcessingAction(null);
        }
    };

    const theme = {
        bg: isDark ? '#090d16' : '#f8fafc',
        cardBg: isDark ? '#1e293b' : '#ffffff',
        cardBorder: isDark ? '#334155' : '#e2e8f0',
        textMain: isDark ? '#f8fafc' : '#0f172a',
        textSub: isDark ? '#94a3b8' : '#64748b',
        chipIdle: isDark ? '#131d2e' : '#f1f5f9',
        modalBg: isDark ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.65)',
    };

    return (
        <View style={[s.screen, { backgroundColor: theme.bg }]}>
            {/* Toast Notification */}
            {toast && (
                <View
                    style={[
                        s.toastContainer,
                        toast.type === 'success'
                            ? s.toastSuccess
                            : toast.type === 'error'
                                ? s.toastError
                                : s.toastInfo,
                    ]}
                >
                    {toast.type === 'success' && <CheckCircle2 color="#fff" size={18} />}
                    {toast.type === 'error' && <AlertCircle color="#fff" size={18} />}
                    {toast.type === 'info' && <Sparkles color="#fff" size={18} />}
                    <Text style={s.toastText}>{toast.message}</Text>
                </View>
            )}

            <ScrollView
                contentContainerStyle={s.scrollContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                {/* Header Strip with Refresh */}
                <View style={s.headerWrap}>
                    <View style={s.headerIconBox}>
                        <ShieldCheck color="#8b5cf6" size={24} />
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={[s.headerTitle, { color: theme.textMain }]}>
                            {t('admin.kyc_management', 'KYC Verification')}
                        </Text>
                        <Text style={[s.headerSub, { color: theme.textSub }]}>
                            {t('admin.kyc_management_sub', 'Review, approve, reject or terminate member records')}
                        </Text>
                    </View>
                    <TouchableOpacity
                        style={[s.refreshBtn, { backgroundColor: theme.chipIdle }]}
                        onPress={() => loadData(true)}
                    >
                        <RefreshCw color={theme.textSub} size={16} />
                    </TouchableOpacity>
                </View>

                {/* Section Switcher: Primary Member KYC vs Female Family Member KYC */}
                <View style={[s.sectionToggleWrap, { backgroundColor: theme.chipIdle, borderColor: theme.cardBorder }]}>
                    <TouchableOpacity
                        style={[
                            s.sectionToggleBtn,
                            kycSection === 'primary' && { backgroundColor: theme.cardBg, elevation: 2 },
                        ]}
                        onPress={() => {
                            setKycSection('primary');
                            setCurrentPage(1);
                        }}
                    >
                        <ShieldCheck color={kycSection === 'primary' ? '#10b981' : theme.textSub} size={15} />
                        <Text style={[s.sectionToggleText, { color: kycSection === 'primary' ? theme.textMain : theme.textSub, fontWeight: kycSection === 'primary' ? '800' : '600' }]}>
                            {tr('मुख्य सदस्य (₹100)', 'بنیادی اراکین (100 روپے)', 'Primary (₹100)')}
                        </Text>
                        {pendingUsers.length > 0 && (
                            <View style={s.sectionBadgePending}>
                                <Text style={s.sectionBadgePendingText}>{pendingUsers.length}</Text>
                            </View>
                        )}
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[
                            s.sectionToggleBtn,
                            kycSection === 'female_members' && { backgroundColor: theme.cardBg, elevation: 2 },
                        ]}
                        onPress={() => {
                            setKycSection('female_members');
                            setCurrentPage(1);
                        }}
                    >
                        <Heart color={kycSection === 'female_members' ? '#ec4899' : theme.textSub} size={15} />
                        <Text style={[s.sectionToggleText, { color: kycSection === 'female_members' ? '#ec4899' : theme.textSub, fontWeight: kycSection === 'female_members' ? '800' : '600' }]}>
                            {tr('महिला सदस्य (₹50)', 'خواتین اراکین (50 روپے)', 'Female (₹50)')}
                        </Text>
                        {pendingFemaleMembers.length > 0 && (
                            <View style={[s.sectionBadgePending, { backgroundColor: '#ec4899' }]}>
                                <Text style={s.sectionBadgePendingText}>{pendingFemaleMembers.length}</Text>
                            </View>
                        )}
                    </TouchableOpacity>
                </View>

                {/* Overview Stats Cards (Tap to filter) */}
                <View style={s.statsRow}>
                    <TouchableOpacity
                        style={[
                            s.statCard,
                            { backgroundColor: '#f59e0b', opacity: activeFilter === 'pending' ? 1 : 0.85 },
                        ]}
                        onPress={() => setActiveFilter('pending')}
                    >
                        <Clock color="#fff" size={20} />
                        <Text style={s.statCount}>
                            {loading ? '—' : kycSection === 'primary' ? pendingUsers.length : pendingFemaleMembers.length}
                        </Text>
                        <Text style={s.statLabel}>{t('admin.kyc_pending', 'Pending')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[
                            s.statCard,
                            { backgroundColor: '#10b981', opacity: activeFilter === 'approved' ? 1 : 0.85 },
                        ]}
                        onPress={() => setActiveFilter('approved')}
                    >
                        <CheckCircle2 color="#fff" size={20} />
                        <Text style={s.statCount}>
                            {loading ? '—' : kycSection === 'primary' ? approvedUsers.length : approvedFemaleMembers.length}
                        </Text>
                        <Text style={s.statLabel}>{t('admin.kyc_approved', 'Approved')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[
                            s.statCard,
                            { backgroundColor: '#ef4444', opacity: activeFilter === 'rejected' ? 1 : 0.85 },
                        ]}
                        onPress={() => setActiveFilter('rejected')}
                    >
                        <XCircle color="#fff" size={20} />
                        <Text style={s.statCount}>
                            {loading ? '—' : kycSection === 'primary' ? rejectedUsers.length : rejectedFemaleMembers.length}
                        </Text>
                        <Text style={s.statLabel}>{t('admin.kyc_rejected', 'Rejected')}</Text>
                    </TouchableOpacity>
                </View>

                {/* Filter Tabs */}
                <View style={s.filterTabRow}>
                    {(['pending', 'approved', 'rejected', 'all'] as VerificationFilter[]).map(filterKey => {
                        const isActive = activeFilter === filterKey;
                        const pendingCount = kycSection === 'primary' ? pendingUsers.length : pendingFemaleMembers.length;
                        const approvedCount = kycSection === 'primary' ? approvedUsers.length : approvedFemaleMembers.length;
                        const rejectedCount = kycSection === 'primary' ? rejectedUsers.length : rejectedFemaleMembers.length;
                        const allCount = kycSection === 'primary' ? users.length : scopedFemaleMembers.length;

                        const label = loading
                            ? (filterKey === 'pending'
                                ? 'Pending (—)'
                                : filterKey === 'approved'
                                    ? 'Approved (—)'
                                    : filterKey === 'rejected'
                                        ? 'Rejected (—)'
                                        : 'All (—)')
                            : (filterKey === 'pending'
                                ? `Pending (${pendingCount})`
                                : filterKey === 'approved'
                                    ? `Approved (${approvedCount})`
                                    : filterKey === 'rejected'
                                        ? `Rejected (${rejectedCount})`
                                        : `All (${allCount})`);

                        const activeColor =
                            filterKey === 'pending'
                                ? '#f59e0b'
                                : filterKey === 'approved'
                                    ? '#10b981'
                                    : filterKey === 'rejected'
                                        ? '#ef4444'
                                        : '#6366f1';

                        return (
                            <TouchableOpacity
                                key={filterKey}
                                style={[
                                    s.filterTab,
                                    {
                                        backgroundColor: isActive ? (isDark ? '#1e293b' : '#ffffff') : 'transparent',
                                        borderColor: isActive ? activeColor : theme.cardBorder,
                                    },
                                ]}
                                onPress={() => setActiveFilter(filterKey)}
                            >
                                <Text
                                    style={[
                                        s.filterTabText,
                                        { color: isActive ? activeColor : theme.textSub },
                                    ]}
                                >
                                    {label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {/* District / Community Scope Banner */}
                {isRestrictedToDistrict && (
                    <View
                        style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: 10,
                            borderRadius: 12,
                            marginBottom: 10,
                            borderWidth: 1,
                            borderColor: isDark ? 'rgba(245, 158, 11, 0.35)' : 'rgba(245, 158, 11, 0.4)',
                            backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : 'rgba(254, 243, 199, 0.7)',
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                            <Award color="#d97706" size={16} />
                            <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 12, fontWeight: '800', color: isDark ? '#fcd34d' : '#92400e' }}>
                                    {districtRoleTitle}
                                    {userDistrict ? ` · ${userDistrict}` : ''}
                                </Text>
                                <Text style={{ fontSize: 10.5, color: isDark ? '#fbbf24' : '#b45309', marginTop: 1 }}>
                                    {tr(
                                        `केवल आपके क्षेत्र (${userDistrict || 'निर्दिष्ट जिला'}) का केवाईसी दिखाया जा रहा है।`,
                                        `صرف آپ کے علاقے (${userDistrict || 'مخصوص ضلع'}) کی کے وائی سی دکھائی جا رہی ہے۔`,
                                        `Showing KYC records scoped to your assigned area (${userDistrict || 'Assigned District'}).`
                                    )}
                                </Text>
                                {!canPerformKycAction && (
                                    <Text style={{ fontSize: 10, fontWeight: '700', color: isDark ? '#fca5a5' : '#be123c', marginTop: 2 }}>
                                        {tr(
                                            '(केवल दृश्य मोड: सत्यापन की कार्रवाई केवल जिला संयोजक, सामुदायिक एडमिन या केंद्रीय व्यवस्थापक कर सकते हैं)',
                                            '(صرف دیکھنے کا موڈ: صرف ڈسٹرکٹ کوآرڈینیٹر، کمیونٹی ایڈمن یا سینٹرل ایڈمن تصدیق کر سکتے ہیں)',
                                            '(View Only: KYC actions can only be performed by District Coordinator, Community Admin, or Central Admins)'
                                        )}
                                    </Text>
                                )}
                            </View>
                        </View>
                    </View>
                )}

                {/* 1. Search Bar */}
                <View style={[s.searchBarWrap, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                    <Search color={theme.textSub} size={16} />
                    <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder={tr('नाम, फोन, ईमेल, UTR या शहर से खोजें...', 'تلاش کریں...', 'Search by name, phone, email, UTR, city...')}
                        placeholderTextColor="#94a3b8"
                        style={[s.searchInput, { color: theme.textMain }]}
                    />
                    {searchQuery ? (
                        <TouchableOpacity onPress={() => setSearchQuery('')} style={s.searchClearBtn}>
                            <X color={theme.textSub} size={14} />
                        </TouchableOpacity>
                    ) : null}
                </View>

                {/* 2. District Filter Scroll */}
                {!isRestrictedToDistrict && (
                    <View style={{ marginBottom: 14 }}>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                            {DISTRICT_LIST.map((dist) => {
                                const isDistActive = selectedDistrict === dist;
                                return (
                                    <TouchableOpacity
                                        key={dist}
                                        onPress={() => setSelectedDistrict(dist)}
                                        style={[
                                            s.districtChip,
                                            {
                                                backgroundColor: isDistActive ? '#10b981' : theme.chipIdle,
                                                borderColor: isDistActive ? '#10b981' : theme.cardBorder,
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                s.districtChipText,
                                                { color: isDistActive ? '#fff' : theme.textSub },
                                            ]}
                                        >
                                            {dist === 'All' ? tr('सभी जिले', 'تمام اضلاع', 'All Districts') : dist}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>
                )}

                {kycSection === 'primary' ? (
                    <>
                        {/* List Header */}
                        <View style={s.sectionHeader}>
                    <Text style={[s.sectionTitle, { color: theme.textMain }]}>
                        {loading
                            ? (activeFilter === 'pending'
                                ? 'Pending KYC Queue'
                                : activeFilter === 'approved'
                                    ? 'Approved Members'
                                    : activeFilter === 'rejected'
                                        ? 'Rejected Members'
                                        : 'All Members')
                            : (activeFilter === 'pending'
                                ? `Pending KYC Queue (${filteredUsers.length})`
                                : activeFilter === 'approved'
                                    ? `Approved Members (${filteredUsers.length})`
                                    : activeFilter === 'rejected'
                                        ? `Rejected Members (${filteredUsers.length})`
                                        : `All Members (${filteredUsers.length})`)}
                    </Text>
                    {activeFilter === 'pending' && filteredUsers.length > 0 && !loading && (
                        <View style={s.urgentBadge}>
                            <Text style={s.urgentBadgeText}>Needs Review</Text>
                        </View>
                    )}
                </View>

                {loading ? (
                    <View style={{ gap: 4 }}>
                        <KycCardSkeleton isDark={isDark} />
                        <KycCardSkeleton isDark={isDark} />
                        <KycCardSkeleton isDark={isDark} />
                        <KycCardSkeleton isDark={isDark} />
                    </View>
                ) : filteredUsers.length === 0 ? (
                    <View style={[s.emptyCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                        <View style={s.emptyIconCircle}>
                            <CheckCircle2 color="#10b981" size={32} />
                        </View>
                        <Text style={[s.emptyTitle, { color: theme.textMain }]}>No members found</Text>
                        <Text style={[s.emptySub, { color: theme.textSub }]}>
                            {searchQuery
                                ? `No member records matched "${searchQuery}". Try a different keyword.`
                                : activeFilter === 'pending'
                                    ? 'There are currently no users waiting for KYC approval. All member profiles are verified.'
                                    : activeFilter === 'rejected'
                                        ? 'No rejected member applications.'
                                        : 'No members in this filter category.'}
                        </Text>
                    </View>
                ) : (
                    paginatedUsers.map(user => {
                        const isProcessing = processingId === user.id;
                        const userStatus = getUserStatus(user);
                        const isApproved = userStatus === 'approved';
                        const isRejected = userStatus === 'rejected';
                        const isPending = userStatus === 'pending';
                        const reasonText = user.rejectionReason || user.rejection_reason;

                        return (
                            <View
                                key={user.id}
                                style={[
                                    s.userCard,
                                    {
                                        backgroundColor: theme.cardBg,
                                        borderColor: isApproved
                                            ? '#10b98135'
                                            : isRejected
                                                ? '#ef444435'
                                                : '#f59e0b40',
                                    },
                                ]}
                            >
                                {/* Card Top Strip */}
                                <View style={s.cardTopRow}>
                                    <View
                                        style={[
                                            s.badgeWrap,
                                            {
                                                backgroundColor: isApproved
                                                    ? '#10b98118'
                                                    : isRejected
                                                        ? '#ef444418'
                                                        : '#f59e0b18',
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                s.userKycBadgeText,
                                                {
                                                    color: isApproved
                                                        ? '#10b981'
                                                        : isRejected
                                                            ? '#ef4444'
                                                            : '#f59e0b',
                                                },
                                            ]}
                                        >
                                            {isApproved
                                                ? 'KYC VERIFIED'
                                                : isRejected
                                                    ? 'REJECTED'
                                                    : 'PENDING KYC'}
                                        </Text>
                                    </View>
                                    <View style={s.dateRow}>
                                        <Clock color={theme.textSub} size={12} />
                                        <Text style={[s.dateText, { color: theme.textSub }]}>
                                            {user.joinDate || 'Recent'}
                                        </Text>
                                    </View>
                                </View>

                                {/* User Info Row */}
                                <View style={s.userInfoRow}>
                                    {user.avatar ? (
                                        <Image source={{ uri: user.avatar }} style={s.userAvatar} />
                                    ) : (
                                        <View
                                            style={[
                                                s.avatarFallback,
                                                {
                                                    backgroundColor: isApproved
                                                        ? '#10b98120'
                                                        : isRejected
                                                            ? '#ef444420'
                                                            : isDark
                                                                ? '#334155'
                                                                : '#fef3c7',
                                                },
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    s.avatarInitial,
                                                    {
                                                        color: isApproved
                                                            ? '#10b981'
                                                            : isRejected
                                                                ? '#ef4444'
                                                                : '#f59e0b',
                                                    },
                                                ]}
                                            >
                                                {user.name?.charAt(0)?.toUpperCase() || 'U'}
                                            </Text>
                                        </View>
                                    )}

                                    <View style={{ flex: 1 }}>
                                        <DynamicText
                                            text={user.name}
                                            style={[s.userName, { color: theme.textMain }]}
                                            numberOfLines={1}
                                        />
                                        <Text style={[s.userContact, { color: theme.textSub }]}>
                                            {user.phone} {user.email ? `• ${user.email}` : ''}
                                        </Text>
                                        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                                            <DynamicText
                                                text={user.city || ''}
                                                style={[s.userLocation, { color: theme.textSub }]}
                                            />
                                            <Text style={[s.userLocation, { color: theme.textSub }]}>, </Text>
                                            <DynamicText
                                                text={user.state || 'UP'}
                                                style={[s.userLocation, { color: theme.textSub }]}
                                            />
                                            <Text style={[s.userLocation, { color: theme.textSub }]}> • </Text>
                                            <DynamicText
                                                text={user.communityName || 'MFCT Community'}
                                                style={[s.userLocation, { color: theme.textSub }]}
                                            />
                                        </View>
                                    </View>
                                </View>

                                {/* Document Badges */}
                                <View style={s.attachmentRow}>
                                    {(user.aadhaarFrontUrl || user.documentUrl) ? (
                                        <TouchableOpacity
                                            style={s.docBadge}
                                            onPress={() => setPreviewImage({
                                                url: user.aadhaarFrontUrl || user.documentUrl!,
                                                title: `${user.name} - Aadhaar Document`
                                            })}
                                        >
                                            <FileText color="#10b981" size={12} />
                                            <Text style={s.docBadgeText}>ID Proof Attached 🔍</Text>
                                        </TouchableOpacity>
                                    ) : (
                                        <View style={s.docBadgeMissing}>
                                            <FileText color="#94a3b8" size={12} />
                                            <Text style={s.docBadgeMissingText}>No ID Uploaded</Text>
                                        </View>
                                    )}

                                    {user.paymentScreenshotUrl && (
                                        <TouchableOpacity
                                            style={s.docBadge}
                                            onPress={() => setPreviewImage({
                                                url: user.paymentScreenshotUrl!,
                                                title: `${user.name} - Payment Receipt`
                                            })}
                                        >
                                            <CreditCard color="#0284c7" size={12} />
                                            <Text style={[s.docBadgeText, { color: '#0284c7' }]}>Payment Proof 🔍</Text>
                                        </TouchableOpacity>
                                    )}

                                    {user.paymentUtr ? (
                                        <View style={s.docBadge}>
                                            <Text style={s.utrText}>UTR: {user.paymentUtr}</Text>
                                        </View>
                                    ) : null}
                                </View>

                                {/* Rejection Reason Banner if Rejected */}
                                {isRejected && reasonText ? (
                                    <View style={s.rejectReasonBox}>
                                        <AlertCircle color="#ef4444" size={14} style={{ marginTop: 1 }} />
                                        <View style={{ flex: 1 }}>
                                            <Text style={s.rejectReasonLabel}>Rejection Reason:</Text>
                                            <Text style={s.rejectReasonText}>{reasonText}</Text>
                                        </View>
                                    </View>
                                ) : null}

                                {/* Action Buttons */}
                                <View style={[s.cardActionsContainer, { borderTopColor: theme.cardBorder }]}>
                                    {/* Row 1: Administrative Actions (View Details & Terminate) */}
                                    <View style={s.cardActionsRow}>
                                        <TouchableOpacity
                                            style={[s.viewDetailsBtn, { backgroundColor: theme.chipIdle, borderColor: theme.cardBorder }]}
                                            onPress={() => setSelectedUser(user)}
                                        >
                                            <Eye color={theme.textSub} size={14} />
                                            <Text style={[s.viewDetailsText, { color: theme.textMain }]}>
                                                {t('btn.viewDetails', 'View Details')}
                                            </Text>
                                        </TouchableOpacity>

                                        {canPerformKycAction && (
                                            <TouchableOpacity
                                                style={s.terminateBtn}
                                                onPress={() => openTerminateModal(user)}
                                                disabled={isProcessing || terminating}
                                            >
                                                <Trash2 color="#ef4444" size={13} />
                                                <Text style={s.terminateBtnText}>{tr('खाता हटाएं', 'ختم', 'Terminate')}</Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>

                                    {/* Row 2: Primary Decision Actions (Approve / Reject) */}
                                    {canPerformKycAction && (
                                        <View style={s.cardActionsRow}>
                                            {isApproved && (
                                                <TouchableOpacity
                                                    style={[s.declineBtn, { flex: 1 }]}
                                                    onPress={() => openRejectModal(user)}
                                                    disabled={isProcessing || terminating}
                                                >
                                                    <X color="#ef4444" size={14} />
                                                    <Text style={s.declineBtnText}>{tr('सत्यापन हटाएं', 'منسوخ کریں', 'Revoke Approval')}</Text>
                                                </TouchableOpacity>
                                            )}

                                            {isRejected && (
                                                <>
                                                    <TouchableOpacity
                                                        style={[s.declineBtn, { flex: 1 }]}
                                                        onPress={() => openRejectModal(user)}
                                                        disabled={isProcessing || terminating}
                                                    >
                                                        <Text style={s.declineBtnText}>{tr('कारण बदलें', 'وجہ تبدیل', 'Edit Reason')}</Text>
                                                    </TouchableOpacity>

                                                    <TouchableOpacity
                                                        style={[s.approveBtn, { flex: 1.3 }]}
                                                        onPress={() => handleApprove(user)}
                                                        disabled={isProcessing || terminating}
                                                    >
                                                        {isProcessing && processingAction === 'approve' ? (
                                                            <ActivityIndicator color="#fff" size="small" />
                                                        ) : (
                                                            <>
                                                                <Check color="#fff" size={15} />
                                                                <Text style={s.approveBtnText}>{tr('पुनः स्वीकृत', 'دوبارہ منظور', 'Re-Approve')}</Text>
                                                            </>
                                                        )}
                                                    </TouchableOpacity>
                                                </>
                                            )}

                                            {isPending && (
                                                <>
                                                    <TouchableOpacity
                                                        style={[s.declineBtn, { flex: 1 }]}
                                                        onPress={() => openRejectModal(user)}
                                                        disabled={isProcessing || terminating}
                                                    >
                                                        <X color="#ef4444" size={14} />
                                                        <Text style={s.declineBtnText}>{t('btn.reject', 'Reject')}</Text>
                                                    </TouchableOpacity>

                                                    <TouchableOpacity
                                                        style={[s.approveBtn, { flex: 1.3 }]}
                                                        onPress={() => handleApprove(user)}
                                                        disabled={isProcessing || terminating}
                                                    >
                                                        {isProcessing && processingAction === 'approve' ? (
                                                            <ActivityIndicator color="#fff" size="small" />
                                                        ) : (
                                                            <>
                                                                <Check color="#fff" size={15} />
                                                                <Text style={s.approveBtnText}>{t('btn.approve', 'Approve KYC')}</Text>
                                                            </>
                                                        )}
                                                    </TouchableOpacity>
                                                </>
                                            )}
                                        </View>
                                    )}
                                </View>
                            </View>
                        );
                    })
                )}

                        {/* Pagination Controls */}
                        <PaginationControl
                            currentPage={validCurrentPage}
                            totalPages={totalPages}
                            totalItems={filteredUsers.length}
                            pageSize={PAGE_SIZE}
                            onPageChange={setCurrentPage}
                            lang={lang}
                        />
                    </>
                ) : (
                    <>
                        {/* Female Members List Header */}
                        <View style={s.sectionHeader}>
                            <Text style={[s.sectionTitle, { color: theme.textMain }]}>
                                {loading
                                    ? (activeFilter === 'pending'
                                        ? 'Pending Female KYC (—)'
                                        : activeFilter === 'approved'
                                            ? 'Approved Female Members (—)'
                                            : activeFilter === 'rejected'
                                                ? 'Rejected Female Members (—)'
                                                : 'All Female Members (—)')
                                    : (activeFilter === 'pending'
                                        ? `Pending Female KYC (${filteredFemaleMembers.length})`
                                        : activeFilter === 'approved'
                                            ? `Approved Female Members (${filteredFemaleMembers.length})`
                                            : activeFilter === 'rejected'
                                                ? `Rejected Female Members (${filteredFemaleMembers.length})`
                                                : `All Female Members (${filteredFemaleMembers.length})`)}
                            </Text>
                            {activeFilter === 'pending' && filteredFemaleMembers.length > 0 && !loading && (
                                <View style={[s.urgentBadge, { backgroundColor: '#ec489920' }]}>
                                    <Text style={[s.urgentBadgeText, { color: '#ec4899' }]}>Needs Review</Text>
                                </View>
                            )}
                        </View>

                        {loading ? (
                            <View style={{ gap: 4 }}>
                                <KycCardSkeleton isDark={isDark} />
                                <KycCardSkeleton isDark={isDark} />
                                <KycCardSkeleton isDark={isDark} />
                            </View>
                        ) : filteredFemaleMembers.length === 0 ? (
                            <View style={[s.emptyCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                                <View style={[s.emptyIconCircle, { backgroundColor: '#ec489915' }]}>
                                    <Heart color="#ec4899" size={32} />
                                </View>
                                <Text style={[s.emptyTitle, { color: theme.textMain }]}>
                                    {tr('कोई महिला सदस्य नहीं मिला', 'کوئی خواتین رکن نہیں ملی', 'No female members found')}
                                </Text>
                                <Text style={[s.emptySub, { color: theme.textSub }]}>
                                    {searchQuery
                                        ? `No female member records matched "${searchQuery}".`
                                        : activeFilter === 'pending'
                                            ? tr('सत्यापन के लिए कोई लंबित महिला सदस्य नहीं है।', 'کوئی زیر التواء خواتین رکن نہیں ہے۔', 'No female members currently waiting for approval.')
                                            : tr('इस श्रेणी में कोई रिकॉर्ड नहीं है।', 'اس زمرے میں کوئی ریکارڈ नहीं ہے۔', 'No records in this category.')}
                                </Text>
                            </View>
                        ) : (
                            paginatedFemaleMembers.map(member => {
                                const primaryUser = usersMap.get(member.user_id);
                                const isApproved = member.status === 'approved';
                                const isRejected = member.status === 'rejected';
                                const isPending = !member.status || member.status === 'pending';
                                const isProcessing = femaleProcessingId === member.id;

                                return (
                                    <View
                                        key={member.id}
                                        style={[
                                            s.userCard,
                                            {
                                                backgroundColor: theme.cardBg,
                                                borderColor: isApproved
                                                    ? '#10b98135'
                                                    : isRejected
                                                        ? '#ef444435'
                                                        : '#ec489940',
                                            },
                                        ]}
                                    >
                                        {/* Top row: Relationship badge, Date, Status */}
                                        <View style={s.cardTopRow}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                <View
                                                    style={[
                                                        s.badgeWrap,
                                                        {
                                                            backgroundColor: isApproved
                                                                ? '#10b98118'
                                                                : isRejected
                                                                    ? '#ef444418'
                                                                    : '#ec489918',
                                                        },
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            s.userKycBadgeText,
                                                            {
                                                                color: isApproved
                                                                    ? '#10b981'
                                                                    : isRejected
                                                                        ? '#ef4444'
                                                                        : '#ec4899',
                                                            },
                                                        ]}
                                                    >
                                                        {isApproved
                                                            ? 'VERIFIED'
                                                            : isRejected
                                                                ? 'REJECTED'
                                                                : 'PENDING'}
                                                    </Text>
                                                </View>
                                                <View style={{ backgroundColor: '#fce7f3', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 }}>
                                                    <Text style={{ fontSize: 10, fontWeight: '700', color: '#db2777' }}>
                                                        {member.relation}
                                                    </Text>
                                                </View>
                                            </View>

                                            <View style={s.dateRow}>
                                                <Clock color={theme.textSub} size={12} />
                                                <Text style={[s.dateText, { color: theme.textSub }]}>
                                                    {member.created_at ? new Date(member.created_at).toLocaleDateString() : 'Recent'}
                                                </Text>
                                            </View>
                                        </View>

                                        {/* Name and Avatar */}
                                        <View style={s.userInfoRow}>
                                            <View
                                                style={[
                                                    s.avatarFallback,
                                                    {
                                                        backgroundColor: isApproved
                                                            ? '#10b98120'
                                                            : isRejected
                                                                ? '#ef444420'
                                                                : '#fce7f3',
                                                    },
                                                ]}
                                            >
                                                <Heart
                                                    color={isApproved ? '#10b981' : isRejected ? '#ef4444' : '#ec4899'}
                                                    size={18}
                                                    fill={isApproved ? '#10b981' : isRejected ? '#ef4444' : '#ec4899'}
                                                />
                                            </View>

                                            <View style={{ flex: 1 }}>
                                                <Text style={[s.userName, { color: theme.textMain }]}>
                                                    {member.name}
                                                </Text>
                                                {primaryUser && (
                                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                                        <UserIcon color={theme.textSub} size={11} />
                                                        <Text style={[s.userLocation, { color: theme.textSub }]}>
                                                            {tr('मुख्य सदस्य:', 'بنیادی رکن:', 'Primary:')} {primaryUser.name} ({primaryUser.phone})
                                                        </Text>
                                                    </View>
                                                )}
                                            </View>
                                        </View>

                                        {/* Detail Info Grid */}
                                        <View style={[s.detailGrid, { backgroundColor: theme.chipIdle, borderColor: theme.cardBorder }]}>
                                            <View style={s.detailGridCol}>
                                                <Text style={[s.detailGridLabel, { color: theme.textSub }]}>{tr('आयु', 'عمر', 'Age')}</Text>
                                                <Text style={[s.detailGridVal, { color: theme.textMain }]}>{member.age ? `${member.age} yrs` : '—'}</Text>
                                            </View>
                                            <View style={s.detailGridDivider} />
                                            <View style={s.detailGridCol}>
                                                <Text style={[s.detailGridLabel, { color: theme.textSub }]}>{tr('फ़ोन', 'فون', 'Phone')}</Text>
                                                <Text style={[s.detailGridVal, { color: theme.textMain }]}>{member.phone || '—'}</Text>
                                            </View>
                                            <View style={s.detailGridDivider} />
                                            <View style={s.detailGridCol}>
                                                <Text style={[s.detailGridLabel, { color: theme.textSub }]}>{tr('आधार', 'آدھار', 'Aadhaar')}</Text>
                                                <Text style={[s.detailGridVal, { color: theme.textMain }]}>
                                                    {member.aadhaar_number ? `•••• ${member.aadhaar_number.slice(-4)}` : '—'}
                                                </Text>
                                            </View>
                                        </View>

                                        {/* Payment Box */}
                                        <View style={[s.femalePaymentBox, { backgroundColor: isDark ? '#1e1b4b30' : '#fdf2f8', borderColor: '#fbcfe8' }]}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                                    <CreditCard color="#db2777" size={14} />
                                                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#db2777' }}>
                                                        {tr('शुल्क: ₹50 (UPI)', 'فیس: 50 روپے (UPI)', 'Fee: ₹50 (UPI)')}
                                                    </Text>
                                                </View>
                                                {member.payment_screenshot_url && (
                                                    <TouchableOpacity
                                                        style={s.receiptPreviewBtn}
                                                        onPress={() => setPreviewImage({
                                                            url: member.payment_screenshot_url!,
                                                            title: `${member.name} - Payment Screenshot (₹50)`
                                                        })}
                                                    >
                                                        <Eye color="#db2777" size={12} />
                                                        <Text style={s.receiptPreviewBtnText}>{tr('रसीद देखें', 'رسید دیکھیں', 'View Receipt')}</Text>
                                                    </TouchableOpacity>
                                                )}
                                            </View>

                                            {member.payment_utr ? (
                                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: 'rgba(219,39,119,0.15)' }}>
                                                    <Text style={{ fontSize: 11, color: theme.textSub, fontWeight: '500' }}>
                                                        UTR: <Text style={{ fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', fontWeight: '700', color: theme.textMain }}>{member.payment_utr}</Text>
                                                    </Text>
                                                    <TouchableOpacity
                                                        onPress={async () => {
                                                            await copyToClipboard(member.payment_utr || '');
                                                            showToast('UTR copied to clipboard', 'info');
                                                        }}
                                                        style={{ padding: 4 }}
                                                    >
                                                        <Copy color="#db2777" size={13} />
                                                    </TouchableOpacity>
                                                </View>
                                            ) : null}
                                        </View>

                                        {/* Rejection Reason notice if rejected */}
                                        {isRejected && member.rejection_reason ? (
                                            <View style={[s.rejectionReasonBanner, { backgroundColor: isDark ? '#451a1a' : '#fef2f2', borderColor: '#ef444435' }]}>
                                                <AlertCircle color="#ef4444" size={13} />
                                                <Text style={s.rejectionReasonText}>
                                                    <Text style={{ fontWeight: '700' }}>{tr('अस्वीकृति कारण:', 'وجہ:', 'Reason:')} </Text>
                                                    {member.rejection_reason}
                                                </Text>
                                            </View>
                                        ) : null}

                                        {/* Action Buttons */}
                                        <View style={[s.cardActionsContainer, { borderTopColor: theme.cardBorder, marginTop: 10 }]}>
                                            <View style={s.cardActionsRow}>
                                                <TouchableOpacity
                                                    style={[s.viewDetailsBtn, { backgroundColor: theme.chipIdle, borderColor: theme.cardBorder }]}
                                                    onPress={() => setSelectedFemaleMember(member)}
                                                >
                                                    <Eye color={theme.textSub} size={14} />
                                                    <Text style={[s.viewDetailsText, { color: theme.textMain }]}>
                                                        {t('btn.viewDetails', 'View Details')}
                                                    </Text>
                                                </TouchableOpacity>
                                            </View>

                                            {canPerformKycAction && (
                                                <View style={s.cardActionsRow}>
                                                {isApproved && (
                                                    <TouchableOpacity
                                                        style={[s.declineBtn, { flex: 1 }]}
                                                        onPress={() => openRejectFemaleModal(member)}
                                                        disabled={isProcessing}
                                                    >
                                                        <X color="#ef4444" size={14} />
                                                        <Text style={s.declineBtnText}>{tr('सत्यापन हटाएं', 'منسوخ کریں', 'Revoke Approval')}</Text>
                                                    </TouchableOpacity>
                                                )}

                                                {isRejected && (
                                                    <>
                                                        <TouchableOpacity
                                                            style={[s.declineBtn, { flex: 1 }]}
                                                            onPress={() => openRejectFemaleModal(member)}
                                                            disabled={isProcessing}
                                                        >
                                                            <Text style={s.declineBtnText}>{tr('कारण बदलें', 'وجہ تبدیل', 'Edit Reason')}</Text>
                                                        </TouchableOpacity>

                                                        <TouchableOpacity
                                                            style={[s.approveBtn, { flex: 1.3 }]}
                                                            onPress={() => handleApproveFemaleMember(member)}
                                                            disabled={isProcessing}
                                                        >
                                                            {isProcessing && femaleProcessingAction === 'approve' ? (
                                                                <ActivityIndicator color="#fff" size="small" />
                                                            ) : (
                                                                <>
                                                                    <Check color="#fff" size={15} />
                                                                    <Text style={s.approveBtnText}>{tr('पुनः स्वीकृत', 'دوبارہ منظور', 'Re-Approve')}</Text>
                                                                </>
                                                            )}
                                                        </TouchableOpacity>
                                                    </>
                                                )}

                                                {isPending && (
                                                    <>
                                                        <TouchableOpacity
                                                            style={[s.declineBtn, { flex: 1 }]}
                                                            onPress={() => openRejectFemaleModal(member)}
                                                            disabled={isProcessing}
                                                        >
                                                            <X color="#ef4444" size={14} />
                                                            <Text style={s.declineBtnText}>{t('btn.reject', 'Reject')}</Text>
                                                        </TouchableOpacity>

                                                        <TouchableOpacity
                                                            style={[s.approveBtn, { flex: 1.3, backgroundColor: '#10b981' }]}
                                                            onPress={() => handleApproveFemaleMember(member)}
                                                            disabled={isProcessing}
                                                        >
                                                            {isProcessing && femaleProcessingAction === 'approve' ? (
                                                                <ActivityIndicator color="#fff" size="small" />
                                                            ) : (
                                                                <>
                                                                    <Check color="#fff" size={15} />
                                                                    <Text style={s.approveBtnText}>{tr('स्वीकृत करें', 'منظور کریں', 'Approve')}</Text>
                                                                </>
                                                            )}
                                                        </TouchableOpacity>
                                                    </>
                                                )}
                                                </View>
                                            )}
                                        </View>
                                    </View>
                                );
                            })
                        )}

                        {/* Female Pagination Controls */}
                        <PaginationControl
                            currentPage={validFemaleCurrentPage}
                            totalPages={totalFemalePages}
                            totalItems={filteredFemaleMembers.length}
                            pageSize={PAGE_SIZE}
                            onPageChange={setCurrentPage}
                            lang={lang}
                        />
                    </>
                )}
            </ScrollView>

            {/* User KYC Detail Modal */}
            {selectedUser && (
                <Modal
                    visible={!!selectedUser}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setSelectedUser(null)}
                >
                    <View style={[s.modalBackdrop, { backgroundColor: theme.modalBg }]}>
                        <View style={[s.modalCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                            {/* Modal Header */}
                            <View style={[s.modalHeader, { borderBottomColor: theme.cardBorder }]}>
                                <View>
                                    <Text style={[s.modalTitle, { color: theme.textMain }]}>KYC Details</Text>
                                    <Text style={[s.modalSubTitle, { color: theme.textSub }]}>
                                        User verification files & details
                                    </Text>
                                </View>
                                <TouchableOpacity
                                    onPress={() => setSelectedUser(null)}
                                    style={[s.modalCloseBtn, { backgroundColor: theme.chipIdle }]}
                                >
                                    <X color={theme.textSub} size={18} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView style={s.modalBody} showsVerticalScrollIndicator={false}>
                                {/* Profile info in modal */}
                                <View style={s.modalProfileRow}>
                                    {selectedUser.avatar ? (
                                        <Image source={{ uri: selectedUser.avatar }} style={s.modalAvatar} />
                                    ) : (
                                        <View style={[s.avatarFallback, { backgroundColor: '#10b98120' }]}>
                                            <Text style={[s.avatarInitial, { color: '#10b981' }]}>
                                                {selectedUser.name?.charAt(0)?.toUpperCase() || 'U'}
                                            </Text>
                                        </View>
                                    )}
                                    <View style={{ flex: 1 }}>
                                        <DynamicText
                                            text={selectedUser.name}
                                            style={[s.modalUserName, { color: theme.textMain }]}
                                        />
                                        <Text style={[s.modalUserMeta, { color: theme.textSub }]}>
                                            Role: {selectedUser.role?.replace(/_/g, ' ').toUpperCase() || 'MEMBER'}
                                        </Text>
                                        <Text style={[s.modalUserMeta, { color: theme.textSub }]}>
                                            ID: {selectedUser.membershipId || selectedUser.id.slice(0, 8)}
                                        </Text>
                                    </View>
                                </View>

                                {/* Status badge in detail modal */}
                                {(() => {
                                    const modalStatus = getUserStatus(selectedUser);
                                    const isApp = modalStatus === 'approved';
                                    const isRej = modalStatus === 'rejected';
                                    const rText = selectedUser.rejectionReason || selectedUser.rejection_reason;

                                    return (
                                        <View style={{ marginBottom: 14 }}>
                                            <View
                                                style={[
                                                    s.badgeWrap,
                                                    {
                                                        alignSelf: 'flex-start',
                                                        backgroundColor: isApp
                                                            ? '#10b98120'
                                                            : isRej
                                                                ? '#ef444420'
                                                                : '#f59e0b20',
                                                    },
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        s.userKycBadgeText,
                                                        { color: isApp ? '#10b981' : isRej ? '#ef4444' : '#f59e0b' },
                                                    ]}
                                                >
                                                    {isApp
                                                        ? 'STATUS: APPROVED'
                                                        : isRej
                                                            ? 'STATUS: REJECTED'
                                                            : 'STATUS: PENDING KYC'}
                                                </Text>
                                            </View>

                                            {isRej && rText ? (
                                                <View style={[s.rejectReasonBox, { marginTop: 8 }]}>
                                                    <AlertCircle color="#ef4444" size={14} style={{ marginTop: 1 }} />
                                                    <View style={{ flex: 1 }}>
                                                        <Text style={s.rejectReasonLabel}>Rejection Reason:</Text>
                                                        <Text style={s.rejectReasonText}>{rText}</Text>
                                                    </View>
                                                </View>
                                            ) : null}
                                        </View>
                                    );
                                })()}

                                {/* Details List */}
                                <View style={[s.modalInfoBox, { backgroundColor: isDark ? '#131d2e' : '#f8fafc', borderColor: theme.cardBorder }]}>
                                    <View style={s.modalInfoItem}>
                                        <Mail color="#10b981" size={14} />
                                        <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                            {selectedUser.email || 'No email provided'}
                                        </Text>
                                    </View>
                                    <View style={s.modalInfoItem}>
                                        <Phone color="#10b981" size={14} />
                                        <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                            {selectedUser.phone || 'No phone provided'}
                                        </Text>
                                    </View>
                                    <View style={s.modalInfoItem}>
                                        <Building2 color="#10b981" size={14} />
                                        <DynamicText
                                            text={selectedUser.communityName || 'MFCT Community'}
                                            style={[s.modalInfoText, { color: theme.textMain }]}
                                        />
                                    </View>
                                    <View style={s.modalInfoItem}>
                                        <MapPin color="#10b981" size={14} />
                                        <View style={{ flexDirection: 'row' }}>
                                            <DynamicText
                                                text={selectedUser.city || ''}
                                                style={[s.modalInfoText, { color: theme.textMain }]}
                                            />
                                            <Text style={[s.modalInfoText, { color: theme.textMain }]}>, </Text>
                                            <DynamicText
                                                text={selectedUser.state || 'UP'}
                                                style={[s.modalInfoText, { color: theme.textMain }]}
                                            />
                                        </View>
                                    </View>

                                    {selectedUser.address ? (
                                        <View style={s.modalInfoItem}>
                                            <Text style={[s.modalInfoText, { color: theme.textSub }]}>
                                                Address: {selectedUser.address}
                                            </Text>
                                        </View>
                                    ) : null}

                                    {selectedUser.paymentUtr ? (
                                        <View style={s.modalInfoItem}>
                                            <CreditCard color="#10b981" size={14} />
                                            <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                UTR: {selectedUser.paymentUtr}
                                            </Text>
                                        </View>
                                    ) : null}

                                    {selectedUser.religion ? (
                                        <View style={s.modalInfoItem}>
                                            <Sparkles color="#10b981" size={14} />
                                            <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                Religion: {selectedUser.religion} {selectedUser.isMalikENisab ? '(Malik-e-Nisab)' : ''}
                                            </Text>
                                        </View>
                                    ) : null}
                                </View>

                                {/* Document Image Previews with Tap to Zoom */}
                                <Text style={[s.modalSectionLabel, { color: theme.textMain }]}>
                                    Uploaded ID Proof / Aadhaar Front (Tap to zoom)
                                </Text>
                                {(selectedUser.aadhaarFrontUrl || selectedUser.documentUrl) ? (
                                    <TouchableOpacity
                                        activeOpacity={0.85}
                                        onPress={() => setPreviewImage({
                                            url: selectedUser.aadhaarFrontUrl || selectedUser.documentUrl!,
                                            title: `${selectedUser.name} - Aadhaar Front`
                                        })}
                                        style={[s.imagePreviewWrap, { borderColor: theme.cardBorder }]}
                                    >
                                        <Image
                                            source={{ uri: selectedUser.aadhaarFrontUrl || selectedUser.documentUrl }}
                                            style={s.docPreviewImg}
                                            resizeMode="contain"
                                        />
                                        <View style={s.zoomHintBadge}>
                                            <ZoomIn color="#fff" size={12} />
                                            <Text style={s.zoomHintText}>Tap to Zoom</Text>
                                        </View>
                                    </TouchableOpacity>
                                ) : (
                                    <View style={[s.noDocBox, { backgroundColor: isDark ? '#131d2e' : '#f8fafc', borderColor: theme.cardBorder }]}>
                                        <FileText color={theme.textSub} size={28} />
                                        <Text style={[s.noDocText, { color: theme.textSub }]}>
                                            No ID document attached
                                        </Text>
                                    </View>
                                )}

                                {/* Aadhaar Back if present */}
                                {selectedUser.aadhaarBackUrl ? (
                                    <>
                                        <Text style={[s.modalSectionLabel, { color: theme.textMain, marginTop: 14 }]}>
                                            Aadhaar Back Side (Tap to zoom)
                                        </Text>
                                        <TouchableOpacity
                                            activeOpacity={0.85}
                                            onPress={() => setPreviewImage({
                                                url: selectedUser.aadhaarBackUrl!,
                                                title: `${selectedUser.name} - Aadhaar Back`
                                            })}
                                            style={[s.imagePreviewWrap, { borderColor: theme.cardBorder }]}
                                        >
                                            <Image
                                                source={{ uri: selectedUser.aadhaarBackUrl }}
                                                style={s.docPreviewImg}
                                                resizeMode="contain"
                                            />
                                            <View style={s.zoomHintBadge}>
                                                <ZoomIn color="#fff" size={12} />
                                                <Text style={s.zoomHintText}>Tap to Zoom</Text>
                                            </View>
                                        </TouchableOpacity>
                                    </>
                                ) : null}

                                {/* Payment Screenshot Preview with Tap to Zoom */}
                                {selectedUser.paymentScreenshotUrl ? (
                                    <>
                                        <Text style={[s.modalSectionLabel, { color: theme.textMain, marginTop: 14 }]}>
                                            Payment Receipt / Screenshot (Tap to zoom)
                                        </Text>
                                        <TouchableOpacity
                                            activeOpacity={0.85}
                                            onPress={() => setPreviewImage({
                                                url: selectedUser.paymentScreenshotUrl!,
                                                title: `${selectedUser.name} - Payment Screenshot`
                                            })}
                                            style={[s.imagePreviewWrap, { borderColor: theme.cardBorder }]}
                                        >
                                            <Image
                                                source={{ uri: selectedUser.paymentScreenshotUrl }}
                                                style={s.docPreviewImg}
                                                resizeMode="contain"
                                            />
                                            <View style={s.zoomHintBadge}>
                                                <ZoomIn color="#fff" size={12} />
                                                <Text style={s.zoomHintText}>Tap to Zoom</Text>
                                            </View>
                                        </TouchableOpacity>
                                    </>
                                ) : null}
                            </ScrollView>

                            {/* Modal Actions */}
                            <View style={[s.modalFooter, { borderTopColor: theme.cardBorder }]}>
                                {/* Row 1: Decision Action Buttons */}
                                {canPerformKycAction && (() => {
                                    const modalStatus = getUserStatus(selectedUser);
                                    const isApp = modalStatus === 'approved';
                                    const isRej = modalStatus === 'rejected';

                                    if (isApp) {
                                        return (
                                            <View style={s.modalBtnRow}>
                                                <TouchableOpacity
                                                    style={[s.modalDeclineBtn, { flex: 1 }]}
                                                    onPress={() => openRejectModal(selectedUser)}
                                                    disabled={processingId === selectedUser.id || terminating}
                                                >
                                                    <X color="#ef4444" size={15} />
                                                    <Text style={s.modalDeclineText}>
                                                        {tr('सत्यापन हटाएं (कारण आवश्यक)', 'منسوخ کریں', 'Revoke Approval (Reason Required)')}
                                                    </Text>
                                                </TouchableOpacity>
                                            </View>
                                        );
                                    }

                                    if (isRej) {
                                        return (
                                            <View style={s.modalBtnRow}>
                                                <TouchableOpacity
                                                    style={[s.modalDeclineBtn, { flex: 1 }]}
                                                    onPress={() => openRejectModal(selectedUser)}
                                                    disabled={processingId === selectedUser.id || terminating}
                                                >
                                                    <Text style={s.modalDeclineText}>{tr('कारण संपादित करें', 'وجہ تبدیل کریں', 'Edit Reason')}</Text>
                                                </TouchableOpacity>

                                                <TouchableOpacity
                                                    style={[s.modalApproveBtn, { flex: 1.3 }]}
                                                    onPress={() => handleApprove(selectedUser)}
                                                    disabled={processingId === selectedUser.id || terminating}
                                                >
                                                    {processingId === selectedUser.id && processingAction === 'approve' ? (
                                                        <ActivityIndicator color="#fff" size="small" />
                                                    ) : (
                                                        <>
                                                            <Check color="#fff" size={16} />
                                                            <Text style={s.modalApproveText}>{tr('पुनः स्वीकृत करें', 'دوبارہ منظور کریں', 'Re-Approve')}</Text>
                                                        </>
                                                    )}
                                                </TouchableOpacity>
                                            </View>
                                        );
                                    }

                                    return (
                                        <View style={s.modalBtnRow}>
                                            <TouchableOpacity
                                                style={[s.modalDeclineBtn, { flex: 1 }]}
                                                onPress={() => openRejectModal(selectedUser)}
                                                disabled={processingId === selectedUser.id || terminating}
                                            >
                                                <X color="#ef4444" size={15} />
                                                <Text style={s.modalDeclineText}>{t('btn.reject', 'Reject')}</Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={[s.modalApproveBtn, { flex: 1.3 }]}
                                                onPress={() => handleApprove(selectedUser)}
                                                disabled={processingId === selectedUser.id || terminating}
                                            >
                                                {processingId === selectedUser.id && processingAction === 'approve' ? (
                                                    <ActivityIndicator color="#fff" size="small" />
                                                ) : (
                                                    <>
                                                        <Check color="#fff" size={16} />
                                                        <Text style={s.modalApproveText}>{t('btn.approve', 'Approve KYC')}</Text>
                                                    </>
                                                )}
                                            </TouchableOpacity>
                                        </View>
                                    );
                                })()}

                                {/* Row 2: Close and Terminate */}
                                <View style={s.modalSecondaryRow}>
                                    <TouchableOpacity
                                        style={[s.modalCloseActionBtn, { backgroundColor: theme.chipIdle, borderColor: theme.cardBorder }]}
                                        onPress={() => setSelectedUser(null)}
                                    >
                                        <Text style={[s.modalCloseActionText, { color: theme.textMain }]}>{t('btn.close', 'Close')}</Text>
                                    </TouchableOpacity>

                                    {canPerformKycAction && (
                                        <TouchableOpacity
                                            style={s.modalTerminateBtn}
                                            onPress={() => openTerminateModal(selectedUser)}
                                            disabled={terminating}
                                        >
                                            <Trash2 color="#ef4444" size={13} />
                                            <Text style={s.modalTerminateText}>{tr('खाता समाप्त करें', 'اکاؤنٹ ختم کریں', 'Terminate Account')}</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            {/* Female Family Member KYC Detail Modal */}
            {selectedFemaleMember && (
                <Modal
                    visible={!!selectedFemaleMember}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setSelectedFemaleMember(null)}
                >
                    <View style={[s.modalBackdrop, { backgroundColor: theme.modalBg }]}>
                        <View style={[s.modalCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                            {/* Modal Header */}
                            <View style={[s.modalHeader, { borderBottomColor: theme.cardBorder }]}>
                                <View>
                                    <Text style={[s.modalTitle, { color: theme.textMain }]}>
                                        {tr('महिला सदस्य विवरण', 'خاتون رکن کی تفصیلات', 'Female Member Details')}
                                    </Text>
                                    <Text style={[s.modalSubTitle, { color: theme.textSub }]}>
                                        {tr('महिला परिवार सदस्य KYC विवरण', 'خاتون خاندانی رکن KYC تفصیلات', 'Female family member verification details')}
                                    </Text>
                                </View>
                                <TouchableOpacity
                                    style={[s.modalCloseBtn, { backgroundColor: theme.chipIdle }]}
                                    onPress={() => setSelectedFemaleMember(null)}
                                >
                                    <X color={theme.textSub} size={18} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView style={s.modalBody} showsVerticalScrollIndicator={false}>
                                {/* Identity Header */}
                                <View style={s.modalProfileRow}>
                                    {selectedFemaleMember.photo_url ? (
                                        <Image source={{ uri: selectedFemaleMember.photo_url }} style={s.modalAvatar} />
                                    ) : (
                                        <View style={[s.avatarFallback, { backgroundColor: '#fce7f3' }]}>
                                            <Heart color="#ec4899" size={20} fill="#ec4899" />
                                        </View>
                                    )}
                                    <View style={{ flex: 1 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                            <Text style={[s.modalUserName, { color: theme.textMain }]}>
                                                {selectedFemaleMember.name}
                                            </Text>
                                            <View style={{ backgroundColor: '#fce7f3', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#db2777' }}>
                                                    {selectedFemaleMember.relation}
                                                </Text>
                                            </View>
                                        </View>
                                        <Text style={[s.modalUserMeta, { color: theme.textSub }]}>
                                            ID: {selectedFemaleMember.id.slice(0, 8)}
                                        </Text>
                                    </View>
                                </View>

                                {/* Status & Details */}
                                {(() => {
                                    const isApproved = selectedFemaleMember.status === 'approved';
                                    const isRejected = selectedFemaleMember.status === 'rejected';
                                    const primaryUser = usersMap.get(selectedFemaleMember.user_id);
                                    const monthlyOpted =
                                        selectedFemaleMember.monthly_payment === 'yes' ||
                                        selectedFemaleMember.monthly_payment === 'true';

                                    return (
                                        <>
                                            <View style={{ marginBottom: 14 }}>
                                                <View
                                                    style={[
                                                        s.badgeWrap,
                                                        {
                                                            alignSelf: 'flex-start',
                                                            backgroundColor: isApproved
                                                                ? '#10b98120'
                                                                : isRejected
                                                                    ? '#ef444420'
                                                                    : '#f59e0b20',
                                                        },
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            s.userKycBadgeText,
                                                            { color: isApproved ? '#10b981' : isRejected ? '#ef4444' : '#f59e0b' },
                                                        ]}
                                                    >
                                                        {isApproved
                                                            ? 'STATUS: APPROVED'
                                                            : isRejected
                                                                ? 'STATUS: REJECTED'
                                                                : 'STATUS: PENDING KYC'}
                                                    </Text>
                                                </View>

                                                {isRejected && selectedFemaleMember.rejection_reason ? (
                                                    <View style={[s.rejectReasonBox, { marginTop: 8 }]}>
                                                        <AlertCircle color="#ef4444" size={14} style={{ marginTop: 1 }} />
                                                        <View style={{ flex: 1 }}>
                                                            <Text style={s.rejectReasonLabel}>Rejection Reason:</Text>
                                                            <Text style={s.rejectReasonText}>{selectedFemaleMember.rejection_reason}</Text>
                                                        </View>
                                                    </View>
                                                ) : null}
                                            </View>

                                            {/* Linked Primary Member */}
                                            {primaryUser && (
                                                <View style={[s.modalInfoBox, { backgroundColor: isDark ? '#131d2e' : '#f8fafc', borderColor: theme.cardBorder, marginBottom: 12 }]}>
                                                    <Text style={[s.modalSectionLabel, { color: theme.textSub, marginBottom: 6 }]}>
                                                        {tr('मुख्य सदस्य (Primary Member)', 'بنیادی رکن (Primary Member)', 'LINKED PRIMARY MEMBER')}
                                                    </Text>
                                                    <View style={s.modalInfoItem}>
                                                        <UserIcon color="#10b981" size={14} />
                                                        <Text style={[s.modalInfoText, { color: theme.textMain, fontWeight: '700' }]}>
                                                            {primaryUser.name} ({primaryUser.membershipId || primaryUser.phone})
                                                        </Text>
                                                    </View>
                                                    {primaryUser.district ? (
                                                        <View style={s.modalInfoItem}>
                                                            <MapPin color="#10b981" size={14} />
                                                            <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                                {primaryUser.district}{primaryUser.state ? `, ${primaryUser.state}` : ''}
                                                            </Text>
                                                        </View>
                                                    ) : null}
                                                </View>
                                            )}

                                            {/* Personal & Payment Info */}
                                            <View style={[s.modalInfoBox, { backgroundColor: isDark ? '#131d2e' : '#f8fafc', borderColor: theme.cardBorder }]}>
                                                <View style={s.modalInfoItem}>
                                                    <Phone color="#10b981" size={14} />
                                                    <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                        {selectedFemaleMember.phone || tr('फ़ोन उपलब्ध नहीं', 'فون دستیاب نہیں', 'No phone provided')}
                                                    </Text>
                                                </View>
                                                <View style={s.modalInfoItem}>
                                                    <ShieldCheck color="#10b981" size={14} />
                                                    <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                        {tr('आधार:', 'آدھار:', 'Aadhaar:')} {selectedFemaleMember.aadhaar_number || '—'}
                                                    </Text>
                                                </View>
                                                <View style={s.modalInfoItem}>
                                                    <Clock color="#10b981" size={14} />
                                                    <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                        {tr('आयु / जन्म तिथि:', 'عمر / تاریخ پیدائش:', 'Age / DOB:')}{' '}
                                                        {selectedFemaleMember.age ? `${selectedFemaleMember.age} yrs` : '—'}
                                                        {selectedFemaleMember.date_of_birth ? ` (${selectedFemaleMember.date_of_birth})` : ''}
                                                    </Text>
                                                </View>
                                                <View style={s.modalInfoItem}>
                                                    <CreditCard color="#10b981" size={14} />
                                                    <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                        {tr('पंजीकरण शुल्क:', 'فیس:', 'Fee:')} ₹{selectedFemaleMember.fee_amount || 50} ({selectedFemaleMember.payment_method || 'UPI'})
                                                        {selectedFemaleMember.payment_utr ? ` • UTR: ${selectedFemaleMember.payment_utr}` : ''}
                                                    </Text>
                                                </View>
                                                <View style={s.modalInfoItem}>
                                                    <Heart color="#ec4899" size={14} />
                                                    <Text style={[s.modalInfoText, { color: theme.textMain }]}>
                                                        {tr('मासिक शुल्क:', 'ماہانہ فیس:', 'Monthly Fee:')}{' '}
                                                        {monthlyOpted ? `₹${selectedFemaleMember.monthly_payment_amount || 50}/mo` : tr('निष्क्रिय', 'غیر فعال', 'Not Opted')}
                                                    </Text>
                                                </View>
                                                {selectedFemaleMember.address ? (
                                                    <View style={s.modalInfoItem}>
                                                        <MapPin color="#10b981" size={14} />
                                                        <Text style={[s.modalInfoText, { color: theme.textSub }]}>
                                                            {tr('पता:', 'پتہ:', 'Address:')} {selectedFemaleMember.address}
                                                        </Text>
                                                    </View>
                                                ) : null}
                                            </View>

                                            {/* Documents */}
                                            <Text style={[s.modalSectionLabel, { color: theme.textMain, marginTop: 14 }]}>
                                                {tr('भुगतान रसीद (ज़ूम करने के लिए टैप करें)', 'ادائیگی کی رسید', 'Payment Receipt / Screenshot (Tap to zoom)')}
                                            </Text>
                                            {selectedFemaleMember.payment_screenshot_url ? (
                                                <TouchableOpacity
                                                    activeOpacity={0.85}
                                                    onPress={() =>
                                                        setPreviewImage({
                                                            url: selectedFemaleMember.payment_screenshot_url!,
                                                            title: `${selectedFemaleMember.name} - Payment Screenshot`,
                                                        })
                                                    }
                                                    style={[s.imagePreviewWrap, { borderColor: theme.cardBorder }]}
                                                >
                                                    <Image source={{ uri: selectedFemaleMember.payment_screenshot_url }} style={s.docPreviewImg} resizeMode="contain" />
                                                    <View style={s.zoomHintBadge}>
                                                        <ZoomIn color="#fff" size={12} />
                                                        <Text style={s.zoomHintText}>Tap to Zoom</Text>
                                                    </View>
                                                </TouchableOpacity>
                                            ) : (
                                                <View style={[s.noDocBox, { backgroundColor: isDark ? '#131d2e' : '#f8fafc', borderColor: theme.cardBorder }]}>
                                                    <FileText color={theme.textSub} size={28} />
                                                    <Text style={[s.noDocText, { color: theme.textSub }]}>
                                                        {tr('रसीद अपलोड नहीं है', 'رسید اپ لوڈ نہیں ہے', 'No payment screenshot attached')}
                                                    </Text>
                                                </View>
                                            )}

                                            {selectedFemaleMember.aadhaar_front_url ? (
                                                <>
                                                    <Text style={[s.modalSectionLabel, { color: theme.textMain, marginTop: 14 }]}>
                                                        {tr('आधार कार्ड (आगे)', 'آدھار کارڈ (سامنے)', 'Aadhaar Front Side (Tap to zoom)')}
                                                    </Text>
                                                    <TouchableOpacity
                                                        activeOpacity={0.85}
                                                        onPress={() =>
                                                            setPreviewImage({
                                                                url: selectedFemaleMember.aadhaar_front_url!,
                                                                title: `${selectedFemaleMember.name} - Aadhaar Front`,
                                                            })
                                                        }
                                                        style={[s.imagePreviewWrap, { borderColor: theme.cardBorder }]}
                                                    >
                                                        <Image source={{ uri: selectedFemaleMember.aadhaar_front_url }} style={s.docPreviewImg} resizeMode="contain" />
                                                        <View style={s.zoomHintBadge}>
                                                            <ZoomIn color="#fff" size={12} />
                                                            <Text style={s.zoomHintText}>Tap to Zoom</Text>
                                                        </View>
                                                    </TouchableOpacity>
                                                </>
                                            ) : null}

                                            {selectedFemaleMember.aadhaar_back_url ? (
                                                <>
                                                    <Text style={[s.modalSectionLabel, { color: theme.textMain, marginTop: 14 }]}>
                                                        {tr('आधार कार्ड (पीछे)', 'آدھار کارڈ (پیچھے)', 'Aadhaar Back Side (Tap to zoom)')}
                                                    </Text>
                                                    <TouchableOpacity
                                                        activeOpacity={0.85}
                                                        onPress={() =>
                                                            setPreviewImage({
                                                                url: selectedFemaleMember.aadhaar_back_url!,
                                                                title: `${selectedFemaleMember.name} - Aadhaar Back`,
                                                            })
                                                        }
                                                        style={[s.imagePreviewWrap, { borderColor: theme.cardBorder }]}
                                                    >
                                                        <Image source={{ uri: selectedFemaleMember.aadhaar_back_url }} style={s.docPreviewImg} resizeMode="contain" />
                                                        <View style={s.zoomHintBadge}>
                                                            <ZoomIn color="#fff" size={12} />
                                                            <Text style={s.zoomHintText}>Tap to Zoom</Text>
                                                        </View>
                                                    </TouchableOpacity>
                                                </>
                                            ) : null}
                                        </>
                                    );
                                })()}
                            </ScrollView>

                            {/* Modal Footer */}
                            <View style={[s.modalFooter, { borderTopColor: theme.cardBorder }]}>
                                {canPerformKycAction && (
                                    <View style={s.modalBtnRow}>
                                        {(!selectedFemaleMember.status || selectedFemaleMember.status === 'pending' || selectedFemaleMember.status === 'approved') && (
                                            <TouchableOpacity
                                                style={[s.modalDeclineBtn, { flex: 1 }]}
                                                onPress={() => openRejectFemaleModal(selectedFemaleMember)}
                                                disabled={femaleProcessingId === selectedFemaleMember.id}
                                            >
                                                <X color="#ef4444" size={15} />
                                                <Text style={s.modalDeclineText}>
                                                    {selectedFemaleMember.status === 'approved'
                                                        ? tr('सत्यापन हटाएं', 'منسوخ کریں', 'Revoke')
                                                        : t('btn.reject', 'Reject')}
                                                </Text>
                                            </TouchableOpacity>
                                        )}

                                        {(!selectedFemaleMember.status || selectedFemaleMember.status === 'pending' || selectedFemaleMember.status === 'rejected') && (
                                            <TouchableOpacity
                                                style={[s.modalApproveBtn, { flex: 1.4 }]}
                                                onPress={() => handleApproveFemaleMember(selectedFemaleMember)}
                                                disabled={femaleProcessingId === selectedFemaleMember.id}
                                            >
                                                {femaleProcessingId === selectedFemaleMember.id && femaleProcessingAction === 'approve' ? (
                                                    <ActivityIndicator color="#fff" size="small" />
                                                ) : (
                                                    <>
                                                        <Check color="#fff" size={16} />
                                                        <Text style={s.modalApproveText}>
                                                            {tr('स्वीकृत करें', 'منظور کریں', 'Approve')}
                                                        </Text>
                                                    </>
                                                )}
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                )}

                                <View style={s.modalSecondaryRow}>
                                    <TouchableOpacity
                                        style={[s.modalCloseActionBtn, { backgroundColor: theme.chipIdle, borderColor: theme.cardBorder, flex: 1 }]}
                                        onPress={() => setSelectedFemaleMember(null)}
                                    >
                                        <Text style={[s.modalCloseActionText, { color: theme.textMain }]}>
                                            {t('btn.close', 'Close')}
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            {/* Mandatory Rejection Reason Dialog */}
            {rejectModalUser && (
                <Modal
                    visible={!!rejectModalUser}
                    transparent
                    animationType="fade"
                    onRequestClose={() => {
                        if (!processingId) setRejectModalUser(null);
                    }}
                >
                    <View style={[s.modalBackdrop, { backgroundColor: theme.modalBg, justifyContent: 'center', padding: 20 }]}>
                        <View style={[s.rejectModalCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                            <View style={s.rejectModalHeader}>
                                <View style={s.rejectIconCircle}>
                                    <XCircle color="#ef4444" size={22} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[s.modalTitle, { color: theme.textMain }]}>
                                        {t('admin.reject_modal_title', 'Reason for KYC Rejection')}
                                    </Text>
                                    <Text style={[s.modalSubTitle, { color: theme.textSub }]} numberOfLines={1}>
                                        {rejectModalUser.name} ({rejectModalUser.phone || rejectModalUser.id.slice(0, 8)})
                                    </Text>
                                </View>
                            </View>

                            <Text style={[s.rejectSuggestLabel, { color: theme.textSub }]}>
                                {t('admin.select_quick_reason', 'Select quick reason or write below:')}
                            </Text>

                            {/* Suggestion Chips */}
                            <View style={s.suggestChipsRow}>
                                {[
                                    'Aadhaar document is blurred / unreadable',
                                    'Name does not match Aadhaar details',
                                    'Invalid or duplicate Aadhaar number',
                                    'Address mismatch in uploaded proof',
                                    'Profile photo not clear',
                                ].map(reason => (
                                    <TouchableOpacity
                                        key={reason}
                                        style={[
                                            s.suggestChip,
                                            {
                                                backgroundColor:
                                                    rejectionReasonInput === reason
                                                        ? (isDark ? '#451a1a' : '#fef2f2')
                                                        : theme.chipIdle,
                                                borderColor:
                                                    rejectionReasonInput === reason
                                                        ? '#ef4444'
                                                        : theme.cardBorder,
                                            },
                                        ]}
                                        onPress={() => {
                                            setRejectionReasonInput(reason);
                                            setRejectionReasonError('');
                                        }}
                                    >
                                        <Text
                                            style={[
                                                s.suggestChipText,
                                                {
                                                    color:
                                                        rejectionReasonInput === reason
                                                            ? '#ef4444'
                                                            : theme.textSub,
                                                },
                                            ]}
                                        >
                                            {reason}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <TextInput
                                style={[
                                    s.rejectionInput,
                                    {
                                        backgroundColor: isDark ? '#131d2e' : '#f8fafc',
                                        borderColor: rejectionReasonError ? '#ef4444' : theme.cardBorder,
                                        color: theme.textMain,
                                    },
                                ]}
                                placeholder="Please specify why KYC is being rejected (Mandatory)..."
                                placeholderTextColor="#94a3b8"
                                multiline
                                numberOfLines={3}
                                textAlignVertical="top"
                                value={rejectionReasonInput}
                                onChangeText={text => {
                                    setRejectionReasonInput(text);
                                    if (text.trim()) setRejectionReasonError('');
                                }}
                            />

                            {rejectionReasonError ? (
                                <Text style={s.rejectionErrorText}>{rejectionReasonError}</Text>
                            ) : null}

                            <View style={s.rejectModalBtnRow}>
                                <TouchableOpacity
                                    style={[s.rejectCancelBtn, { backgroundColor: theme.chipIdle }]}
                                    onPress={() => {
                                        if (!processingId) setRejectModalUser(null);
                                    }}
                                    disabled={!!processingId}
                                >
                                    <Text style={[s.rejectCancelBtnText, { color: theme.textMain }]}>
                                        {t('btn.cancel', 'Cancel')}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={s.rejectConfirmBtn}
                                    onPress={handleConfirmReject}
                                    disabled={processingId === rejectModalUser.id}
                                >
                                    {processingId === rejectModalUser.id ? (
                                        <ActivityIndicator color="#fff" size="small" />
                                    ) : (
                                        <Text style={s.rejectConfirmBtnText}>
                                            {t('btn.confirm_reject', 'Confirm Rejection')}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            {/* Female Member Rejection Reason Dialog */}
            {rejectModalFemaleMember && (
                <Modal
                    visible={!!rejectModalFemaleMember}
                    transparent
                    animationType="fade"
                    onRequestClose={() => {
                        if (!femaleProcessingId) setRejectModalFemaleMember(null);
                    }}
                >
                    <View style={[s.modalBackdrop, { backgroundColor: theme.modalBg, justifyContent: 'center', padding: 20 }]}>
                        <View style={[s.rejectModalCard, { backgroundColor: theme.cardBg, borderColor: theme.cardBorder }]}>
                            <View style={s.rejectModalHeader}>
                                <View style={s.rejectIconCircle}>
                                    <XCircle color="#ef4444" size={22} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[s.modalTitle, { color: theme.textMain }]}>
                                        {tr('महिला सदस्य अस्वीकृति कारण', 'خواتین رکن مسترد کرنے کی وجہ', 'Reason for Female Member Rejection')}
                                    </Text>
                                    <Text style={[s.modalSubTitle, { color: theme.textSub }]} numberOfLines={1}>
                                        {rejectModalFemaleMember.name} ({rejectModalFemaleMember.relation})
                                    </Text>
                                </View>
                            </View>

                            <Text style={[s.rejectSuggestLabel, { color: theme.textSub }]}>
                                {t('admin.select_quick_reason', 'Select quick reason or write below:')}
                            </Text>

                            {/* Suggestion Chips */}
                            <View style={s.suggestChipsRow}>
                                {[
                                    'Invalid UTR Number / Payment not received',
                                    'Payment receipt screenshot unclear',
                                    'Incorrect or mismatched Aadhaar details',
                                    'Age or relation criteria not met',
                                ].map(reason => (
                                    <TouchableOpacity
                                        key={reason}
                                        style={[
                                            s.suggestChip,
                                            {
                                                backgroundColor:
                                                    rejectionReasonInput === reason
                                                        ? (isDark ? '#451a1a' : '#fef2f2')
                                                        : theme.chipIdle,
                                                borderColor:
                                                    rejectionReasonInput === reason
                                                        ? '#ef4444'
                                                        : theme.cardBorder,
                                            },
                                        ]}
                                        onPress={() => {
                                            setRejectionReasonInput(reason);
                                            setRejectionReasonError('');
                                        }}
                                    >
                                        <Text
                                            style={[
                                                s.suggestChipText,
                                                {
                                                    color:
                                                        rejectionReasonInput === reason
                                                            ? '#ef4444'
                                                            : theme.textSub,
                                                },
                                            ]}
                                        >
                                            {reason}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <TextInput
                                style={[
                                    s.rejectionInput,
                                    {
                                        backgroundColor: isDark ? '#131d2e' : '#f8fafc',
                                        borderColor: rejectionReasonError ? '#ef4444' : theme.cardBorder,
                                        color: theme.textMain,
                                    },
                                ]}
                                placeholder={tr('अस्वीकृति का कारण दर्ज करें (अनिवार्य)...', 'مسترد کرنے کی وجہ درج کریں (لازمی)...', 'Please specify why enrollment is rejected (Mandatory)...')}
                                placeholderTextColor="#94a3b8"
                                multiline
                                numberOfLines={3}
                                textAlignVertical="top"
                                value={rejectionReasonInput}
                                onChangeText={text => {
                                    setRejectionReasonInput(text);
                                    if (text.trim()) setRejectionReasonError('');
                                }}
                            />

                            {rejectionReasonError ? (
                                <Text style={s.rejectionErrorText}>{rejectionReasonError}</Text>
                            ) : null}

                            <View style={s.rejectModalBtnRow}>
                                <TouchableOpacity
                                    style={[s.rejectCancelBtn, { backgroundColor: theme.chipIdle }]}
                                    onPress={() => {
                                        if (!femaleProcessingId) setRejectModalFemaleMember(null);
                                    }}
                                    disabled={!!femaleProcessingId}
                                >
                                    <Text style={[s.rejectCancelBtnText, { color: theme.textMain }]}>
                                        {t('btn.cancel', 'Cancel')}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={s.rejectConfirmBtn}
                                    onPress={handleConfirmRejectFemaleMember}
                                    disabled={femaleProcessingId === rejectModalFemaleMember.id}
                                >
                                    {femaleProcessingId === rejectModalFemaleMember.id ? (
                                        <ActivityIndicator color="#fff" size="small" />
                                    ) : (
                                        <Text style={s.rejectConfirmBtnText}>
                                            {t('btn.confirm_reject', 'Confirm Rejection')}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            {/* Account Termination Confirmation Modal */}
            {terminateModalUser && (
                <Modal
                    visible={!!terminateModalUser}
                    transparent
                    animationType="fade"
                    onRequestClose={() => {
                        if (!terminating) setTerminateModalUser(null);
                    }}
                >
                    <View style={[s.modalBackdrop, { backgroundColor: theme.modalBg, justifyContent: 'center', padding: 20 }]}>
                        <View style={[s.rejectModalCard, { backgroundColor: theme.cardBg, borderColor: '#f43f5e50' }]}>
                            <View style={s.rejectModalHeader}>
                                <View style={[s.rejectIconCircle, { backgroundColor: '#ef444420' }]}>
                                    <UserX color="#ef4444" size={22} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={[s.modalTitle, { color: '#ef4444' }]}>
                                        {tr('खाता समाप्त करें', 'اکاؤنٹ ختم کریں', 'Terminate Member Account')}
                                    </Text>
                                    <Text style={[s.modalSubTitle, { color: theme.textSub }]} numberOfLines={1}>
                                        {terminateModalUser.name} ({terminateModalUser.phone || terminateModalUser.id.slice(0, 8)})
                                    </Text>
                                </View>
                            </View>

                            <View style={{ backgroundColor: '#fef3c730', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#f59e0b40', marginBottom: 12 }}>
                                <Text style={{ fontSize: 11, color: '#d97706', lineHeight: 16 }}>
                                    {tr(
                                        '⚠️ इस खाते को समाप्त करने पर इसका डेटा डेटाबेस से स्थायी रूप से हटा दिया जाएगा। सदस्य कारण सहित ईमेल प्राप्त करेगा और पुनः नया पंजीकरण कर सकेगा।',
                                        '⚠️ اس اکاؤنٹ کو ختم کرنے سے اس کا ڈیٹا ہمیشہ کے لیے حذف کر دیا جائے گا۔ صارف دوبارہ رجسٹر کر سکے گا۔',
                                        '⚠️ Terminating will permanently delete this account from the database. The member will receive a notice email and can register a fresh account.'
                                    )}
                                </Text>
                            </View>

                            <Text style={[s.rejectSuggestLabel, { color: theme.textSub }]}>
                                {tr('त्वरित कारण चुनें या नीचे लिखें:', 'وجہ منتخب کریں:', 'Select quick reason or write below:')}
                            </Text>

                            {/* Suggestion Chips */}
                            <View style={s.suggestChipsRow}>
                                {[
                                    'Invalid / blurred Aadhaar documents',
                                    'Duplicate registration account',
                                    'Incorrect or mismatched member details',
                                    'Requested fresh registration by member',
                                ].map(reason => (
                                    <TouchableOpacity
                                        key={reason}
                                        style={[
                                            s.suggestChip,
                                            {
                                                backgroundColor:
                                                    terminationReasonInput === reason
                                                        ? (isDark ? '#451a1a' : '#fef2f2')
                                                        : theme.chipIdle,
                                                borderColor:
                                                    terminationReasonInput === reason
                                                        ? '#ef4444'
                                                        : theme.cardBorder,
                                            },
                                        ]}
                                        onPress={() => {
                                            setTerminationReasonInput(reason);
                                            setTerminationReasonError('');
                                        }}
                                    >
                                        <Text
                                            style={[
                                                s.suggestChipText,
                                                {
                                                    color:
                                                        terminationReasonInput === reason
                                                            ? '#ef4444'
                                                            : theme.textSub,
                                                },
                                            ]}
                                        >
                                            {reason}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            <TextInput
                                style={[
                                    s.rejectionInput,
                                    {
                                        backgroundColor: isDark ? '#131d2e' : '#f8fafc',
                                        borderColor: terminationReasonError ? '#ef4444' : theme.cardBorder,
                                        color: theme.textMain,
                                    },
                                ]}
                                placeholder={tr('समाप्त करने का कारण (अनिवार्य)...', 'ختم کرنے کی وجہ (لازمی)...', 'Reason for terminating this account (Mandatory)...')}
                                placeholderTextColor="#94a3b8"
                                multiline
                                numberOfLines={3}
                                textAlignVertical="top"
                                value={terminationReasonInput}
                                onChangeText={text => {
                                    setTerminationReasonInput(text);
                                    if (text.trim()) setTerminationReasonError('');
                                }}
                            />

                            {terminationReasonError ? (
                                <Text style={s.rejectionErrorText}>{terminationReasonError}</Text>
                            ) : null}

                            <View style={s.rejectModalBtnRow}>
                                <TouchableOpacity
                                    style={[s.rejectCancelBtn, { backgroundColor: theme.chipIdle }]}
                                    onPress={() => {
                                        if (!terminating) setTerminateModalUser(null);
                                    }}
                                    disabled={terminating}
                                >
                                    <Text style={[s.rejectCancelBtnText, { color: theme.textMain }]}>
                                        {t('btn.cancel', 'Cancel')}
                                    </Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[s.rejectConfirmBtn, { backgroundColor: '#ef4444' }]}
                                    onPress={handleConfirmTerminate}
                                    disabled={terminating}
                                >
                                    {terminating ? (
                                        <ActivityIndicator color="#fff" size="small" />
                                    ) : (
                                        <Text style={s.rejectConfirmBtnText}>
                                            {tr('खाता हटाएं', 'اکاؤنٹ حذف کریں', 'Terminate & Delete')}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </View>
                </Modal>
            )}

            {/* Image Zoom Preview Modal */}
            {previewImage && (
                <Modal
                    visible={!!previewImage}
                    transparent
                    animationType="fade"
                    onRequestClose={() => setPreviewImage(null)}
                >
                    <View style={s.imageZoomBackdrop}>
                        <View style={s.imageZoomHeader}>
                            <Text style={s.imageZoomTitle} numberOfLines={1}>{previewImage.title}</Text>
                            <TouchableOpacity onPress={() => setPreviewImage(null)} style={s.imageZoomCloseBtn}>
                                <X color="#fff" size={20} />
                            </TouchableOpacity>
                        </View>
                        <Image
                            source={{ uri: previewImage.url }}
                            style={s.imageZoomImage}
                            resizeMode="contain"
                        />
                    </View>
                </Modal>
            )}
        </View>
    );
}

const s = StyleSheet.create({
    screen: { flex: 1 },
    centerLoading: {
        justifyContent: 'center',
        alignItems: 'center',
        gap: 12,
    },
    loadingText: {
        fontSize: 13,
        fontWeight: '600',
    },
    scrollContent: {
        padding: 16,
        paddingBottom: 40,
    },
    headerWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 16,
    },
    headerIconBox: {
        width: 44,
        height: 44,
        borderRadius: 12,
        backgroundColor: '#8b5cf620',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        fontSize: 17,
        fontWeight: '700',
    },
    headerSub: {
        fontSize: 12,
        marginTop: 1,
    },
    refreshBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    statsRow: {
        flexDirection: 'row',
        gap: 10,
        marginBottom: 14,
    },
    statCard: {
        flex: 1,
        padding: 12,
        borderRadius: 14,
    },
    statCount: {
        color: '#fff',
        fontSize: 20,
        fontWeight: '800',
        marginTop: 6,
    },
    statLabel: {
        color: 'rgba(255,255,255,0.85)',
        fontSize: 11,
        fontWeight: '600',
        marginTop: 2,
    },
    filterTabRow: {
        flexDirection: 'row',
        gap: 6,
        marginBottom: 12,
    },
    filterTab: {
        flex: 1,
        paddingVertical: 7,
        paddingHorizontal: 6,
        borderRadius: 10,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    filterTabText: {
        fontSize: 10.5,
        fontWeight: '700',
    },
    searchBarWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 12,
        paddingHorizontal: 12,
        marginBottom: 10,
        height: 42,
    },
    searchInput: {
        flex: 1,
        marginLeft: 8,
        fontSize: 12,
        fontWeight: '500',
        paddingVertical: 0,
    },
    searchClearBtn: {
        padding: 4,
    },
    districtChip: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 10,
        borderWidth: 1,
    },
    districtChipText: {
        fontSize: 11,
        fontWeight: '600',
    },
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    sectionTitle: {
        fontSize: 15,
        fontWeight: '700',
    },
    urgentBadge: {
        backgroundColor: '#ef444420',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    urgentBadgeText: {
        color: '#ef4444',
        fontSize: 11,
        fontWeight: '700',
    },
    emptyCard: {
        padding: 24,
        borderRadius: 20,
        borderWidth: 1,
        borderStyle: 'dashed',
        alignItems: 'center',
        marginBottom: 16,
    },
    emptyIconCircle: {
        width: 56,
        height: 56,
        borderRadius: 28,
        backgroundColor: '#10b98115',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
    },
    emptyTitle: {
        fontSize: 15,
        fontWeight: '700',
        marginBottom: 4,
    },
    emptySub: {
        fontSize: 12,
        textAlign: 'center',
        lineHeight: 18,
    },
    userCard: {
        borderRadius: 18,
        borderWidth: 1,
        padding: 14,
        marginBottom: 12,
    },
    cardTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
    },
    badgeWrap: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
    },
    userKycBadgeText: {
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.5,
    },
    dateRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    dateText: {
        fontSize: 11,
        fontWeight: '500',
    },
    userInfoRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 12,
    },
    userAvatar: {
        width: 48,
        height: 48,
        borderRadius: 14,
    },
    avatarFallback: {
        width: 48,
        height: 48,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarInitial: {
        fontSize: 18,
        fontWeight: '800',
    },
    userName: {
        fontSize: 15,
        fontWeight: '700',
        marginBottom: 2,
    },
    userContact: {
        fontSize: 12,
        fontWeight: '500',
        marginBottom: 2,
    },
    userLocation: {
        fontSize: 11,
        fontWeight: '500',
    },
    attachmentRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginBottom: 10,
    },
    docBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#10b98115',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    docBadgeText: {
        color: '#10b981',
        fontSize: 10.5,
        fontWeight: '700',
    },
    docBadgeMissing: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: '#94a3b815',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },
    docBadgeMissingText: {
        color: '#94a3b8',
        fontSize: 10.5,
        fontWeight: '600',
    },
    utrText: {
        color: '#6366f1',
        fontSize: 10.5,
        fontWeight: '700',
    },
    rejectReasonBox: {
        flexDirection: 'row',
        gap: 6,
        padding: 8,
        borderRadius: 8,
        backgroundColor: '#ef444415',
        marginBottom: 10,
    },
    rejectReasonLabel: {
        color: '#ef4444',
        fontSize: 10.5,
        fontWeight: '700',
    },
    rejectReasonText: {
        color: '#ef4444',
        fontSize: 11,
        fontWeight: '500',
        marginTop: 1,
    },
    cardActionsContainer: {
        paddingTop: 12,
        borderTopWidth: 1,
        gap: 8,
    },
    cardActionsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    viewDetailsBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 8,
        borderRadius: 10,
        borderWidth: 1,
    },
    viewDetailsText: {
        fontSize: 11.5,
        fontWeight: '700',
    },
    terminateBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#ef444435',
        backgroundColor: '#ef444412',
    },
    terminateBtnText: {
        color: '#ef4444',
        fontSize: 11.5,
        fontWeight: '700',
    },
    declineBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 9,
        borderRadius: 10,
        backgroundColor: '#ef444415',
        borderWidth: 1,
        borderColor: '#ef444435',
    },
    declineBtnText: {
        color: '#ef4444',
        fontSize: 12,
        fontWeight: '700',
    },
    approveBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 9,
        borderRadius: 10,
        backgroundColor: '#10b981',
        shadowColor: '#10b981',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3,
        elevation: 2,
    },
    approveBtnText: {
        color: '#fff',
        fontSize: 12,
        fontWeight: '700',
    },
    modalBackdrop: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    modalCard: {
        maxHeight: '90%',
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderWidth: 1,
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 16,
        borderBottomWidth: 1,
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: '700',
    },
    modalSubTitle: {
        fontSize: 11,
        marginTop: 2,
    },
    modalCloseBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalBody: {
        padding: 16,
    },
    modalProfileRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 14,
    },
    modalAvatar: {
        width: 52,
        height: 52,
        borderRadius: 16,
    },
    modalUserName: {
        fontSize: 16,
        fontWeight: '700',
    },
    modalUserMeta: {
        fontSize: 11,
        marginTop: 1,
    },
    modalInfoBox: {
        borderRadius: 14,
        borderWidth: 1,
        padding: 12,
        gap: 8,
        marginBottom: 16,
    },
    modalInfoItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    modalInfoText: {
        fontSize: 12,
        fontWeight: '500',
    },
    modalSectionLabel: {
        fontSize: 12,
        fontWeight: '700',
        marginBottom: 8,
    },
    imagePreviewWrap: {
        borderRadius: 12,
        borderWidth: 1,
        overflow: 'hidden',
        position: 'relative',
        height: 180,
        backgroundColor: '#000',
    },
    docPreviewImg: {
        width: '100%',
        height: '100%',
    },
    zoomHintBadge: {
        position: 'absolute',
        bottom: 8,
        right: 8,
        backgroundColor: 'rgba(0,0,0,0.65)',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },
    zoomHintText: {
        color: '#fff',
        fontSize: 10,
        fontWeight: '700',
    },
    noDocBox: {
        borderRadius: 12,
        borderWidth: 1,
        borderStyle: 'dashed',
        padding: 24,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    noDocText: {
        fontSize: 12,
        fontWeight: '500',
    },
    modalFooter: {
        padding: 16,
        borderTopWidth: 1,
        gap: 10,
    },
    modalBtnRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        width: '100%',
    },
    modalSecondaryRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        width: '100%',
    },
    modalCloseActionBtn: {
        flex: 1,
        paddingVertical: 10,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
    },
    modalCloseActionText: {
        fontSize: 12,
        fontWeight: '700',
    },
    modalTerminateBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: '#ef444415',
        borderWidth: 1,
        borderColor: '#ef444435',
    },
    modalTerminateText: {
        color: '#ef4444',
        fontSize: 12,
        fontWeight: '700',
    },
    modalDeclineBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 11,
        borderRadius: 10,
        backgroundColor: '#ef444415',
        borderWidth: 1,
        borderColor: '#ef444435',
    },
    modalDeclineText: {
        color: '#ef4444',
        fontSize: 12.5,
        fontWeight: '700',
    },
    modalApproveBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 11,
        borderRadius: 10,
        backgroundColor: '#10b981',
        shadowColor: '#10b981',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3,
        elevation: 2,
    },
    modalApproveText: {
        color: '#fff',
        fontSize: 12.5,
        fontWeight: '700',
    },
    rejectModalCard: {
        borderRadius: 16,
        borderWidth: 1,
        padding: 16,
        width: '100%',
        maxWidth: 420,
    },
    rejectModalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginBottom: 14,
    },
    rejectIconCircle: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#ef444420',
        alignItems: 'center',
        justifyContent: 'center',
    },
    rejectSuggestLabel: {
        fontSize: 11,
        fontWeight: '600',
        marginBottom: 8,
    },
    suggestChipsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 6,
        marginBottom: 12,
    },
    suggestChip: {
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        borderWidth: 1,
    },
    suggestChipText: {
        fontSize: 11,
        fontWeight: '600',
    },
    rejectionInput: {
        borderRadius: 12,
        borderWidth: 1,
        padding: 12,
        fontSize: 12,
        minHeight: 85,
    },
    rejectionErrorText: {
        color: '#ef4444',
        fontSize: 11,
        fontWeight: '600',
        marginTop: 6,
    },
    rejectModalBtnRow: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 16,
    },
    rejectCancelBtn: {
        flex: 1,
        paddingVertical: 11,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rejectCancelBtnText: {
        fontSize: 12,
        fontWeight: '700',
    },
    rejectConfirmBtn: {
        flex: 1,
        paddingVertical: 11,
        borderRadius: 10,
        backgroundColor: '#ef4444',
        alignItems: 'center',
        justifyContent: 'center',
    },
    rejectConfirmBtnText: {
        color: '#fff',
        fontSize: 12,
        fontWeight: '700',
    },
    imageZoomBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.95)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    imageZoomHeader: {
        position: 'absolute',
        top: Platform.OS === 'ios' ? 50 : 30,
        left: 20,
        right: 20,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        zIndex: 10,
    },
    imageZoomTitle: {
        color: '#fff',
        fontSize: 14,
        fontWeight: '700',
        flex: 1,
        marginRight: 10,
    },
    imageZoomCloseBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: 'rgba(255,255,255,0.2)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    imageZoomImage: {
        width: Dimensions.get('window').width,
        height: Dimensions.get('window').height * 0.75,
    },
    toastContainer: {
        position: 'absolute',
        top: Platform.OS === 'ios' ? 50 : 36,
        left: 16,
        right: 16,
        zIndex: 999,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 12,
        elevation: 6,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 3 },
    },
    toastSuccess: { backgroundColor: '#059669' },
    toastError: { backgroundColor: '#dc2626' },
    toastInfo: { backgroundColor: '#0284c7' },
    toastText: { color: '#fff', fontSize: 13, fontWeight: '700', flex: 1 },
    sectionToggleWrap: {
        flexDirection: 'row',
        borderRadius: 14,
        borderWidth: 1,
        padding: 4,
        marginBottom: 14,
        gap: 6,
    },
    sectionToggleBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 8,
        paddingHorizontal: 8,
        borderRadius: 10,
        gap: 6,
    },
    sectionToggleText: {
        fontSize: 12,
    },
    sectionBadgePending: {
        backgroundColor: '#f59e0b',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 10,
    },
    sectionBadgePendingText: {
        color: '#fff',
        fontSize: 10,
        fontWeight: '800',
    },
    detailGrid: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 12,
        borderWidth: 1,
        paddingVertical: 8,
        paddingHorizontal: 10,
        marginBottom: 10,
    },
    detailGridCol: {
        flex: 1,
        alignItems: 'center',
    },
    detailGridDivider: {
        width: 1,
        height: 24,
        backgroundColor: '#cbd5e140',
    },
    detailGridLabel: {
        fontSize: 10,
        fontWeight: '600',
        marginBottom: 2,
    },
    detailGridVal: {
        fontSize: 12,
        fontWeight: '700',
    },
    femalePaymentBox: {
        padding: 10,
        borderRadius: 12,
        borderWidth: 1,
        marginBottom: 10,
    },
    receiptPreviewBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
        backgroundColor: '#fce7f3',
    },
    receiptPreviewBtnText: {
        fontSize: 11,
        fontWeight: '700',
        color: '#db2777',
    },
    rejectionReasonBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 6,
        padding: 8,
        borderRadius: 8,
        borderWidth: 1,
        marginBottom: 10,
    },
    rejectionReasonText: {
        flex: 1,
        fontSize: 11,
        color: '#ef4444',
        lineHeight: 16,
    },
});
