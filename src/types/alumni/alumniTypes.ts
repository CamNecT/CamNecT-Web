import type { AlumniProfileTag } from '../../api-types/alumniApiTypes';

export type AlumniProfile = {
  id: string;
  userId: string;
  author: {
    name: string;
    major: string;
    studentId: string;
  };
  profileImage?: string;
  // "14시간 전"처럼 변환된 마지막 접속 문구. 빈 문자열이거나 없으면 화면에서 숨긴다.
  lastAccessLabel?: string;
  privacy: {
    showFollowStats: boolean;
    showPortfolio: boolean;
    showEducation: boolean;
    showCareer: boolean;
    showCertificates: boolean;
    openToCoffeeChat: boolean;
  };
  portfolioItems: {
    id: string;
    title: string;
    subtitle?: string | null;
    image?: string;
  }[];
  educationItems: {
    id: string;
    period: string;
    school: string;
    status: string;
  }[];
  careerItems: {
    id: string;
    period: string;
    company: string;
    tasks: string[];
  }[];
  certificateItems: {
    id: string;
    date: string;
    name: string;
  }[];
  isFollowing: boolean;
  categories: string[];
  intro: string;
  followingCount: number;
  followerCount: number;
};

export type AlumniDetailProfile = AlumniProfile & {
  interestTags: AlumniProfileTag[];
};

export type CoffeeChatSubmitPayload = {
  tagIds: number[];
  message: string;
};
