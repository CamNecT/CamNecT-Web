import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { type ActivityDetailResponse } from '../../api-types/activityApiTypes';
import { closeAdminActivity, getActivityDetail, getTags, toggleActivityBookmark } from '../../api/activityApi';
import replaceImg from "../../assets/image/replaceImg.png";
import BottomSheetModal from '../../components/BottomSheetModal/BottomSheetModal';
import BottomSheetIcon from '../../components/BottomSheetModal/Icon';
import Category from '../../components/Category';
import Icon from '../../components/Icon';
import { LinkifiedText } from '../../components/LinkifiedText';
import PopUp from '../../components/Pop-up';
import GuestContentBlur from '../../components/guest/GuestContentBlur';
import GuestLoginModal from '../../components/guest/GuestLoginModal';
import { RecruitPost } from '../../components/posts/RecruitPost';
import { getPostPageMetadata, usePageMetadata } from '../../hooks/usePageMetadata';
import SaveToggle from '../../layouts/BottomChat/components/SaveToggle';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { useAuthStore } from '../../store/useAuthStore';
import { formatOnlyDate } from '../../utils/formatDate';
import { mapDetailToActivityPost, mapRecruitmentItemToTeamRecruitPost } from './utils/activityMapper';
import type { TeamRecruitPost } from '../../types/activityPage/activityPageTypes';

const REPLACE_IMAGE = replaceImg;
const EXTERNAL_POST_METADATA = {
  title: '대외활동·취업정보 | CamNect',
  description: '건국대 학생과 동문을 위한 대외활동과 취업정보를 확인하세요.',
};

// 비회원 팀원 모집 탭에 블러로 깔 mock data
const GUEST_RECRUIT_PLACEHOLDERS: TeamRecruitPost[] = [
  {
    id: 'guest-placeholder-1',
    title: '기획 포지션 한 분 구합니다. 같이 성장할 분!',
    activityId: '',
    authorId: '',
    authorName: '우리 학교 동문',
    activityName: '',
    recruitNow: true,
    bookmarkCount: 0,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'guest-placeholder-2',
    title: '디자이너 팀원을 모집합니다',
    activityId: '',
    authorId: '',
    authorName: '우리 학교 동문',
    activityName: '',
    recruitNow: true,
    bookmarkCount: 0,
    createdAt: new Date().toISOString(),
  },
];

type OptionId = 'copy-url' | 'edit-post' | 'close-post';

type OptionItem = {
    id: OptionId;
    icon: 'writing' | 'close' | 'link';
    label: string;
};

type TabType = 'detail' | 'team';

