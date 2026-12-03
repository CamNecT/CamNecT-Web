import { getServerErrorCode } from '../../utils/getServerErrorCode';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
    followUser,
    getAlumniProfileDetail,
    sendCoffeeChatRequest,
    unfollowUser,
} from '../../api/alumni';
import type { AlumniProfileDetailResponse } from '../../api-types/alumniApiTypes';
import BottomSheetIcon from '../../components/BottomSheetModal/Icon';
import PopUp from '../../components/Pop-up';
import { getRequestErrorKind, type RequestErrorPopupConfig } from '../../components/requestErrorPopup';
import ReportModal from '../../components/report/ReportModal';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { MainHeader } from '../../layouts/headers/MainHeader';
import { useAuthStore } from '../../store/useAuthStore';
import type { AlumniDetailProfile, CoffeeChatSubmitPayload } from '../../types/alumni/alumniTypes';
import { mapAlumniProfileDetailToProfile } from '../../utils/alumniMapper';
import { shouldSkipLocalErrorUI } from '../../utils/getGlobalNetworkErrorType';
import { isAdminUserId } from '../../utils/admin';
import CareerSection from './components/CareerSection';
import CertificateSection from './components/CertificateSection';
import CoffeeChatModal from './components/CoffeeChatModal';
import EducationSection from './components/EducationSection';
import PortfolioSection from './components/PortfolioSection';
import ProfileOverviewSection from './components/ProfileOverviewSection';
import { useAlumniChatRoom } from './hooks/useAlumniChatRoom';

type AlumniProfilePageProps = {
  enableCoffeeChatModal?: boolean;
};

export const AlumniProfilePage = ({
  enableCoffeeChatModal = true,
}: AlumniProfilePageProps) => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const loginUserId = useAuthStore((state) => state.user?.id);
  const queryClient = useQueryClient();

  // URL 파라미터에서 숫자 userId만 안전하게 추출합니다.
  const resolveProfileUserId = (rawId?: string) => {
    if (!rawId) return undefined;
    const normalized = rawId.startsWith('alumni-') ? rawId.slice('alumni-'.length) : rawId;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  const profileUserId = useMemo(() => resolveProfileUserId(id), [id]);

  const parsedLoginUserId = loginUserId ? Number(loginUserId) : NaN;
  const loginUserIdValue = Number.isFinite(parsedLoginUserId) ? parsedLoginUserId : 0;
  const profileQueryKey = ['alumniProfile', profileUserId, loginUserIdValue];
  const fetchProfile = () => getAlumniProfileDetail({
    loginUserId: loginUserIdValue,
    profileUserId: profileUserId as number,
  });

  const {
    data: profileResponse,
    isLoading,
    isError,
    isFetching,
    error: profileError,
  } = useQuery({
    queryKey: profileQueryKey,
    queryFn: fetchProfile,
    enabled: Boolean(profileUserId),
  });

  const profile = useMemo(() => {
    if (!profileResponse?.data) return null;
    return mapAlumniProfileDetailToProfile(profileResponse.data);
  }, [profileResponse]);

  if (!profileUserId) {
    return <Navigate to='/alumni' replace />;
  }

  if (isLoading) {
    // 상세 조회 진행 중 로딩 팝업 표시.
    return <PopUp isOpen={true} type="loading" />;
  }

  if (isError) {
    const requestError = getRequestErrorKind(profileError);
    if (!profileResponse && isFetching && requestError) return <PopUp isOpen type="loading" />;
    // 전역 offline에만 로컬 UI를 양보하고, 그 외 프로필 오류는 이 화면의 문맥으로 안내한다.
    if (shouldSkipLocalErrorUI(profileError, navigator.onLine)) return null;

    // 네트워크/서버 오류 시 안내 팝업.
    return (
      <PopUp
        requestError={!profileResponse ? requestError : undefined}
        showInquiryLink={Boolean(profileResponse) && profileError instanceof AxiosError && profileError.response?.status === 500}
        isOpen={true}
        type="confirm"
        title="일시적 오류"
        content="잠시 후 다시 시도해주세요."
        onClick={() => navigate('/alumni', { replace: true })}
      />
    );
  }

  if (!profile) {
    return <Navigate to='/alumni' replace />;
  }
  const shouldOpenCoffeeChat = searchParams.get('coffeeChat') === '1';

  const refreshProfileTags = async () => {
    const { data } = await fetchProfile();
    // 태그 재조회는 성공한 결과만 반영해 실패 시에도 작성 중인 모달을 유지한다.
    queryClient.setQueryData<AlumniProfileDetailResponse>(profileQueryKey, (current) =>
      current && { ...current, data: { ...current.data, tags: data.tags } },
    );
  };

  return (
    <AlumniProfileContent
      key={profile.id}
      profile={profile}
      hasChat={profileResponse?.data.hasChat === true}
      enableCoffeeChatModal={enableCoffeeChatModal}
      shouldOpenCoffeeChat={shouldOpenCoffeeChat}
      refreshProfileTags={refreshProfileTags}
    />
  );
};

