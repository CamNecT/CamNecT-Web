export type AlumniTagAttribute = {
  id: number;
  name: string;
};

export type AlumniTag = {
  id: number;
  name: string;
  type: string;
  category: string;
  active: boolean;
  createdAt: string;
  attribute: AlumniTagAttribute;
};

export type AlumniUserProfile = {
  userId: number;
  bio: string | null;
  openToCoffeeChat: boolean;
  isFollowerVisible: boolean;
  isEducationVisible: boolean;
  isExperienceVisible: boolean;
  isCertificateVisible: boolean;
  profileImageUrl: string | null;
  studentNo: string | null;
  yearLevel: number | null;
  institutionId: number | null;
  majorId: number | null;
};

export type AlumniApiItem = {
  userId: number;
  hasChat?: boolean;
  userName?: string | null;
  // 마지막 접속 시각(ISO 문자열). 접속 이력이 없거나 이전 서버 응답이면 비어 있을 수 있다.
  lastAccessAt?: string | null;
  userProfile: AlumniUserProfile;
  tagList: AlumniTag[] | string[];
};

export type AlumniApiResponse = {
  status: number;
  message: string;
  data: {
    content: AlumniApiItem[];
    // 서버 명세상 두 인원 수의 의미가 다르다.
    // - totalAlumniCount: 이름·태그 필터 적용 전, 현재 사용자가 탐색할 수 있는 전체 동문 수
    // - totalElements: 이름과 선택한 태그를 모두 만족하는 동문 수 (화면 표시에 사용)
    // numberOfElements는 이번 페이지에 담긴 인원이라 둘과 다르다.
    totalAlumniCount?: number;
    totalElements?: number;
    pageable: {
      pageNumber: number;
      pageSize: number;
      sort: {
        sorted: boolean;
        empty: boolean;
        unsorted: boolean;
      };
      offset: number;
      paged: boolean;
      unpaged: boolean;
    };
    size: number;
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
  };
};

export type AlumniProfileBasics = {
  bio: string;
  openToCoffeeChat: boolean;
  isFollowerVisible: boolean;
  isEducationVisible: boolean;
  isExperienceVisible: boolean;
  isCertificateVisible: boolean;
  profileImageUrl: string | null;
  studentNo: string | null;
  institutionId: number;
  majorId: number;
};

export type AlumniProfilePortfolio = {
  portfolioId: number;
  title: string;
  subtitle: string | null;
  thumbnailUrl: string;
  isPublic: boolean;
  isFavorite: boolean;
};

export type AlumniProfileEducation = {
  educationId: number;
  schoolName: string;
  campusId: number | null;
  campusName: string | null;
  startDate: string;
  endDate: string | null;
  status: string;
  description: string | null;
};

export type AlumniProfileExperience = {
  experienceId: number;
  companyName: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  responsibilities: string[];
};

export type AlumniProfileCertificate = {
  certificateId: number;
  certificateName: string;
  acquiredDate: string;
  credentialUrl: string;
};

export type AlumniProfileTag = {
  id: number;
  name: string;
  categoryCode: string;
};

export type AlumniProfileDetail = {
  hasChat: boolean;
  userId: number;
  name: string;
  // 마지막 접속 시각(ISO 문자열). 목록 API와 같은 이름·위치로 내려온다고 보고 받으며, 없으면 상세 화면에서 숨긴다.
  lastAccessAt?: string | null;
  basics: AlumniProfileBasics;
  isFollowing: boolean;
  following: number;
  follower: number;
  myPoint?: number;
  portfolioProjectList: AlumniProfilePortfolio[];
  educations: AlumniProfileEducation[];
  experience: AlumniProfileExperience[];
  certificate: AlumniProfileCertificate[];
  tags: AlumniProfileTag[];
};

export type AlumniProfileDetailResponse = {
  status: number;
  message: string;
  data: AlumniProfileDetail;
};

export type AlumniPortfolioListItem = {
  portfolioId: number;
  title: string;
  subtitle: string | null;
  thumbnailUrl: string;
  isPublic: boolean;
  isFavorite: boolean;
  updatedAt: string;
};

export type AlumniPortfolioListPayload = {
  isMine: boolean;
  data: AlumniPortfolioListItem[];
};

export type AlumniPortfolioListResponse = {
  status: number;
  message: string;
  data: AlumniPortfolioListPayload;
};

export type AlumniPortfolioDetailItem = {
  portfolioId: number;
  userId: number;
  title: string;
  thumbnailUrl: string;
  startDate: string;
  endDate: string;
  description: string;
  isPublic: boolean;
  isFavorite: boolean;
  projectField: string[];
  assignedRole: string[];
  techStack: string[];
  review: string;
  createdAt: string;
  updatedAt: string;
};

export type AlumniPortfolioAsset = {
  assetId: number;
  type: string;
  fileKey: string;
  fileUrl: string;
  sortOrder: number;
  createdAt: string;
};

export type AlumniPortfolioDetailPayload = {
  isMine: boolean;
  data: {
    portfolio: AlumniPortfolioDetailItem;
    portfolioAssets: AlumniPortfolioAsset[];
  };
};

export type AlumniPortfolioDetailResponse = {
  status: number;
  message: string;
  data: AlumniPortfolioDetailPayload;
};

export type AlumniEducationItem = {
  educationId: number;
  schoolName: string;
  campusId: number | null;
  campusName: string | null;
  startDate: string;
  endDate: string;
  status: string;
  description: string;
};

export type AlumniEducationListResponse = {
  status: number;
  message: string;
  data: AlumniEducationItem[];
};

export type AlumniCertificateItem = {
  certificateId: number;
  certificateName: string;
  acquiredDate: string;
  credentialUrl: string;
};

export type AlumniCertificateListResponse = {
  status: number;
  message: string;
  data: AlumniCertificateItem[];
};

export type CoffeeChatRequestBody = {
  receiverId: number;
  tagIds: number[];
  content: string;
};

export type CoffeeChatRequestResponse = {
  status: number;
  message: string;
  data: string;
};
