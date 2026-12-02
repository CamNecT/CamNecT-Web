import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import PopUp from '../../components/Pop-up';
import { getRequestErrorKind, type RequestErrorKind } from '../../components/requestErrorPopup';
import { shouldSkipLocalErrorUI } from '../../utils/getGlobalNetworkErrorType';
import { Tabs, type TabItem } from '../../components/Tabs';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { MainHeader } from '../../layouts/headers/MainHeader';
import InfoTab from './tabs/InfoTab';
import MainTab from './tabs/MainTab';
import QuestionTab from './tabs/QuestionTab';
import { getCommunityHome, getCommunityPosts } from '../../api/community';
import type { CommunityPostItem, Sort, Tab } from '../../api-types/communityApiTypes';
import { mapToInfoPost, mapToQuestionPost } from '../../utils/communityMapper';
import { useAuthStore } from '../../store/useAuthStore';
import { useTagList } from '../../hooks/useTagList';
import axios from 'axios';
import { getServerErrorCode } from '../../utils/getServerErrorCode';
import { COMMUNITY_ERROR_CODES } from '../../constants/serverErrors/communityErrors';

type CommunityPageProps = {
  isAdmin?: boolean;
};

const tabItems: TabItem[] = [
  { id: 'all', label: '전체' },
  { id: 'info', label: '정보' },
  { id: 'question', label: '질문' },
];

const isCommunityTab = (tab: string | null): tab is string =>
  tabItems.some((item) => item.id === tab);

type CommunityListState = {
  items: CommunityPostItem[];
  nextCursorId: number | null;
  nextCursorValue: number | null;
  hasNext: boolean;
  hasFetched: boolean;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  requestError?: RequestErrorKind;
  showInquiryLink?: boolean;
};

const DEFAULT_PAGE_SIZE = 20;

const createInitialState = (): CommunityListState => ({
  items: [],
  nextCursorId: null,
  nextCursorValue: null,
  hasNext: false,
  hasFetched: false,
  isLoading: false,
  isLoadingMore: false,
  error: null,
});

const dedupePosts = (items: CommunityPostItem[]) => {
  // 정렬 기준 값이 실시간으로 변하면 페이지 사이에 같은 글이 섞일 수 있다.
  const seen = new Set<number>();
  return items.filter((item) => {
    if (seen.has(item.postId)) return false;
    seen.add(item.postId);
    return true;
  });
};

const sanitizeSearchKeyword = (value: string) =>
  // 서버의 검색어 형식 검증(제어문자 금지)과 동일한 값만 남긴다.
  Array.from(value)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && !(code >= 127 && code <= 159);
    })
    .join('');

type SortKey = 'recommended' | 'latest' | 'likes' | 'bookmarks';

type ListQuery = {
  keyword: string;
  sort: Sort;
  tagId?: number;
};

const mapSortKeyToApiSort = (sortKey: SortKey): Sort => {
  if (sortKey === 'latest') return 'LATEST';
  if (sortKey === 'likes') return 'LIKE';
  if (sortKey === 'bookmarks') return 'BOOKMARK';
  return 'RECOMMENDED';
};


export const CommunityPage = ({ isAdmin = false }: CommunityPageProps) => {
  const userId = useAuthStore((state) => state.isAuthenticated ? state.user?.id : undefined);

  // 인증 상태가 바뀌면 이전 사용자의 목록·커서와 아직 진행 중인 요청을 폐기한다.
  return <CommunityView key={userId ?? 'guest'} userId={userId} isAdmin={isAdmin} />;
};

