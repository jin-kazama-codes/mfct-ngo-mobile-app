export type Language = 'hi' | 'ur' | 'en';

export type UserRole =
  | 'super_admin'
  | 'community_admin'
  | 'executive_admin'
  | 'member'
  | 'team_member'
  | 'district_president'
  | 'district_coordinator'
  | 'district_gen_secretary'
  | 'district_secretary'
  | 'district_finance_coord';

export type DistrictRole =
  | 'district_president'
  | 'district_coordinator'
  | 'district_gen_secretary'
  | 'district_secretary'
  | 'district_finance_coord'
  | 'community_admin';

export type DistrictRoleKey = DistrictRole;

export interface DistrictPostDefinition {
  slotNumber: string;
  key: DistrictRoleKey;
  titleEn: string;
  titleHi: string;
  titleUr: string;
  dutyEn: string;
  dutyHi: string;
  dutyUr: string;
  color: string;
}

export type DonationCategory =
  | 'General'
  | 'Sadakah'
  | 'Sadaqah'
  | 'Zakat'
  | 'Fitrah'
  | 'Fitra'
  | 'Medical'
  | 'Education'
  | 'Marriage'
  | 'Janazah'
  | 'Masjid'
  | 'Madarsa'
  | 'Emergency Relief'
  | 'Food'
  | 'Shelter'
  | 'Disability Support'
  | 'Widow Support'
  | 'Orphan Support'
  | 'Community';

export interface User {
  id: string;
  name: string;
  fatherName?: string;
  father_name?: string;
  email?: string;
  phone: string;
  city: string;
  district?: string;
  state: string;
  address?: string;
  houseNo?: string;
  house_no?: string;
  villageTown?: string;
  village_town?: string;
  postOffice?: string;
  post_office?: string;
  block?: string;
  tehsil?: string;
  pincode?: string;
  pin_code?: string;
  role: UserRole;
  districtRole?: DistrictRole | string;
  district_role?: DistrictRole | string;
  avatar: string;
  communityId: string;
  communityName: string;
  membershipId: string;
  membershipFee?: number;
  status: 'pending' | 'approved' | 'reject' | 'rejected';
  rejectionReason?: string;
  rejection_reason?: string;
  isVerified?: boolean;
  joinDate: string;
  passwordHash?: string;
  password?: string;
  documentUrl?: string;
  aadhaarFrontUrl?: string;
  aadhaarBackUrl?: string;
  paymentMethod?: string;
  paymentUtr?: string;
  paymentScreenshotUrl?: string;
  familiesHelped?: number;
  religion?: 'Hindu' | 'Muslim' | 'Sikh' | 'Christian' | string;
  isMalikENisab?: boolean;
  is_malik_e_nisab?: boolean;
  helpType?: 'Zakat' | 'Sadaka' | 'Fitra' | 'Other' | string;
  help_type?: string;
  helpDetails?: string;
  help_details?: string;
  monthlyPayment?: 'yes' | 'no' | boolean | string;
  monthly_payment?: 'yes' | 'no' | boolean | string;
  monthlyPaymentDate?: string;
  monthly_payment_date?: string;
  monthlyPaymentAmount?: number;
  monthly_payment_amount?: number;
  razorpaySubscriptionId?: string;
  razorpay_subscription_id?: string;
  razorpayPlanId?: string;
  razorpay_plan_id?: string;
  autopayStatus?: string;
  autopay_status?: string;
  autopayNextChargeAt?: string;
  autopay_next_charge_at?: string;
}

export interface Community {
  id: string;
  name: string;
  district?: string;
  city: string;
  state: string;
  adminName: string;
  adminRoleTitle: string; // e.g. "Community Administrator"
  avatar: string;
  totalMembers?: number;
  total_members?: number;
  activeCampaigns?: number;
  active_campaigns?: number;
  totalRaisedINR?: number;
  total_raised_inr?: number;
  healthScore?: number; // 0 - 100
  health_score?: number;
  verifiedStatus?: 'Verified' | 'Pending' | 'Flagged';
  verified_status?: 'Verified' | 'Pending' | 'Flagged';
  description: string;
  establishedYear?: number;
  established_year?: number;
  coverImage: string;
}

export interface Campaign {
  id: string;
  title: string;
  category: DonationCategory;
  communityId: string;
  communityName: string;
  city: string;
  beneficiaryName: string;
  beneficiaryRelation: string;
  goalINR: number;
  raisedINR: number;
  donorsCount: number;
  daysLeft: number;
  endDate?: string;
  end_date?: string;
  isVerified: boolean;
  isZakatEligible: boolean;
  isSadqaEligible?: boolean;
  is_sadqa_eligible?: boolean;
  isFitrahEligible?: boolean;
  is_fitrah_eligible?: boolean;
  isUrgent: boolean;
  mainImage: string;
  galleryImages?: string[];
  videoUrl?: string;
  video_url?: string;
  story: string;
  documents: { title: string; url: string; verifiedBy: string }[];
  createdDate: string;
  createdBy: string;
  status: 'active' | 'pending' | 'completed' | 'rejected' | 'pending_approval';
}

