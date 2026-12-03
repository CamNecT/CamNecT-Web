import type { AlumniApiItem, AlumniProfileDetail, AlumniProfileTag } from "../api-types/alumniApiTypes";
import type { AlumniDetailProfile, AlumniProfile } from "../types/alumni/alumniTypes";
import { mapMajorIdToName } from "./majorMapper";
import { formatTimeAgo } from "./formatDate";
import { formatEducationSchoolName } from "../constants/institutionCampusMapping";

const toProfileImage = (url?: string | null) => (url && url.trim() ? url : undefined);

const resolveName = (item: AlumniApiItem) => {
  const name = item.userName?.trim();
  if (name) return name;
  return `사용자 ${item.userId}`;
};

const resolveMajor = (majorId: number | null) => mapMajorIdToName(majorId);

const resolveStudentId = (studentNo: string | null, yearLevel: number | null) => {
  const trimmedStudentNo = studentNo?.trim();
  if (trimmedStudentNo) {
    return trimmedStudentNo.length >= 4 ? trimmedStudentNo.slice(2, 4) : trimmedStudentNo;
  }
  if (yearLevel) return String(yearLevel);
  return "";
};

type AlumniSearchProfile = AlumniProfile & { hasChat: boolean };

// 목록·상세 공통: 커뮤니티·알림과 같은 상대 시간 기준(formatTimeAgo)을 쓴다.
// 값이 없거나 날짜로 읽을 수 없으면 빈 문자열이 되고, 화면에서는 최근 접속 줄을 숨긴다.
const resolveLastAccessLabel = (lastAccessAt?: string | null) =>
  lastAccessAt ? formatTimeAgo(lastAccessAt) : "";

export const mapAlumniApiItemToProfile = (item: AlumniApiItem): AlumniSearchProfile => {
  const { userProfile, tagList } = item;
  const userIdString = String(item.userId);
  const tagNames = Array.isArray(tagList)
    ? tagList
        .map((tag) => (typeof tag === "string" ? tag : tag.name))
        .filter((name): name is string => Boolean(name && name.trim()))
    : [];
  return {
    id: `alumni-${userIdString}`,
    userId: userIdString,
    hasChat: item.hasChat === true,
    lastAccessLabel: resolveLastAccessLabel(item.lastAccessAt),
    author: {
      name: resolveName(item),
      major: resolveMajor(userProfile.majorId),
      studentId: resolveStudentId(userProfile.studentNo, userProfile.yearLevel),
    },
    profileImage: toProfileImage(userProfile.profileImageUrl),
    privacy: {
      showFollowStats: userProfile.isFollowerVisible,
      showPortfolio: true,
      showEducation: userProfile.isEducationVisible,
      showCareer: userProfile.isExperienceVisible,
      showCertificates: userProfile.isCertificateVisible,
      openToCoffeeChat: userProfile.openToCoffeeChat,
    },
    portfolioItems: [],
    educationItems: [],
    careerItems: [],
    certificateItems: [],
    isFollowing: false,
    categories: Array.from(new Set(tagNames)),
    intro: userProfile.bio ?? "",
    followingCount: 0,
    followerCount: 0,
  };
};

export const mapAlumniApiListToProfiles = (items: AlumniApiItem[]): AlumniSearchProfile[] =>
  items
    .filter((item) => item.userId !== 2)
    .map(mapAlumniApiItemToProfile);

const formatEducationPeriod = (startDate: string, endDate?: string) => {
  const startYear = parseInt(startDate.split('-')[0]);
  const endYear = endDate ? parseInt(endDate.split('-')[0]) : undefined;
  return `${startYear}${endYear ? `-${endYear}` : '-현재'}`;
};

const formatCareerPeriod = (startDate: string, endDate?: string) => {
  const [startYear, startMonth] = startDate.split('-').map(Number);
  const endYear = endDate ? parseInt(endDate.split('-')[0]) : undefined;
  const endMonth = endDate ? parseInt(endDate.split('-')[1]) : undefined;
  return `${startYear}.${String(startMonth).padStart(2, '0')}-${
            endYear && endMonth 
            ? `${endYear}.${String(endMonth).padStart(2, '0')}`
            : '현재'
        }`;
};

const formatCertificatePeriod = (acquiredDate: string) => {
  const [year, month] = acquiredDate.split('-').map(Number);
  return `${year}.${String(month || 1).padStart(2, '0')}`
};

export const EDUCATION_STATUS_KR: Record<string, string> = {
  "ATTENDING": "재학",
  "LEAVE_OF_ABSENCE": "휴학",
  "EXCHANGE": "교환",
  "GRADUATED": "졸업",
  "DROPPED_OUT": "중퇴",
  "TRANSFERRED": "편입"
};

export const mapAlumniProfileDetailToProfile = (
  detail: AlumniProfileDetail
): AlumniDetailProfile => {
  const userIdString = String(detail.userId);
  const showEducation =
    detail.basics.isEducationVisible && detail.educations.length > 0;
  const showCareer =
    detail.basics.isExperienceVisible && detail.experience.length > 0;
  const showCertificates =
    detail.basics.isCertificateVisible && detail.certificate.length > 0;
  const interestTagsById = new Map<number, AlumniProfileTag>();
  for (const tag of detail.tags) {
    if (Number.isSafeInteger(tag.id) && tag.id > 0 && tag.name?.trim() && !interestTagsById.has(tag.id)) {
      interestTagsById.set(tag.id, tag);
    }
  }
  return {
    id: `alumni-${userIdString}`,
    userId: userIdString,
    author: {
      name: detail.name,
      major: resolveMajor(detail.basics.majorId),
      studentId: resolveStudentId(detail.basics.studentNo, 0),
    },
    profileImage: toProfileImage(detail.basics.profileImageUrl),
    lastAccessLabel: resolveLastAccessLabel(detail.lastAccessAt),
    privacy: {
      showFollowStats: detail.basics.isFollowerVisible,
      showPortfolio: true,
      showEducation,
      showCareer,
      showCertificates,
      openToCoffeeChat: detail.basics.openToCoffeeChat,
    },
    portfolioItems: detail.portfolioProjectList
      .filter((item) => item.isPublic)
      .map((item) => ({
        id: String(item.portfolioId),
        title: item.title,
        subtitle: item.subtitle,
        image: item.thumbnailUrl || undefined,
      })),
    educationItems: detail.educations.map((item) => ({
      id: String(item.educationId),
      period: formatEducationPeriod(item.startDate, item.endDate ?? undefined),
      school: formatEducationSchoolName(item.schoolName, item.campusName, item.campusId),
      status: EDUCATION_STATUS_KR[item.status] ?? item.status,
    })),
    careerItems: detail.experience.map((item) => ({
      id: String(item.experienceId),
      period: formatCareerPeriod(item.startDate, item.endDate),
      company: item.companyName,
      tasks: item.responsibilities,
    })),
    certificateItems: detail.certificate.map((item) => ({
      id: String(item.certificateId),
      date: formatCertificatePeriod(item.acquiredDate),
      name: item.certificateName,
    })),
    isFollowing: detail.isFollowing,
    categories: Array.from(
      new Set(detail.tags.map((tag) => tag.name).filter((name) => name && name.trim()))
    ),
    interestTags: [...interestTagsById.values()],
    intro: detail.basics.bio ?? "",
    followingCount: detail.following,
    followerCount: detail.follower,
  };
};