const CommunityView = ({ isAdmin, userId }: CommunityPageProps & { userId?: string }) => {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { mapTagNamesToIds } = useTagList();
  // 탭 선택 및 검색 UI 상태
  // 선택한 탭을 URL에 남겨 글쓰기 등에서 뒤로 돌아올 때 유지하고, 파라미터 없는 새 진입은 전체 탭에서 시작한다.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab = isCommunityTab(tabParam) ? tabParam : tabItems[0].id;
  const setActiveTab = useCallback(
    (id: string) => {
      if (!isCommunityTab(id)) return;
      // 탭 전환은 히스토리에 쌓지 않고 교체해, 뒤로가기 한 번으로 커뮤니티를 벗어나게 한다.
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', id);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // 검색어 정규화
  const normalizedQuery = searchQuery.trim();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(normalizedQuery);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [normalizedQuery]);

  const [infoState, setInfoState] = useState<CommunityListState>(() =>
    createInitialState(),
  );
  const [questionState, setQuestionState] = useState<CommunityListState>(() =>
    createInitialState(),
  );
  const [infoSortKey, setInfoSortKey] = useState<SortKey>('latest');
  const [questionSortKey, setQuestionSortKey] = useState<SortKey>('latest');
  const [infoTag, setInfoTag] = useState<string | null>(null);
  const [questionTag, setQuestionTag] = useState<string | null>(null);
  const [questionAdoptionFilter, setQuestionAdoptionFilter] = useState<string | null>(null);
  const [mainState, setMainState] = useState<{
    tagId?: number;
    tagName?: string;
    recommendedByTag: CommunityPostItem[];
    recommendedByInterest: CommunityPostItem[];
    waitingQuestions: CommunityPostItem[];
    isLoading: boolean;
    error: string | null;
    requestError?: RequestErrorKind;
    hasFetched: boolean;
  }>({
    tagId: undefined,
    tagName: undefined,
    recommendedByTag: [],
    recommendedByInterest: [],
    waitingQuestions: [],
    isLoading: false,
    error: null,
    hasFetched: false,
  });
  const requestSeq = useRef({ INFO: 0, QUESTION: 0 });
  const requestControllersRef = useRef<{
    INFO: AbortController | null;
    QUESTION: AbortController | null;
  }>({ INFO: null, QUESTION: null });
  const lastRequestRef = useRef<Record<'INFO' | 'QUESTION', ListQuery | null>>({
    // 다음 페이지에도 첫 요청의 검색어·정렬·태그를 그대로 재사용한다.
    INFO: null,
    QUESTION: null,
  });
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const infoStateRef = useRef(infoState);
  const questionStateRef = useRef(questionState);

  useEffect(() => {
    infoStateRef.current = infoState;
  }, [infoState]);

  useEffect(() => {
    questionStateRef.current = questionState;
  }, [questionState]);

  const setTabState = useCallback(
    (
      tab: Tab,
      updater: (previous: CommunityListState) => CommunityListState,
    ) => {
      if (tab === 'INFO') {
        setInfoState(updater);
      }
      if (tab === 'QUESTION') {
        setQuestionState(updater);
      }
    },
    [],
  );

  const getTabState = useCallback(
    (tab: Tab) => (tab === 'INFO' ? infoStateRef.current : questionStateRef.current),
    [],
  );

  // 탭별 목록을 서버에서 조회 (페이징 포함)
  const fetchCommunityPosts = useCallback(
    async (
      tab: 'INFO' | 'QUESTION',
      options: { append?: boolean; query?: ListQuery } = {},
    ) => {
      const isAppend = options.append ?? false;
      const state = getTabState(tab);
      const query = isAppend ? lastRequestRef.current[tab] : options.query;
      if (!query) return;

      if (isAppend && (!state.hasNext || state.isLoadingMore || state.isLoading)) {
        return;
      }

      if (isAppend) {
        // 최신순은 cursorId만, 나머지 정렬은 두 커서를 모두 보내야 한다.
        if (state.nextCursorId == null) return;
        if (query.sort !== 'LATEST' && state.nextCursorValue == null) return;
      } else {
        // 새 검색 조건은 이전 네트워크 요청과 기존 커서를 모두 폐기한다.
        requestControllersRef.current[tab]?.abort();
        lastRequestRef.current[tab] = query;
      }

      const controller = new AbortController();
      requestControllersRef.current[tab] = controller;
      const requestId = ++requestSeq.current[tab];

      setTabState(tab, (previous) => ({
        ...previous,
        isLoading: !isAppend,
        isLoadingMore: isAppend,
        error: null,
        requestError: undefined,
        showInquiryLink: false,
        items: isAppend ? previous.items : [],
        nextCursorId: isAppend ? previous.nextCursorId : null,
        nextCursorValue: isAppend ? previous.nextCursorValue : null,
        hasNext: isAppend ? previous.hasNext : false,
        hasFetched: isAppend && previous.hasFetched,
      }));

      try {
        const cursorParams = isAppend
          ? query.sort === 'LATEST'
            ? { cursorId: state.nextCursorId ?? undefined }
            : {
                cursorId: state.nextCursorId ?? undefined,
                cursorValue: state.nextCursorValue ?? undefined,
              }
          : {};
        const response = await getCommunityPosts({
          userId,
          tab,
          keyword: query.keyword || undefined,
          sort: query.sort,
          tagId: query.tagId,
          size: DEFAULT_PAGE_SIZE,
          ...cursorParams,
        }, { signal: controller.signal });

        if (controller.signal.aborted || requestId !== requestSeq.current[tab]) return;

        const page = response.data;

        setTabState(tab, (previous) => ({
          items: isAppend
            ? [
                ...previous.items,
                ...page.items.filter(
                  (item) => !previous.items.some((post) => post.postId === item.postId),
                ),
              ]
            : dedupePosts(page.items),
          nextCursorId: page.nextCursorId,
          nextCursorValue: page.nextCursorValue,
          hasNext: page.hasNext,
          hasFetched: true,
          isLoading: false,
          isLoadingMore: false,
          error: null,
          requestError: undefined,
          showInquiryLink: false,
        }));
      } catch (error) {
        if (controller.signal.aborted) return;
        if (requestId !== requestSeq.current[tab]) return;
        const axiosError = axios.isAxiosError(error) ? error : undefined;
        const code = axiosError ? getServerErrorCode(axiosError) : undefined;
        setTabState(tab, (previous) => ({
          ...previous,
          nextCursorId: isAppend ? null : previous.nextCursorId,
          nextCursorValue: isAppend ? null : previous.nextCursorValue,
          hasNext: isAppend ? false : previous.hasNext,
          isLoading: false,
          isLoadingMore: false,
          // 자동 페이지 추가는 기존 500 안내만 유지하고, 새 검색·탭·재시도는 공통 팝업을 쓴다.
          requestError: isAppend || shouldSkipLocalErrorUI(error, navigator.onLine)
            ? undefined
            : getRequestErrorKind(error),
          showInquiryLink: isAppend && axiosError?.response?.status === 500,
          error:
            code === COMMUNITY_ERROR_CODES.cursorExpired
              ? '목록 커서가 만료되어 새로고침이 필요해요.'
              : code === COMMUNITY_ERROR_CODES.invalidSearchKeyword
                ? '검색어를 다시 확인해 주세요.'
                : '커뮤니티 글을 불러오지 못했어요.',
        }));
      }
    },
    [getTabState, setTabState, userId],
  );

  useEffect(
    () => () => {
      requestControllersRef.current.INFO?.abort();
      requestControllersRef.current.QUESTION?.abort();
    },
    [],
  );

  const infoPostsFromApi = useMemo(
    () => infoState.items.map((post) => mapToInfoPost(post)),
    [infoState.items],
  );
  const questionPostsFromApi = useMemo(
    () => questionState.items.map((post) => mapToQuestionPost(post)),
    [questionState.items],
  );
  const recommendedPostsFromApi = useMemo(() => {
    const items =
      mainState.recommendedByTag.length > 0
        ? mainState.recommendedByTag
        : mainState.recommendedByInterest ?? [];
    return items.map((post) => mapToInfoPost(post));
  }, [mainState.recommendedByTag, mainState.recommendedByInterest]);
  const waitingQuestionsFromApi = useMemo(() => {
    const items = mainState.waitingQuestions ?? [];
    return items.map((post) => mapToQuestionPost(post));
  }, [mainState.waitingQuestions]);

  // 미리 가공된 파생 데이터 (추천 게시글, 미답변 질문)을 메모이즈
  const recommendedPosts = useMemo(() => recommendedPostsFromApi, [recommendedPostsFromApi]);

  const unansweredQuestions = useMemo(
    () => waitingQuestionsFromApi.filter((post) => post.answers === 0 || post.accessStatus === 'LOGIN_REQUIRED'),
    [waitingQuestionsFromApi],
  );

  useEffect(() => {
    document.body.classList.add('hide-scrollbar');
    document.documentElement.classList.add('hide-scrollbar');
    return () => {
      document.body.classList.remove('hide-scrollbar');
      document.documentElement.classList.remove('hide-scrollbar');
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (activeTab === 'info') {
        const state = getTabState('INFO');
        const apiSort = mapSortKeyToApiSort(infoSortKey);
        const tagId = infoTag ? mapTagNamesToIds([infoTag])[0] : undefined;
        const query: ListQuery = { keyword: debouncedQuery, sort: apiSort, tagId };
        const lastRequest = lastRequestRef.current.INFO;
        const isNewRequest =
          !lastRequest ||
          lastRequest.keyword !== query.keyword ||
          lastRequest.sort !== query.sort ||
          lastRequest.tagId !== query.tagId;
        if (isNewRequest || (!state.isLoading && state.items.length === 0 && !state.error)) {
          fetchCommunityPosts('INFO', { query });
        }
      }
      if (activeTab === 'question') {
        const state = getTabState('QUESTION');
        const apiSort = mapSortKeyToApiSort(questionSortKey);
        const tagId = questionTag ? mapTagNamesToIds([questionTag])[0] : undefined;
        const query: ListQuery = { keyword: debouncedQuery, sort: apiSort, tagId };
        const lastRequest = lastRequestRef.current.QUESTION;
        const isNewRequest =
          !lastRequest ||
          lastRequest.keyword !== query.keyword ||
          lastRequest.sort !== query.sort ||
          lastRequest.tagId !== query.tagId;
        if (isNewRequest || (!state.isLoading && state.items.length === 0 && !state.error)) {
          fetchCommunityPosts('QUESTION', { query });
        }
      }
      if (activeTab === 'all') {
        if (
          !mainState.isLoading &&
          !mainState.hasFetched &&
          !mainState.error
        ) {
          setMainState((previous) => ({
            ...previous,
            isLoading: true,
            error: null,
            requestError: undefined,
          }));
          getCommunityHome({ userId })
            .then((response) => {
              const recommendedByTag = response.data.recommendedByTag ?? [];
              const recommendedByInterest = response.data.recommendedByInterest ?? [];
              const waitingQuestions = response.data.waitingQuestions ?? [];
              setMainState({
                tagId: response.data.tagId ?? undefined,
                tagName: response.data.tagName ?? undefined,
                recommendedByTag,
                recommendedByInterest,
                waitingQuestions,
                isLoading: false,
                error: null,
                hasFetched: true,
              });
            })
            .catch((error: unknown) => {
              setMainState((previous) => ({
                ...previous,
                isLoading: false,
                error: '커뮤니티 메인 정보를 불러오지 못했어요.',
                requestError: shouldSkipLocalErrorUI(error, navigator.onLine) ? undefined : getRequestErrorKind(error),
                hasFetched: true,
              }));
            });
        }
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    debouncedQuery,
    infoSortKey,
    questionSortKey,
    infoTag,
    questionTag,
    fetchCommunityPosts,
    getTabState,
    mapTagNamesToIds,
    userId,
    mainState.isLoading,
    mainState.error,
    mainState.hasFetched,
  ]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || activeTab === 'all') return;
    const tab = activeTab === 'info' ? 'INFO' : 'QUESTION';
    const state = getTabState(tab);
    if (!state.hasNext || state.isLoading || state.isLoadingMore) return;

    // 목록 하단 접근 시 hasNext가 남아 있는 경우에만 다음 커서 페이지를 요청한다.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          fetchCommunityPosts(tab, { append: true });
        }
      },
      { rootMargin: '240px 0px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeTab, fetchCommunityPosts, getTabState, infoState, questionState]);

  const retryActiveList = () => {
    if (activeTab === 'all') {
      setMainState((previous) => ({ ...previous, error: null, hasFetched: false }));
      return;
    }

    // 잘못된 커서 등으로 실패하면 커서 없이 현재 조건의 첫 페이지부터 복구한다.
    const tab = activeTab === 'info' ? 'INFO' : 'QUESTION';
    const query = lastRequestRef.current[tab];
    if (query) void fetchCommunityPosts(tab, { query });
  };

  const activeListState = activeTab === 'all'
    ? mainState
    : activeTab === 'info' ? infoState : questionState;
  const tabListState = activeTab === 'info' ? infoState : questionState;
  const canShowEmptyList = tabListState.hasFetched && !tabListState.hasNext
    && !tabListState.error && normalizedQuery === debouncedQuery;

  const showInquiryLink = activeTab !== 'all' && (activeTab === 'info' ? infoState : questionState).showInquiryLink;

  const dismissServerErrorPopup = () => {
    // 오류 안내는 남기고, 현재 탭에서 실패한 요청의 팝업만 닫는다.
    if (activeTab === 'all') {
      setMainState((previous) => ({ ...previous, requestError: undefined }));
    } else {
      setTabState(activeTab === 'info' ? 'INFO' : 'QUESTION', (previous) => ({
        ...previous,
        requestError: undefined,
        showInquiryLink: false,
      }));
    }
  };

  // 현재 탭에 맞는 화면 반환
  const renderTab = () => {
    if (activeTab === 'info')
      return (
        <InfoTab
          posts={infoPostsFromApi}
          canShowEmptyList={canShowEmptyList}
          sortKey={infoSortKey}
          onSortChange={setInfoSortKey}
          selectedTag={infoTag}
          onTagChange={setInfoTag}
          isAdmin={isAdmin}
        />
      );
    if (activeTab === 'question')
      return (
        <QuestionTab
          posts={questionPostsFromApi}
          canShowEmptyList={canShowEmptyList}
          sortKey={questionSortKey}
          onSortChange={setQuestionSortKey}
          selectedTag={questionTag}
          onTagChange={setQuestionTag}
          adoptionFilter={questionAdoptionFilter}
          onAdoptionFilterChange={setQuestionAdoptionFilter}
          isAdmin={isAdmin}
        />
      );
    return (
      <MainTab
        tagName={userId ? mainState.tagName : '추천글'}
        recommendedPosts={recommendedPosts}
        unansweredQuestions={unansweredQuestions}
        onViewWaitingQuestions={() => {
          // 전체 탭의 대기 질문 진입은 질문 목록과 미채택 상태를 함께 보여준다.
          setQuestionAdoptionFilter('채택 전');
          setActiveTab('question');
        }}
      />
    );
  };

  return (
    <HeaderLayout
      showBottomNav={!isAdmin && !isAuthenticated}
      headerSlot={
        <div className='sticky top-0 z-50 bg-white'>
          {isSearchOpen && activeTab !== 'all' ? (
            <div className='px-[25px]'>
              {/* 검색 전후 헤더 높이를 같게 유지해 탭과 목록이 위아래로 흔들리지 않게 한다. */}
              <div className='mx-auto flex h-[50px] w-full min-w-0 max-w-[720px] items-center gap-[15px]'>
                <button
                  type='button'
                  onClick={() => {
                    setSearchQuery('');
                    setIsSearchOpen(false);
                  }}
                  aria-label='검색 닫기'
                  className='flex h-[28px] w-[28px] shrink-0 items-center justify-center'
                >
                  <Icon name='search' className='h-[24px] w-[24px]' style={{ color: 'var(--ColorBlack,#202023)' }} />
                </button>
                <input
                  type='text'
                  value={searchQuery}
                  maxLength={100}
                  onChange={(event) =>
                    setSearchQuery(sanitizeSearchKeyword(event.target.value))
                  }
                  placeholder={!userId && activeTab === 'question' ? '제목 검색' : '제목, 내용 검색'}
                  className='w-0 min-w-0 flex-1 bg-transparent text-r-16 text-[var(--ColorBlack,#202023)] placeholder:text-[var(--ColorGray2,#A1A1A1)] focus:outline-none'
                />
                <button
                  type='button'
                  onClick={() => {
                    setSearchQuery('');
                    setIsSearchOpen(false);
                  }}
                  aria-label='검색 닫기'
                  className='flex h-[24px] w-[24px] shrink-0 items-center justify-center'
                >
                  <Icon
                    name='x'
                    className='h-[24px] w-[24px]'
                    style={{ color: 'var(--ColorGray4,#A1A1A1)' }}
                  />
                </button>
              </div>
            </div>
          ) : (
            <MainHeader
              title='커뮤니티'
              largeTouchTarget
              leftIcon={isAdmin ? 'empty' : undefined}
              leftAction={{
                onClick: () => {
                  if (isAdmin) {
                    navigate(-1);
                    return;
                  }

                  navigate('/home', { replace: true });
                },
                ariaLabel: isAdmin ? '이전 화면으로 이동' : '홈으로 이동',
              }}
              rightActions={
                activeTab === 'all'
                  ? []
                  : [
                    {
                      icon: 'search',
                      onClick: () => setIsSearchOpen(true),
                      ariaLabel: '검색 열기',
                    },
                  ]
              }
            />
          )}
          <Tabs tabs={tabItems} activeId={activeTab} onChange={setActiveTab} />
        </div>
      }
    >
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {(activeTab !== 'all' || !mainState.error) && renderTab()}
        {activeListState.error && (
          <div role='alert' className='flex flex-col items-center gap-[8px] px-[25px] py-[15px] text-center text-r-14 text-[var(--Color_Red,#FF3838)]'>
            <span>{activeListState.error}</span>
            <button type='button' onClick={retryActiveList} className='text-m-14 text-[var(--ColorMain,#00C56C)]'>
              {activeTab === 'all' ? '다시 불러오기' : '처음부터 다시 불러오기'}
            </button>
          </div>
        )}
        {activeTab !== 'all' ? (
          <div ref={loadMoreRef} className='h-[24px]' aria-hidden='true' />
        ) : null}
      </div>
      {activeListState.error && (activeListState.requestError || showInquiryLink) && (
        <PopUp
          isOpen
          type='error'
          requestError={activeListState.requestError}
          showInquiryLink={showInquiryLink}
          title={activeListState.error}
          content='서버 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.'
          onClick={dismissServerErrorPopup}
        />
      )}
    </HeaderLayout>
  );
};