export interface MonthlyPaymentBreakdownItem {
  targetType: 'primary' | 'female';
  targetId: string;
  targetName: string;
  relation?: string;
  amountINR: number;
}

export interface Donation {
  id: string;
  transactionId: string;
  utrNumber: string;
  donorName: string;
  donorId: string;
  donorRole: UserRole;
  campaignId: string;
  campaignTitle: string;
  communityName: string;
  amountINR: number;
  category: DonationCategory;
  isOutsideCommunity: boolean;
  paymentMethod: 'UPI' | 'Bank Transfer' | 'QR Code' | 'Card' | string;
  payment_method?: string;
  paymentScreenshotUrl?: string;
  status: 'verified' | 'pending_verification' | 'rejected';
  date: string;
  created_at?: string;
  receiptNumber: string;
  district?: string;
  wakalahInformation?: WakalahInformation[];
  paymentType?: 'donation' | 'member_monthly' | 'female_monthly' | 'combined_monthly' | string;
  payment_type?: string;
  femaleMemberId?: string;
  female_member_id?: string;
  femaleMemberName?: string;
  female_member_name?: string;
  billingMonth?: string;
  billing_month?: string;
  monthlyBreakdown?: MonthlyPaymentBreakdownItem[];
  monthly_breakdown?: MonthlyPaymentBreakdownItem[];
}

export interface WakalahInformation {
  donorName: string;
  guardianName: string;
  address: string;
  mobile: string;
  amountINR: number;
  amountInWords: string;
  isAccepted: boolean;
  undertakingTitle?: string;
  declarationText?: string;
  authorizationText?: string;
  trustName?: string;
  date?: string;
}

export interface PendingVerificationItem {
  id: string;
  type: 'kyc' | 'campaign' | 'payment_utr' | 'dispute';
  title: string;
  submittedBy: string;
  date: string;
  status: 'pending' | 'approved' | 'rejected';
  details: string;
  documentUrl?: string;
  amountINR?: number;
  utr?: string;
  paymentMethod?: string;
  paymentScreenshotUrl?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  performedBy: string;
  role: UserRole;
  details: string;
  ipAddress: string;
}

export interface Testimonial {
  id: string;
  name: string;
  role: string;
  city: string;
  quote: string;
  avatar?: string;
  campaignTitle?: string;
  amountReceivedINR?: number;
  videoThumbnail?: string;
  createdBy?: string;
  communityId?: string;
  status?: 'pending' | 'approved' | 'rejected';
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone: string;
  message: string;
  created_at: string;
}

export interface AccountDetails {
  id: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  upi_id: string;
  account_holder_name?: string;
  branch_name?: string;
  qr_code_url?: string;
  created_at?: string;
  updated_at?: string;
}

export interface MemberNominee {
  id: string;
  user_id: string;
  nominee_name: string;
  relation: string;
  phone: string;
  email?: string;
  date_of_birth?: string;
  age?: number;
  aadhaar_number?: string;
  photo_url?: string;
  aadhaar_front_url?: string;
  aadhaar_back_url?: string;
  id_proof_url?: string;
  address?: string;
  share_percentage?: number;
  created_at?: string;
  updated_at?: string;
}

export interface MemberBankDetails {
  id: string;
  user_id: string;
  account_holder_name: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  branch_name?: string;
  account_type?: 'Savings' | 'Current';
  upi_id?: string;
  passbook_or_cheque_url?: string;
  is_primary?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface FemaleFamilyMember {
  id: string;
  user_id: string;
  name: string;
  relation: string;
  age?: number;
  date_of_birth?: string;
  phone?: string;
  aadhaar_number?: string;
  address?: string;
  photo_url?: string;
  aadhaar_front_url?: string;
  aadhaar_back_url?: string;
  fee_amount: number;
  payment_method: string;
  payment_utr: string;
  payment_screenshot_url?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason?: string;
  monthly_payment?: 'yes' | 'no' | string;
  monthly_payment_date?: string;
  monthly_payment_amount?: number;
  last_monthly_utr?: string;
  razorpay_subscription_id?: string;
  razorpay_plan_id?: string;
  autopay_status?: string;
  autopay_next_charge_at?: string;
  created_at?: string;
  updated_at?: string;
}

export interface VideoUpload {
  id: string;
  title: string;
  video_url: string;
  video_link?: string;
  videoUrl?: string;
  videoLink?: string;
  public_id?: string;
  cloudinary_public_id?: string;
  description?: string;
  extra_info?: string | Record<string, any>;
  category?: string;
  thumbnail_url?: string;
  thumbnailUrl?: string;
  duration?: number;
  format?: string;
  bytes?: number;
  uploaded_by?: string;
  uploadedBy?: string;
  uploaded_by_name?: string;
  uploadedByName?: string;
  uploaded_by_role?: string;
  uploadedByRole?: string;
  status?: 'active' | 'archived' | 'draft';
  created_at?: string;
  createdAt?: string;
  updated_at?: string;
  updatedAt?: string;
}
