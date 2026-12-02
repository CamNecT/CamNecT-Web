// 로그인 DTO (/api/auth/login)
export type LoginStatusType = 'SUCCESS' | 'FAILED';
export interface LoginRequest {
  username: string; // 아이디
  password: string;
}

export type UserRole = 'USER' | 'ADMIN';

// 로그인 응답의 계정 상태
// ADMIN_PENDING : 관리자 승인 전 (accessToken 자리에 가입용 VERIFICATION 토큰, refreshToken은 null)
// ACTIVE        : 정식 세션 (Redis 세션의 access/refresh 토큰)
export type LoginAccountStatusType = 'ADMIN_PENDING' | 'ACTIVE';

export type NextStepType = 
  | 'HOME'
  | 'DOCUMENT_REQUIRED'
  | 'ONBOARDING_REQUIRED'
  | 'DOCUMENT_REVIEW_WAITING'
  | 'VERIFICATION_COMPLETE'
  | 'ADMIN_DASHBOARD';

export interface LoginResponse {
  tokenType: string;
  accessToken: string; // ADMIN_PENDING에서는 가입용 VERIFICATION 토큰이 내려옴
  refreshToken: string | null; // ADMIN_PENDING에서는 null
  accessTokenExpiresInMs: number;
  refreshTokenExpiresInMs: number;
  userId: number;
  status: LoginAccountStatusType;
  role: UserRole;
  nextStep: NextStepType;
}

// 토큰 재발급 DTO (/api/auth/refresh)
export interface TokenRefreshRequest {
  refreshToken: string;
}

export interface TokenRefreshResponse {
  status: number;
  message: string;
  data: {
    tokenType: string;
    accessToken: string;
    accessTokenExpiresInMs: number;
    refreshToken: string;
    refreshTokenExpiresInMs: number;
  };
}

// 아이디 중복확인 DTO (/api/auth/{username}/available)
export interface IdDuplicateCheckRequest {
  username: string;
}

export type IdDuplicateCheckResponse = boolean;

// 이메일 인증번호 요청 DTO (api/auth/signup/email/send)
export interface EmailRequest {
  email: string;
}

export interface EmailResponse {
  email: string;
  expiresMinutes: number;
}

// 이메일 인증 및 가계정 회원가입 DTO (api/auth/signup/email/verify)
export interface EmailVerificationRequest {
  email: string;
  code: string;
  username: string;
  password: string;
  name: string;
  // phoneNum: string;
  agreements: {
    serviceTerms: boolean;
    privacyTerms: boolean;
  };
}

export interface EmailVerificationResponse {
  userId: number;
  tempToken: string;
  expiresMinutes: number;
}

// 학교 인증서 업로드용 presign 발급 API DTO (/api/verification/documents/uploads/presign)
export interface SchoolVerificationPresignRequest {
  userId: number;
  contentType: string;
  size: number;
  originalFilename: string;
}

export interface SchoolVerificationPresignResponse {
  fileKey: string;
  uploadUrl: string;
  expiresAt: string;
  requiredHeaders: Record<string, string>;  
}

// 학교 인증서 업로드 제출 API DTO (/api/verification/documents)
export type SchoolDocType = 'ENROLLMENT_CERTIFICATE' | 'GRADUATION_CERTIFICATE';
export type SchoolVerificationStatusType = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELED';

export interface SchoolVerificationUploadRequest {
  docType: SchoolDocType;
  documentKey: string; // presign 응답의 fileKey
  studentNo?: string | null; // 9자리 학번 (첨부 서류에 학번이 없을 때만 입력, 생략·null 가능)
}

export interface SchoolVerificationUploadResponse {
  submissionId: number;
  status: SchoolVerificationStatusType;
  submittedAt: string;
}

// 프로필 사진 presign 발급 API DTO (/api/profile/uploads/presign)
export interface ProfileImagePresignRequest {
  userId: number;
  contentType: string;
  size: number;
  originalFilename: string;
}

export interface ProfileImagePresignResponse {
  status: number;
  message: string;
  data: {
    fileKey: string;
    uploadUrl: string;
    expiresAt: string;
    requiredHeaders: Record<string, string>;
  };
}

// 태그조회 DTO 
export interface Tag {
  id: number;
  name: string;
}

export interface TagCategory {
  categoryId: number;
  categoryCode: string;
  categoryName: string;
  tags: Tag[];
}

export interface TagListResponse {
  status: number;
  message: string;
  data: TagCategory[];
}

// 프로필 이미지, 자기소개, 관심태그 전송 DTO (/api/auth/onboarding)
export interface ProfileOnboardingRequest {
  userId: number;
  profileImageKey?: string | null;
  bio?: string | null;
  tagIds?: number[] | null;
}