export const ExternalActivityPostPage = () => {
    const { postId } = useParams();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const authUser = useAuthStore(state => state.user);
    const isAuthenticated = useAuthStore(state => state.isAuthenticated);
    // 비회원은 userId 없이 공개 상세 조회
    const userId = isAuthenticated && authUser?.id ? parseInt(authUser.id) : null;
    const isGuest = userId === null;
    const activityId = postId ? parseInt(postId) : null;
    const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

    const [activeTab, setActiveTab] = useState<TabType>('detail');
    const [isOptionOpen, setIsOptionOpen] = useState(false);
    const [isClosePopupOpen, setIsClosePopupOpen] = useState(false);
    const [isCloseAgainPopupOpen, setIsCloseAgainPopupOpen] = useState(false);

  //상세 조회
  const {
    data: detailResponse,
    isLoading,
    isError,
  } = useQuery<ActivityDetailResponse>({
    // 비회원 응답이 로그인 후 회원 화면에 남지 않도록 캐시를 분리
    queryKey: isGuest ? ['activityDetail', activityId, 'guest'] : ['activityDetail', activityId],
    queryFn: () => getActivityDetail(userId, activityId!),
    enabled: !!activityId,
    // 상세 조회(GET)마다 서버에서 조회수가 올라가기 때문에 창 포커스/재연결 시 자동 재조회 x
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const { data: tagData } = useQuery({
      queryKey: ['tags', 'DEFAULT'],
      queryFn: () => getTags('DEFAULT'),
      staleTime: 1000 * 60 * 10,
    });

  const tagIdToNameMap = useMemo(() => {
    const map = new Map<number, string>();
    tagData?.data.forEach(cat =>
      cat.tags.forEach(tag => map.set(tag.id, tag.name))
    );
    return map;
  }, [tagData]);

  const selectedPost = useMemo(() => {
    if (!detailResponse?.data) return null;
    return mapDetailToActivityPost(detailResponse.data, tagIdToNameMap);
  }, [detailResponse, tagIdToNameMap]);

  const publicPost = !isError && (selectedPost?.tab === 'external' || selectedPost?.tab === 'job')
    ? { title: selectedPost.title, content: selectedPost.context }
    : undefined;
  usePageMetadata(getPostPageMetadata(EXTERNAL_POST_METADATA, publicPost));

  //팀원 모집 중지
  const closeMutation = useMutation({
    mutationFn: () => closeAdminActivity(activityId!),
    onSuccess: () => {
      // 상세를 다시 불러오면 조회수가 올라가므로 캐시의 모집 상태만 변경
      queryClient.setQueryData<ActivityDetailResponse>(['activityDetail', activityId], (prev) =>
        prev ? { ...prev, data: { ...prev.data, activity: { ...prev.data.activity, status: 'CLOSED' } } } : prev,
      );
      queryClient.invalidateQueries({ queryKey: ['activityList'] });
    },
  });

  const bookmarkMutation = useMutation({
    mutationFn: () => toggleActivityBookmark(userId!, activityId!),

    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['activityDetail', activityId] });

      const prev = queryClient.getQueryData<typeof detailResponse>([
        'activityDetail',
        activityId,
      ]);

      if (prev?.data) {
        queryClient.setQueryData(['activityDetail', activityId], {
          ...prev,
          data: {
            ...prev.data,
            isBookmarked: !prev.data.isBookmarked,
            bookmarkCount: Math.max(0, prev.data.bookmarkCount + (prev.data.isBookmarked ? -1 : 1)),
          },
        });
      }

      return { prev };
    },

    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(['activityDetail', activityId], ctx.prev);
      }
    },

    // 성공 시에는 낙관적 업데이트 값을 그대로 사용 (상세 재조회 시 조회수가 올라가므로 refetch하지 않음)
  });

  //팀원 모집 데이터
  const teamRecruits = useMemo(() => {
    if (!detailResponse?.data?.recruitmentList) return [];
    return detailResponse.data.recruitmentList.map(mapRecruitmentItemToTeamRecruitPost);
  }, [detailResponse]);

  const isMine = detailResponse?.data?.isMine ?? false;

  const canCloseRecruit = isMine && selectedPost?.status === 'OPEN';

  const optionItems: OptionItem[] = isMine
    ? [
        { id: 'edit-post', icon: 'writing', label: '게시글 수정' },
        { id: 'close-post', icon: 'close', label: '모집 중지하기' },
      ]
    : [
        { id: 'copy-url', icon: 'link', label: 'URL 복사' },
      ];

  const handleOptionClick = async (item: OptionItem) => {
    if (item.id === 'copy-url') {
      const postUrl = `${window.location.origin}/activity/external/${activityId}`;
      try {
        await navigator.clipboard.writeText(postUrl);
      } catch {
        const textarea = document.createElement('textarea');
        textarea.value = postUrl;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
    }
    if (item.id === 'edit-post') {
      if (selectedPost?.tab === 'external') navigate(`/admin/post/external/${activityId}`);
      else navigate(`/admin/post/job/${activityId}`);
    }
    if (item.id === 'close-post') {
      if (canCloseRecruit) setIsClosePopupOpen(true);
      else setIsCloseAgainPopupOpen(true);
    };
    setIsOptionOpen(false);
  };

  if (isLoading) {
    return (
      <PopUp
        type="loading"
        isOpen={true}
      />
    );
  }

  if (isError || !selectedPost || !detailResponse?.data) {
    return (
      <PopUp
        type="error"
        title="일시적 오류"
        content="잠시 후 다시 시도해주세요."
        isOpen={true}
        rightButtonText="확인"
        onClick={() => navigate(-1)}
      />
    );
  }

  const thumbnailUrl = selectedPost.thumbnailUrl ?? selectedPost.postImages?.[0];

  const renderDetailTab = () => (
    <div className='flex flex-col px-[25px] py-[30px]'>
      {selectedPost.context && (
        <div className='flex flex-col gap-[20px]'>
          {selectedPost.contextTitle && (
            <span className='text-b-16-hn text-gray-900 whitespace-pre-wrap break-keep [overflow-wrap:anywhere]'>{selectedPost.contextTitle}</span>
          )}
          <p className='text-r-14 text-gray-900 whitespace-pre-wrap break-keep [overflow-wrap:anywhere]'>
            <LinkifiedText text={selectedPost.context} />
          </p>
        </div>
      )}
    </div>
  );

  // 비회원 : 팀원 모집은 회원 전용이므로 자리표시 카드를 블러 처리하고 로그인 안내 (모집하기 버튼 숨김)
  const renderGuestTeamTab = () => (
    <GuestContentBlur className='min-h-[320px]'>
      {GUEST_RECRUIT_PLACEHOLDERS.map((recruit) => <RecruitPost key={recruit.id} {...recruit} />)}
    </GuestContentBlur>
  );

  const renderTeamTab = () => (
    <div className='flex flex-col justify-center'>
      {teamRecruits.length === 0 ? (
        <span className='py-[40px] text-center text-r-14-hn text-gray-650'>
          아직 팀원 모집 글이 없습니다.
        </span>
      ) : (
        teamRecruits.map((recruit) => <RecruitPost key={recruit.id} {...recruit} />)
      )}
      <div className='w-full flex justify-end px-[15px] py-[15px]'>
        <button
          className='w-[150px] flex items-center justify-center gap-[7px] px-[15px] py-[10px] rounded-[3px] bg-primary text-white text-m-16-hn z-30 active:scale-95 active:brightness-95 transition'
          onClick={() => navigate(`/activity/${activityId}/recruit-write`)}
        >
          <Icon name='writing' />
          팀원 모집하기
        </button>
      </div>
    </div>
  );

  //팀원 모집 탭의 카운트: API recruitmentList 사용
  const recruitCount = detailResponse?.data?.recruitmentList?.length ?? teamRecruits.length;

  //화면에 표시할 북마크 상태는 캐시 값 그대로 사용
  const isBookmarkedView = detailResponse.data.isBookmarked;

  //연타/중복 요청 막기
  const handleToggleBookmark = () => {
    if (isGuest) {
      setIsLoginModalOpen(true);
      return;
    }
    if (bookmarkMutation.isPending) return;
    bookmarkMutation.mutate();
  };

    return (
        <HeaderLayout
            headerSlot={
                <header
                    className='sticky left-0 right-0 top-0 z-50 min-h-[48px] flex items-center justify-between bg-white pl-[25px] pr-[10px] py-[10px]'
                    style={{
                        paddingTop: 'calc(10px + env(safe-area-inset-top, 0px))',
                        top: 'env(safe-area-inset-top, 0px)',
                    }}
                >
                    <button type='button' onClick={() => navigate(-1)} aria-label='뒤로 가기' className='z-10 flex items-center'>
                        <Icon name='arrow_left'/>
                    </button>
                    <span className='absolute left-1/2 -translate-x-1/2 text-center text-sb-20 text-gray-900'>대외활동</span>
                    <div className='flex items-center gap-[10px] z-10'>
                        <SaveToggle 
                        width={24} 
                        height={24} 
                        isActive={isBookmarkedView} 
                        onToggle={() => handleToggleBookmark()}
                        />
                        <button type='button' onClick={() => setIsOptionOpen(true)} aria-label='게시글 옵션 열기' className='flex items-center'>
                            <Icon name='more_menu'/>
                        </button>
                    </div>
                </header>
            }
        >
        <div className='flex w-full justify-center bg-white'>
            <div className='flex w-full max-w-[720px] flex-col'>
                {/* 썸네일 이미지 */}
                    <div className='relative min-h-[200px] max-h-[600px]'>
                        <img
                            src={thumbnailUrl ?? REPLACE_IMAGE}
                            alt={selectedPost.title}
                            onError={(e) => {
                                e.currentTarget.onerror = null; //이미지 깨짐 방지
                                e.currentTarget.src = REPLACE_IMAGE;
                            }}
                            className='w-full h-full object-contain rounded-none'
                        />
                    </div>

                {/* 헤더 정보 */}
                <section className='flex flex-col gap-[20px] px-[25px] py-[30px]'>
                    <div className='flex flex-col gap-[10px]'>
                        {/* 카테고리 태그 */}
                        <div className='flex flex-wrap gap-[5px]'>
                        {selectedPost.categories.map((category: string) => (
                            <Category key={category} label={category} />
                        ))}
                        </div>

                        {/* 제목 */}
                        <span className='text-b-28 text-gray-900'>
                            {selectedPost.title}
                        </span>

                        {/* 주최자 정보 */}
                        <div className='flex items-center gap-[5px]'>
                            <span className='text-r-18 text-gray-750 pr-[3px]'>
                                {selectedPost.organizer || '주최자 정보 없음'}
                            </span>
                            <div className='flex gap-[2px]'>
                                <Icon name='visible' className='w-[15px] h-[15px]'/>
                                <span className='text-r-12 text-gray-650'>
                                    {selectedPost.viewCount}
                                </span>
                            </div>
                            <div className='flex gap-[2px]'>
                                <Icon name='bookmark_stroke' className='w-[15px] h-[15px]'/>
                                <span className='text-r-12 text-gray-650'>
                                    {selectedPost.saveCount}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* 기본 정보 */}
                    <div className='pb-[10px] flex flex-col gap-[2px] text-r-14-hn text-gray-750'>
                    
                    {selectedPost.tab === "external" ? (
                        <>
                            {selectedPost.target && (
                                <span>
                                    모집 대상 : {selectedPost.target}
                                </span>
                            )}
                            {selectedPost.applyPeriod && (
                                <span>
                                    접수 기간 : {formatOnlyDate(selectedPost.applyPeriod.start)} ~ {formatOnlyDate(selectedPost.applyPeriod.end)}
                                </span>
                            )}
                            {selectedPost.announceDate && (
                                <span>
                                    결과 발표 : {formatOnlyDate(selectedPost.announceDate)}
                                </span>
                            )}
                        </>
                    ) : (
                        <>
                            {selectedPost.target && (
                                <span>
                                    채용 형태 : {selectedPost.target}
                                </span>
                            )}
                            {selectedPost.applyPeriod && (
                                <span>
                                    접수 기간 : {formatOnlyDate(selectedPost.applyPeriod.start)} ~ {formatOnlyDate(selectedPost.applyPeriod.end)}
                                </span>
                            )}
                        </>
                    )}
                    </div>

                    {/* 공식 홈페이지 버튼 */}
                    {selectedPost.applyUrl && (() => {
                    //URL에 프로토콜이 없으면 https:// 추가
                    const url = selectedPost.applyUrl;
                    const finalUrl = url.startsWith('http://') || url.startsWith('https://') 
                      ? url 
                      : `https://${url}`;
                    
                    return (
                      <a
                        href={finalUrl}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='px-[40px] py-[15px] text-center flex items-center justify-center w-full rounded-full bg-primary text-white text-b-16-hn active:scale-95 active:brightness-95 transition'
                      >
                        공식 홈페이지에서 신청하기
                      </a>
                    );
                  })()}
                </section>

                {/* 탭 */}
                <div className='flex border-b border-[#ECECEC]'>
                    <button
                    type='button'
                    onClick={() => setActiveTab('detail')}
                    className={`flex-1 py-[15px] transition-colors border-b-2 ${
                        activeTab === 'detail'
                        ? 'border-gray-900 text-gray-900 text-b-16-hn'
                        : 'border-transparent text-gray-650 text-r-16-hn'
                    }`}
                    >
                    상세 정보
                    </button>
                    <button
                    type='button'
                    onClick={() => setActiveTab('team')}
                    className={`flex-1 py-[15px] transition-colors border-b-2 ${
                        activeTab === 'team'
                        ? 'border-gray-900 text-gray-900 text-b-16-hn'
                        : 'border-transparent text-gray-650 text-r-16-hn'
                    }`}
                    >
                    {/* 비회원은 팀원 모집 목록을 받지 않으므로 개수 표시 x */}
                    {isGuest ? '팀원 모집' : `팀원 모집 (${recruitCount})`}
                    </button>
                </div>

            {/* 탭 컨텐츠 */}
            {activeTab === 'detail'
              ? renderDetailTab()
              : isGuest
                ? renderGuestTeamTab()
                : renderTeamTab()}
            </div>
        </div>


        <BottomSheetModal isOpen={isOptionOpen} onClose={() => setIsOptionOpen(false)} height='auto'>
            <div className='flex flex-col px-[clamp(16px,6vw,25px)] pt-[15px] pb-[max(50px,env(safe-area-inset-bottom,0px))]'>
            <div className='flex flex-col divide-y divide-[var(--ColorGray1,#ECECEC)]'>
                {optionItems.map((item) => (
                <button
                    key={item.id}
                    type='button'
                    onClick={() => handleOptionClick(item)}
                    className='flex items-center gap-[15px] py-[15px] text-left'
                >
                    <BottomSheetIcon name={item.icon} />
                    <span className='text-[16px] font-medium text-[var(--ColorGray3,#646464)]'>
                      {item.label}
                    </span>
                </button>
                ))}
            </div>
            </div>
        </BottomSheetModal>

        <PopUp
            isOpen={isClosePopupOpen}
            type='info'
            title='모집을 중지하시겠습니까?'
            content='중지 후에는 다시 모집 중 상태로 변경할 수 없습니다.'
            onLeftClick={() => setIsClosePopupOpen(false)}
            onRightClick={() => {
              setIsClosePopupOpen(false);
              closeMutation.mutate();
            }}
        />

        <GuestLoginModal isOpen={isLoginModalOpen} onClose={() => setIsLoginModalOpen(false)} />

        <PopUp
            isOpen={isCloseAgainPopupOpen}
            type='confirm'
            title='모집 마감 완료'
            content='이미 모집이 중지되어 있습니다.'
            onClick={() => setIsCloseAgainPopupOpen(false)}
        />

        </HeaderLayout>
    );
};

export default ExternalActivityPostPage;