type AlumniProfileContentProps = {
  profile: AlumniDetailProfile;
  hasChat: boolean;
  enableCoffeeChatModal: boolean;
  shouldOpenCoffeeChat: boolean;
  refreshProfileTags: () => Promise<void>;
};

const AlumniProfileContent = ({
  profile,
  hasChat,
  enableCoffeeChatModal,
  shouldOpenCoffeeChat,
  refreshProfileTags,
}: AlumniProfileContentProps) => {
  const loginUserId = useAuthStore((state) => state.user?.id);
  // 팔로우 상태 및 팔로워 수는 즉시 반영하기 위해 로컬 상태로 관리합니다.
  const [isFollowing, setIsFollowing] = useState(profile.isFollowing);
  const [followerCount, setFollowerCount] = useState(profile.followerCount);
  const [isFollowPending, setIsFollowPending] = useState(false);
  const [popUpConfig, setPopUpConfig] = useState<(RequestErrorPopupConfig & { title?: string; content?: string }) | null>(null);
  // 쿼리 파라미터에 따라 커피챗 모달을 초기 상태로 열 수 있습니다.
  const isAdminProfile = isAdminUserId(profile.userId);
  const canRequestCoffeeChat = !hasChat && !isAdminProfile && profile.privacy.openToCoffeeChat;
  const [isCoffeeChatOpen, setIsCoffeeChatOpen] = useState(false);
  const hasOpenedCoffeeChatRef = useRef(false);
  // 옵션 메뉴(점 3개) / 신고 모달 상태
  const [isOptionOpen, setIsOptionOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // mutation 상태가 반영되기 전 같은 tick에서 발생하는 연속 제출 차단
  const coffeeChatRequestPendingRef = useRef(false);
  // 커피챗 요청 전송 API pending 상태를 버튼 비활성화에 사용
  const coffeeChatRequestMutation = useMutation({
    mutationFn: ({ tagIds, message }: CoffeeChatSubmitPayload) => {
      const parsedLoginUserId = loginUserId ? Number(loginUserId) : NaN;
      const loginUserIdValue = Number.isFinite(parsedLoginUserId) ? parsedLoginUserId : 0;
      const receiverId = Number(profile.userId);

      return sendCoffeeChatRequest({
        userId: loginUserIdValue,
        receiverId,
        tagIds,
        content: message,
      });
    },
  });

  const { openChatRoom, pendingOpponentId } = useAlumniChatRoom(setPopUpConfig);

  // 본인 프로필 여부 (본인 프로필에서는 신고 옵션 자체를 노출하지 않음)
  const isMine = String(loginUserId ?? '') === String(profile.userId);

  // 상세 응답이 갱신되면 팔로우 상태를 동기화한다.
  useEffect(() => {
    setIsFollowing(profile.isFollowing);
    setFollowerCount(profile.followerCount);
    setIsFollowPending(false);
  }, [profile.isFollowing, profile.followerCount]);

  useEffect(() => {
    if (!enableCoffeeChatModal || !canRequestCoffeeChat) return;
    if (!shouldOpenCoffeeChat || hasOpenedCoffeeChatRef.current) return;
    setIsCoffeeChatOpen(true);
    hasOpenedCoffeeChatRef.current = true;
  }, [shouldOpenCoffeeChat, enableCoffeeChatModal, canRequestCoffeeChat]);

  // 옵션 메뉴 바깥 클릭/터치 시 닫기 (ChatRoomPage와 동일한 패턴)
  useEffect(() => {
    const handleOutsideAction = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      const isOptionButton = (target as HTMLElement).closest('[aria-label="프로필 옵션 열기"]');

      if (menuRef.current && !menuRef.current.contains(target) && !isOptionButton) {
        setIsOptionOpen(false);
      }
    };

    if (isOptionOpen) {
      document.addEventListener('mousedown', handleOutsideAction);
      document.addEventListener('touchstart', handleOutsideAction);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideAction);
      document.removeEventListener('touchstart', handleOutsideAction);
    };
  }, [isOptionOpen]);

  // 팔로우/언팔로우 토글: Optimistic 업데이트 + 실패 시 롤백.
  const handleFollowToggle = async () => {
    if (isFollowPending) return;
    const next = !isFollowing;
    const prevFollow = isFollowing;
    const prevCount = followerCount;
    setIsFollowing(next);
    setFollowerCount((count) => Math.max(0, count + (next ? 1 : -1)));
    const parsedLoginUserId = loginUserId ? Number(loginUserId) : NaN;
    const loginUserIdValue = Number.isFinite(parsedLoginUserId) ? parsedLoginUserId : 0;
    const followingId = Number(profile.userId);

    try {
      if (!loginUserIdValue) {
        setPopUpConfig({
          title: '로그인 필요',
          content: '팔로우는 로그인 후 이용할 수 있습니다.',
        });
        setIsFollowing(prevFollow);
        setFollowerCount(prevCount);
        return;
      }
      setIsFollowPending(true);
      if (next) {
        await followUser({ userId: loginUserIdValue, followingId });
      } else {
        await unfollowUser({ userId: loginUserIdValue, followingId });
      }
    } catch (error) {
      const requestError = getRequestErrorKind(error);
      if (requestError && !shouldSkipLocalErrorUI(error, navigator.onLine)) setPopUpConfig({ requestError });
      setIsFollowing(prevFollow);
      setFollowerCount(prevCount);
    } finally {
      setIsFollowPending(false);
    }
  };

  // 커피챗 요청 모달 제출 처리 (실패 사유에 따라 팝업 메시지 분기).
  const handleCoffeeChatSubmit = async ({ tagIds, message }: CoffeeChatSubmitPayload) => {
    // 버튼 연타나 중복 이벤트로 동일 요청이 여러 번 전송되는 것을 방지합니다.
    if (coffeeChatRequestPendingRef.current || coffeeChatRequestMutation.isPending) return false;

    const availableTagIds = new Set(profile.interestTags.map((tag) => tag.id));
    if (tagIds.some((id) => !availableTagIds.has(id))) {
      setPopUpConfig({
        title: '요청 분야를 확인해 주세요',
        content: '사용할 수 없는 요청 분야를 해제한 뒤 다시 시도해 주세요.',
      });
      return false;
    }

    try {
      coffeeChatRequestPendingRef.current = true;
      await coffeeChatRequestMutation.mutateAsync({ tagIds: [...new Set(tagIds)], message });
      setPopUpConfig({
        title: '요청 성공',
        content: '커피챗 요청이 전송되었습니다.',
      });
      return true;
    } catch (error) {
      if (shouldSkipLocalErrorUI(error, navigator.onLine)) return false;

      const requestError = getRequestErrorKind(error);
      if (requestError) {
        setPopUpConfig({ requestError });
        return false;
      }
      const status = error instanceof AxiosError ? error.response?.status : undefined;
      const code = error instanceof AxiosError ? getServerErrorCode(error) : undefined;
      if (status === 404 && code === '48403') {
        try {
          await refreshProfileTags();
          setPopUpConfig({
            title: '요청 분야를 확인해 주세요',
            content: '사용할 수 없는 요청 분야가 있어요. 분야를 다시 확인해 주세요.',
          });
        } catch {
          setPopUpConfig({
            title: '요청 분야를 다시 불러오지 못했어요',
            content: '잠시 후 다시 시도해 주세요.',
          });
        }
        return false;
      } else if (status === 429 && code === '42952') {
        setPopUpConfig({
          title: '커피챗 요청 간격을 확인해 주세요',
          content: '같은 동문에게는 24시간이 지난 뒤 다시 요청할 수 있어요.',
        });
      } else if (status === 400) {
        setPopUpConfig({
          title: '전송 실패',
          content: '상대방이 커피챗 요청을 받지 않는 상태입니다.',
        });
      } else if (status === 409 && (code === '48901' || code === '48902')) {
        setPopUpConfig({
          title: '전송 실패',
          content: code === '48902'
            ? '이미 활성화된 채팅방이 존재합니다.'
            : '이미 대기 중인 커피챗 요청이 존재합니다.',
        });
      } else {
        setPopUpConfig({
          title: '전송 실패',
          content: '요청 처리 중 문제가 발생했습니다.',
        });
      }
      console.error('Failed to send coffee chat request:', error);
      return false;
    } finally {
      coffeeChatRequestPendingRef.current = false;
    }
  };

  return (
    <HeaderLayout headerSlot=
      {
        <div className='relative'>
          <MainHeader
            title='프로필'
            rightActions={
              isMine || isAdminProfile
                ? []
                : [{ icon: 'more_menu', onClick: () => setIsOptionOpen(!isOptionOpen), ariaLabel: '프로필 옵션 열기' }]
            }
          />

          {/*더보기 메뉴 드롭다운*/}
          {isOptionOpen && (
            <div
              ref={menuRef}
              className='absolute right-[25px] top-[55px] z-[99] min-w-[160px] bg-white rounded-[10px] shadow-[0_4px_20px_0_rgba(0,0,0,0.1)] border border-gray-150 overflow-hidden flex flex-col items-start p-[15px_20px_15px_15px] gap-[10px]'
            >
              <button
                type='button'
                onClick={() => {
                  setIsOptionOpen(false);
                  setIsReportModalOpen(true);
                }}
                className='w-full flex items-center gap-[15px] hover:bg-gray-50 transition-colors'
              >
                <BottomSheetIcon name='report' className='w-[24px] h-[24px]' />
                <span className='text-r-16 text-gray-750 tracking-[-0.64px]'>신고하기</span>
              </button>
            </div>
          )}
        </div>
      }>
      {/* 프로필 본문 영역 */}
      <div className='flex flex-col bg-white [gap:clamp(18px,6cqw,24px)]'>
        <ProfileOverviewSection
          profile={profile}
          isFollowing={isFollowing}
          followerCount={followerCount}
          isFollowPending={isFollowPending}
          canRequestCoffeeChat={canRequestCoffeeChat}
          hasChat={hasChat}
          isChatPending={pendingOpponentId === profile.userId}
          onChatClick={() => openChatRoom(profile.userId)}
          onFollowToggle={handleFollowToggle}
          onCoffeeChatClick={() => {
            if (!enableCoffeeChatModal) return;
            setIsCoffeeChatOpen(true);
          }}
        />

        {/* 구분선 */}
        <div className='h-[10px] bg-gray-150' />

        {/* 포트폴리오/학력/경력/자격증 영역 */}
        <section className='flex flex-col gap-[30px] px-[25px] py-[30px]'>
          {profile.privacy.showPortfolio && (
            <PortfolioSection profileId={profile.id} items={profile.portfolioItems} />
          )}

          {profile.privacy.showEducation && (
            <EducationSection items={profile.educationItems} />
          )}

          {profile.privacy.showCareer && (
            <CareerSection items={profile.careerItems} />
          )}

          {profile.privacy.showCertificates && (
            <CertificateSection items={profile.certificateItems} />
          )}
        </section>
      </div>

      {enableCoffeeChatModal && canRequestCoffeeChat && (
        <CoffeeChatModal
          key={isCoffeeChatOpen ? 'open' : 'closed'}
          isOpen={isCoffeeChatOpen}
          onClose={() => setIsCoffeeChatOpen(false)}
          interestTags={profile.interestTags}
          onSubmit={handleCoffeeChatSubmit}
          isSubmitting={coffeeChatRequestMutation.isPending}
        />
      )}

      {!isAdminProfile && (
        <ReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          reportedUserId={Number(profile.userId)}
          reportedUserName={profile.author.name}
          reportedPostId={null}
          postType="USER"
        />
      )}

      {popUpConfig && (
        <PopUp
          isOpen={true}
          type="confirm"
          requestError={popUpConfig.requestError}
          title={popUpConfig.title}
          content={popUpConfig.content}
          onClick={() => setPopUpConfig(null)}
        />
      )}
    </HeaderLayout>
  );
};