export interface ProfileOnboardingResponse {
  status: 'ADMIN_PENDING' | 'ACTIVE' | 'SUSPENDED' | 'WITHDRAWN';
}

// 관리자 인증서 리스트 조회 DTO (/api/admin/verification/documents)
// nullable인지 확인
export interface AdminVerificationListRequest {
  status?: SchoolVerificationStatusType; // PENDING / APPROVED / REJECTED 
  page?: number;     // 페이지 번호 (0부터 시작)
  size?: number;     // 페이지 당 항목 수
  sort?: string[];   // 정렬 기준 (예: ["submittedAt,desc"]) // 정렬기준 X 
}

export interface AdminVerificationItem {
  submissionId: number; // id와 매핑
  status: SchoolVerificationStatusType; // status와 매핑
  docType: SchoolDocType;
  submittedAt: string; // date와 매핑
  userId: number; // userId
  username: string; // 실제 유저 아이디 (매핑 X)
  // phoneNum: string; // 전화번호
  email: string; // 이메일 주소
}

export interface AdminVerificationListResponse {
  totalElements: number;
  totalPages: number;
  pageable: {
    paged: boolean;
    pageNumber: number;
    pageSize: number;
    offset: number;
    sort: {
      sorted: boolean;
      empty: boolean;
      unsorted: boolean;
    };
    unpaged: boolean;
  };
  size: number;
  content: AdminVerificationItem[];
  number: number;
  sort: {
    sorted: boolean;
    empty: boolean;
    unsorted: boolean;
  };
  numberOfElements: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

// 관리자 인증서 문서 다운로드 URL 발급 DTO (/api/admin/verification/documents/{submissionId}/download-url)
export interface AdminVerificationDownloadUrlRequest {
  submissionId: number;
}

export interface AdminVerificationDownloadUrlResponse {
  downloadUrl: string;
  expiresAt: string;
  fileKey: string;
}

// 관리자 인증서 상세 조회 DTO (/api/admin/verification/documents/{submissionId})
export interface AdminVerificationDetailRequest {
  submissionId: number;
}

export interface AdminVerificationDetailResponse {
  submissionId: number;
  status: SchoolVerificationStatusType;
  docType: SchoolDocType;
  submittedAt: string;
  reviewedAt: string | null;
  rejectReason: string | null;
  userId: number;
  username: string; // 실제 유저 아이디
  email: string;
  name: string | null;
  studentNo: string | null; // 프로필에 저장된 학번 (승인 시 관리자가 입력)
  submittedStudentNo: string | null; // 신청자가 제출 시 입력한 9자리 학번 (미입력·이전 제출은 null)
  yearLevel: number | null;
  institutionId: number | null;
  majorId: number | null;
  originalFilename: string;
  contentType: string;
  size: number;
}

// 관리자 인증서 심사처리 DTO (/api/admin/verification/documents/{submissionId})
export type AdminVerificationDecisionType = 'APPROVE' | 'REJECT';

export type AdminVerificationProcessRequest = {
  adminId: number;
  submissionId: number;
} & (
    {
      decision: 'APPROVE';
      studentName: string;    // 이름
      studentNo: string;    // 학번
      institutionId: number;// 학교 (1로 고정)
      majorId: number;       // 학과
    }
  | {
      decision: 'REJECT';
      reason: string;       // 거절 시 사유 필수
    }
);

export type AdminVerificationProcessResponse = void;

// 인증 완료 화면 조회 DTO (/api/auth/verification-complete)
export interface VerificationCompleteRequest {
  userId: number;
}

export interface VerificationCompleteResponse {
  name: string;
  studentNo: string;
  institutionName: string;
  majorName: string;
}

// 아이디 찾기 DTO (/api/auth/username/find)
export interface FindIdRequest {
  name: string;
  email: string;
}

export interface FindIdResponse {
  username: string;
}

// 비밀번호 찾기 이메일 인증요청 DTO (/api/auth/password/reset/email/send)
export interface FindPasswordEmailRequest {
  username: string;
  email: string;
}

export interface FindPasswordEmailResponse {
  email: string;
  expiresMinutes: number;
}

// 비밀번호 찾기 이메일 인증 확인 DTO (/api/auth/password/reset/email/verify)
export interface FindPasswordEmailVerifyRequest {
  email: string;
  code: string;
}

export interface FindPasswordEmailVerifyResponse {
  resetToken: string;
  expiresMinutes: number;
}


// 비밀번호 재설정 DTO (/api/auth/password/reset)
export interface FindPasswordResetRequest {
  resetToken: string;
  newPassword: string;
}

// 회원 탈퇴 DTO (/api/auth/me)
export interface DeleteAccountRequest {
  userId: number;
  password: string;
}

export type DeleteAccountResponse = boolean;
