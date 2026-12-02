import { Fragment, useEffect, useRef, useState, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Category from '../../components/Category';
import BottomSheetIcon from '../../components/BottomSheetModal/Icon';
import PopUp from '../../components/Pop-up';
import BottomSheetModal from '../../components/BottomSheetModal/BottomSheetModal';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { MainHeader } from '../../layouts/headers/MainHeader';
import type { ActivityPostStatus } from '../../types/activityPage/activityPageTypes';
import { formatPostDisplayDate } from './utils/post';
import { useAuthStore } from '../../store/useAuthStore';
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from '@tanstack/react-query';
import {
  closeActivity,
  createActivityComment,
  deleteActivity,
  deleteActivityComment,
  getActivityCommentReplies,
  getActivityComments,
  getActivityDetail,
  getTags,
  toggleActivityBookmark,
  updateActivityComment,
} from '../../api/activityApi';
import { mapDetailToActivityPost } from './utils/activityMapper';
import defaultProfileImg from "../../assets/image/defaultProfileImg.png"
import ImagePopUp from '../../components/ImagePopUp';
import { LinkifiedText } from '../../components/LinkifiedText';
import ReportModal from '../../components/report/ReportModal';
import { isAdminUserId } from '../../utils/admin';
import { BottomChat } from '../../layouts/BottomChat/BottomChat';
import CommentListItem from '../community/components/CommentItem';
import { useCommentActions } from '../community/hooks/useCommentActions';
import { mapFlatCommentsToTree } from '../../utils/communityMapper';
import type { CommentItem } from '../../types/community';
import type { ActivityCommentItem, ActivityCommentListResponse } from '../../api-types/activityApiTypes';
import { useCommunityErrorPopup } from '../community/hooks/useCommunityErrorPopup';
import GuestLoginModal from '../../components/guest/GuestLoginModal';
import GuestContentBlur from '../../components/guest/GuestContentBlur';

const DEFAULT_PROFILE_IMAGE = defaultProfileImg;
const REPLY_PAGE_SIZE = 20;

// '답글 더보기'로 추가 조회한 답글과 다음 조회 커서
type LoadedReplyPage = {
  items: ActivityCommentItem[];
  nextCursorId: number | null;
  hasNext: boolean;
};

type OptionId = 'copy-url' | 'report-post' | 'edit-post' | 'delete-post';

type OptionItem = {
  id: OptionId;
  icon: 'writing' | 'trash' | 'link' | 'report';
  label: string;
};

const ActivityPostPage = () => {
  const { postId } = useParams();
  const navigate = useNavigate();
  const authUser = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const userRole = authUser?.role;
  const isAdmin = userRole === 'ADMIN';
  // 비회원은 userId 없이 공개 상세 조회 (작성자·북마크·내 글 여부는 서버가 제외)
  const userId = isAuthenticated && authUser?.id ? parseInt(authUser.id) : null;
  const activityId = postId ? parseInt(postId) : null;

  const { data: detailResponse, isLoading, isError } = useQuery({
    // 비회원 응답(작성자·북마크 제외)이 로그인 후 회원 화면에 남지 않도록 캐시를 분리
    queryKey: userId === null ? ['activityDetail', activityId, 'guest'] : ['activityDetail', activityId],
    queryFn: () => getActivityDetail(userId, activityId!),
    enabled: !!activityId,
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

  if (isLoading || !tagData) {
    return (
      <PopUp
        type="loading"
        isOpen={true}
      />
    );
  }

  if (isError || !detailResponse?.data) {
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

  const selectedPost = mapDetailToActivityPost(detailResponse.data, tagIdToNameMap);

  return (
    <ActivityPostContent 
      key={selectedPost.id} 
      selectedPost={selectedPost}
      isMine={detailResponse.data.isMine}
      isAdmin={isAdmin}
      activityId={activityId!}
      userId={userId}
      initialIsBookmarked={detailResponse.data.isBookmarked}
      initialStatus={detailResponse.data.activity.status}
    />
  );
};

type ActivityPostContentProps = {
  selectedPost: ReturnType<typeof mapDetailToActivityPost>;
  isMine: boolean;
  isAdmin: boolean;
  activityId: number;
  userId: number | null; // 비회원은 null
  initialIsBookmarked: boolean;
  initialStatus: 'OPEN' | 'CLOSED';
};

const ActivityPostContent = ({ 
  selectedPost,
  isMine,
  isAdmin,
  activityId,
  userId,
  initialIsBookmarked,
  initialStatus,
 }: ActivityPostContentProps) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<ActivityPostStatus>(initialStatus);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [isOptionOpen, setIsOptionOpen] = useState(false);
  const [isDeletePopupOpen, setIsDeletePopupOpen] = useState(false);
  const [isCloseRecruitPopupOpen, setIsCloseRecruitPopupOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(initialIsBookmarked);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string | null>(null);
  const [selectedComment, setSelectedComment] = useState<CommentItem | null>(null);
  const [isCommentOptionOpen, setIsCommentOptionOpen] = useState(false);
  const [isCommentDeletePopupOpen, setIsCommentDeletePopupOpen] = useState(false);
  // 신고할 댓글 (모달을 열 때마다 새로 마운트해 이전 입력이 남지 않도록 대상 단위로 관리)
  const [reportComment, setReportComment] = useState<CommentItem | null>(null);
  const isAdminAuthor = isAdminUserId(selectedPost.author.id);

  // 비회원 - 상태/제목만 보여주고 작성자/본문/댓글은 블러 처리
  const isGuest = userId === null;
  const [isGuestModalOpen, setIsGuestModalOpen] = useState(false);
  const { errorPopup, showCommunityError, closeCommunityError } = useCommunityErrorPopup();

  const {
    data: commentPages,
    isLoading: isLoadingComments,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch: refetchComments,
  } = useInfiniteQuery({
    queryKey: ['activityComments', activityId],
    queryFn: async ({ pageParam }) => {
      try {
        return await getActivityComments(activityId, {
          ...(pageParam ? { cursorId: pageParam } : {}),
          size: 20,
        });
      } catch (error) {
        showCommunityError(error, 'commentList');
        throw error;
      }
    },
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.data.hasNext ? (lastPage.data.nextCursorId ?? undefined) : undefined,
    retry: false,
  });

  // 루트 댓글별로 답글 더보기에서 추가 조회한 답글 (댓글 목록은 루트당 답글을 최대 20개까지만 포함)
  const [loadedReplies, setLoadedReplies] = useState<Record<number, LoadedReplyPage>>({});
  const [loadingReplyParentId, setLoadingReplyParentId] = useState<number | null>(null);
  // 답글 작성 직후 이어서 조회할 때 최신 추가 조회 결과를 읽기 위한 참조
  const loadedRepliesRef = useRef(loadedReplies);
  useEffect(() => {
    loadedRepliesRef.current = loadedReplies;
  }, [loadedReplies]);
  // 추가 조회 결과를 비운 뒤 늦게 도착한 답글 더보기 응답을 버리기 위한 값 (비울 때마다 증가)
  const replyGenerationRef = useRef(0);

  // 댓글 목록 응답의 루트별 답글 추가 조회 정보
  const serverReplyPages = useMemo(() => {
    const pages = new Map<number, LoadedReplyPage>();
    (commentPages?.pages ?? []).forEach((page) => {
      (page.data.replyPages ?? []).forEach((replyPage) => {
        pages.set(replyPage.parentCommentId, {
          items: [],
          nextCursorId: replyPage.nextCursorId,
          hasNext: replyPage.hasNext,
        });
      });
    });
    return pages;
  }, [commentPages]);

  // 추가 조회한 적이 있으면 그 결과를, 없으면 댓글 목록 응답 기준으로 다음 답글 조회 정보를 판단
  const getReplyPage = (parentCommentId: number) =>
    loadedReplies[parentCommentId] ?? serverReplyPages.get(parentCommentId);

  const handleLoadMoreReplies = async (parentCommentId: number) => {
    const replyPage = getReplyPage(parentCommentId);
    if (!replyPage?.hasNext || replyPage.nextCursorId === null || loadingReplyParentId !== null) return;

    setLoadingReplyParentId(parentCommentId);
    const generation = replyGenerationRef.current;
    try {
      const response = await getActivityCommentReplies(activityId, parentCommentId, {
        cursorId: replyPage.nextCursorId,
        size: REPLY_PAGE_SIZE,
      });
      // 응답을 기다리는 동안 추가 조회 결과가 비워졌다면, 이 응답을 붙이면 중간 답글이 빠지므로 무시
      if (generation !== replyGenerationRef.current) return;
      setLoadedReplies((prev) => ({
        ...prev,
        [parentCommentId]: {
          items: [...(prev[parentCommentId]?.items ?? []), ...response.data.items],
          nextCursorId: response.data.nextCursorId,
          hasNext: response.data.hasNext,
        },
      }));
    } catch (error) {
      showCommunityError(error, 'commentList');
    } finally {
      setLoadingReplyParentId(null);
    }
  };

  // 작성/수정/삭제 후 댓글 목록을 다시 불러오면 해당 스레드의 추가 조회 결과를 비우고 서버의 replyPages 기준으로 다시 제공
  const resetLoadedRepliesOf = (commentId: number) => {
    replyGenerationRef.current += 1;
    setLoadedReplies((prev) => {
      const parentId = prev[commentId]
        ? commentId
        : Object.keys(prev)
            .map(Number)
            .find((id) => prev[id].items.some((reply) => reply.commentId === commentId));
      if (parentId === undefined) return prev;

      const next = { ...prev };
      delete next[parentId];
      return next;
    });
  };

  // 답글 수정 후에는 개수나 순서가 바뀌지 않으므로, 펼쳐 둔 답글은 유지하고 수정한 내용만 반영
  const updateLoadedReplyContent = (commentId: number, content: string) => {
    setLoadedReplies((prev) => {
      const parentId = Object.keys(prev)
        .map(Number)
        .find((id) => prev[id].items.some((reply) => reply.commentId === commentId));
      if (parentId === undefined) return prev;

      return {
        ...prev,
        [parentId]: {
          ...prev[parentId],
          items: prev[parentId].items.map((reply) =>
            reply.commentId === commentId ? { ...reply, content } : reply,
          ),
        },
      };
    });
  };

  // 답글 작성 후 방금 쓴 답글이 보이도록, 화면에 있는 마지막 답글 다음부터 이어서 조회
  const revealCreatedReply = async (
    rootId: number,
    createdId: number,
    latestPages: ActivityCommentListResponse[],
  ) => {
    const previewReplies = latestPages
      .flatMap((page) => page.data.items)
      .filter((item) => item.parentCommentId === rootId);
    let knownReplies = [...previewReplies, ...(loadedRepliesRef.current[rootId]?.items ?? [])];
    // 이미 화면에 있으면 추가 조회 없이 종료
    if (knownReplies.some((reply) => reply.commentId === createdId)) return;
    const generation = replyGenerationRef.current;

    setLoadingReplyParentId(rootId);
    try {
      // 그사이 다른 답글이 많이 달린 경우를 고려해 새 답글이 나올 때까지 이어서 조회
      for (let count = 0; count < 5; count += 1) {
        if (knownReplies.some((reply) => reply.commentId === createdId)) return;
        const lastReply = knownReplies[knownReplies.length - 1];
        if (!lastReply) return;

        const response = await getActivityCommentReplies(activityId, rootId, {
          cursorId: lastReply.commentId,
          size: REPLY_PAGE_SIZE,
        });
        if (generation !== replyGenerationRef.current) return;

        knownReplies = [...knownReplies, ...response.data.items];
        setLoadedReplies((prev) => ({
          ...prev,
          [rootId]: {
            items: [...(prev[rootId]?.items ?? []), ...response.data.items],
            nextCursorId: response.data.nextCursorId,
            hasNext: response.data.hasNext,
          },
        }));
        if (!response.data.hasNext) return;
      }
    } catch (error) {
      // 답글 작성은 이미 성공했으므로 이어서 조회만 실패 안내 (답글 더보기로 다시 볼 수 있음)
      showCommunityError(error, 'commentList');
    } finally {
      setLoadingReplyParentId(null);
    }
  };

  const commentItemsFromApi = useMemo(() => {
    const seen = new Set<number>();
    const isNew = (comment: ActivityCommentItem) => {
      if (seen.has(comment.commentId)) return false;
      seen.add(comment.commentId);
      return true;
    };
    // 추가 조회한 답글은 미리보기 답글 뒤에 이어 붙여 트리에서 작성순을 유지
    return [
      ...(commentPages?.pages ?? []).flatMap((page) => page.data.items.filter(isNew)),
      ...Object.values(loadedReplies).flatMap((replyPage) => replyPage.items.filter(isNew)),
    ];
  }, [commentPages, loadedReplies]);

  const commentTree = useMemo(
    () => mapFlatCommentsToTree(commentItemsFromApi as ActivityCommentItem[]),
    [commentItemsFromApi],
  );

  const {
    isSubmittingComment,
    commentContent,
    setCommentContent,
    commentCount,
    sortedComments,
    editingCommentId,
    editingCommentContent,
    setEditingCommentContent,
    highlightedCommentId,
    replyTarget,
    replyFocusToken,
    handleReplyClick,
    handleSubmitComment,
    handleSaveEdit,
    handleCancelEdit,
    deleteComment,
    startEditingComment,
    formatCommentDisplayDate,
  } = useCommentActions({
    currentUser: null,
    initialComments: commentTree,
    resetKey: String(activityId),
    isLockedQuestion: false,
    isQuestionPost: false,
    isAdopted: false,
    onSubmitCommentApi: async ({ content, parentCommentId }) => {
      try {
        const numericParentId = parentCommentId ? Number(parentCommentId) : null;
        const validParentId =
          numericParentId !== null && Number.isInteger(numericParentId) && numericParentId > 0
            ? numericParentId
            : null;
        const created = await createActivityComment(activityId, {
          content,
          parentCommentId: validParentId,
        });
        const { data: latestComments } = await refetchComments();
        // 펼쳐 둔 답글은 유지하고 방금 쓴 답글을 이어서 조회
        if (validParentId !== null) {
          await revealCreatedReply(validParentId, created.data.commentId, latestComments?.pages ?? []);
        }
        return true;
      } catch (error) {
        showCommunityError(error, 'commentCreate');
        return false;
      }
    },
    onDeleteCommentApi: async (commentId) => {
      const numericCommentId = Number(commentId);
      if (!Number.isInteger(numericCommentId) || numericCommentId < 1) return;
      try {
        await deleteActivityComment(numericCommentId);
        await refetchComments();
        resetLoadedRepliesOf(numericCommentId);
      } catch (error) {
        showCommunityError(error, 'commentDelete');
      }
    },
    onUpdateCommentApi: async ({ commentId, content }) => {
      const numericCommentId = Number(commentId);
      if (!Number.isInteger(numericCommentId) || numericCommentId < 1) return;
      try {
        await updateActivityComment(numericCommentId, { content });
        await refetchComments();
        updateLoadedReplyContent(numericCommentId, content);
      } catch (error) {
        showCommunityError(error, 'commentUpdate');
      }
    },
  });
  
  //북마크 토글
  const bookmarkMutation = useMutation({
    mutationFn: () => toggleActivityBookmark(userId!, activityId),
    onMutate: () => {
      setIsBookmarked((prev) => !prev);
    },
    onError: () => {
      setIsBookmarked((prev) => !prev); //낙관적 업데이트
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activityDetail', activityId] });
    },
  });

  //삭제 -> 동아리/스터디에서만 사용됨
  const deleteMutation = useMutation({
    mutationFn: () => deleteActivity(userId!, activityId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['activityList'] });
      navigate(-1);
    },
  });

  //모집 중지
  const closeMutation = useMutation({
    mutationFn: () => closeActivity(userId!, activityId),
    onSuccess: () => {
      setStatus('CLOSED');
      queryClient.invalidateQueries({ queryKey: ['activityDetail', activityId] });
      queryClient.invalidateQueries({ queryKey: ['activityList'] });
    },
  });

  const optionItems: OptionItem[] = isAdmin
  ? [
      { id: 'delete-post', icon: 'trash', label: '게시글 삭제' },
    ]
    : isMine
      ? [
          { id: 'edit-post', icon: 'writing', label: '게시글 수정' },
          { id: 'delete-post', icon: 'trash', label: '게시글 삭제' },
        ]
      : [
          { id: 'copy-url', icon: 'link', label: 'URL 복사' },
          ...(!isAdminAuthor
            ? [{ id: 'report-post' as const, icon: 'report' as const, label: '게시글 신고' }]
            : []),
        ];

  const handleOptionClick = async (item: OptionItem) => {
    if (item.id === 'copy-url') {
      const postUrl = `${window.location.origin}/activity/post/${activityId}`;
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
    if (item.id === 'report-post') {
      if (isGuest) setIsGuestModalOpen(true);
      else setIsReportModalOpen(true);
    }
    if (item.id === 'edit-post') navigate(`/activity/edit/${activityId}`, {replace:true});
    if (item.id === 'delete-post') setIsDeletePopupOpen(true);
    setIsOptionOpen(false);
  };

  const statusLabel = status === 'CLOSED' ? '모집 완료' : '모집 중';

  const handleOpenCommentOptions = (comment: CommentItem) => {
    setSelectedComment(comment);
    setIsCommentOptionOpen(true);
  };

  const selectedCommentIsMine = selectedComment?.author.id === String(userId);
  const selectedCommentIsAdmin = selectedComment
    ? isAdminUserId(selectedComment.author.id)
    : false;
  const canReportSelectedComment = !selectedCommentIsMine && !selectedCommentIsAdmin;

  const handleCommentOptionClick = (action: 'profile' | 'edit' | 'delete' | 'report') => {
    setIsCommentOptionOpen(false);
    if (!selectedComment) return;

    if (action === 'profile') {
      if (selectedCommentIsMine || selectedCommentIsAdmin) return;
      navigate(`/alumni/profile/${selectedComment.author.id}`, {
        state: { author: selectedComment.author },
      });
      return;
    }
    if (action === 'edit' && selectedCommentIsMine) {
      startEditingComment(selectedComment.id);
      return;
    }
    if (action === 'report' && canReportSelectedComment) {
      setReportComment(selectedComment);
      return;
    }
    if (action === 'delete' && (selectedCommentIsMine || isAdmin)) {
      setIsCommentDeletePopupOpen(true);
    }
  };

  // 루트 댓글의 답글이 더 있으면 답글 목록 아래에 답글 더보기 표시
  const renderReplyMoreButton = (comment: CommentItem) => {
    const parentCommentId = Number(comment.id);
    if (!getReplyPage(parentCommentId)?.hasNext) return null;

    return (
      <div className='border-b border-gray-150 bg-gray-100'>
        <button
          type='button'
          disabled={loadingReplyParentId !== null}
          onClick={() => void handleLoadMoreReplies(parentCommentId)}
          className='w-full text-m-12-hn text-gray-750 disabled:opacity-50 py-[10px]'
        >
          {loadingReplyParentId === parentCommentId ? '답글을 불러오는 중...' : '답글 더보기'}
        </button>
      </div>
    );
  };

  const renderComment = (comment: CommentItem, isReply = false): React.ReactNode => (
    <Fragment key={comment.id}>
      <CommentListItem
        comment={comment}
        isReply={isReply}
        isQuestionPost={false}
        isAdopted={false}
        showAdoptButton={false}
        isHighlighted={highlightedCommentId === comment.id}
        isEditing={editingCommentId === comment.id}
        editingContent={editingCommentId === comment.id ? editingCommentContent : comment.content}
        onEditingChange={setEditingCommentContent}
        onSaveEdit={handleSaveEdit}
        onCancelEdit={handleCancelEdit}
        onOpenCommentOptions={handleOpenCommentOptions}
        onOpenAdoptPopup={() => undefined}
        onReplyClick={handleReplyClick}
        formatDate={formatCommentDisplayDate}
        renderReply={(reply) => renderComment(reply, true)}
      />
      {!isReply && renderReplyMoreButton(comment)}
    </Fragment>
  );



  // 상태 배지·제목·북마크 수·작성일
  const titleBlock = (
     <div className='flex flex-col items-start gap-[20px]'>
       <div
        className={`inline-flex min-w-[68px] items-center justify-center rounded-[30px] border px-[12px] py-[4px] text-r-16 ${
          status === 'CLOSED'
            ? 'border-[var(--ColorGray2,#A1A1A1)] text-[var(--ColorGray2,#A1A1A1)]'
            : 'border-[var(--ColorMain,#00C56C)] text-[var(--ColorMain,#00C56C)]'
        }`}
      >
        {statusLabel}
      </div>
      <div className='flex flex-col gap-[13px]'>
        <div className='text-[24px] font-bold leading-[130%] text-black'>
          {selectedPost.title}
        </div>
        <div className='flex flex-wrap items-center gap-[10px] text-[12px] text-[var(--ColorGray3,#646464)]'>
          <div className='flex items-center gap-[3px]'>
            <svg viewBox='0 0 11 12' fill='none' className='w-[11px] h-[12px]'>
              <path 
                d='M9.22867 0.697692C9.962 0.775908 10.5 1.3558 10.5 2.03286V11.5L5.5 9.20853L0.5 11.5V2.03286C0.5 1.3558 1.03733 0.775908 1.77133 0.697692C4.24879 0.434103 6.75121 0.434103 9.22867 0.697692Z' 
                stroke='#646464' 
                strokeLinecap='round' 
                strokeLinejoin='round'
              />
            </svg>
            <span>{selectedPost.saveCount}</span>
          </div>
          <span className='text-[var(--ColorGray2,#A1A1A1)]'>
            {formatPostDisplayDate(selectedPost.createdAt)}
          </span>
        </div>
      </div>
    </div>
  );

  // 작성자 정보 (프로필/커피챗)
  const authorBlock = (
    <div className='flex justify-between gap-[12px] border-b border-[#ECECEC] pb-[15px] sm:flex-row sm:items-center '>
      <button
        type='button'
        disabled={isMine || isAdminAuthor}
        className='flex items-center text-left'
        onClick={() =>
          navigate(`/alumni/profile/${selectedPost.author.id}`, {
            state: {
              author: {
                name: selectedPost.author.name,
                major: selectedPost.author.major,
                studentId: selectedPost.author.studentId,
                profileImageUrl: selectedPost.author.profileImageUrl,
              },
            },
          })
        }
      >
        <div className='flex items-center gap-[10px]'>
          <img
            src={selectedPost.author.profileImageUrl ?? DEFAULT_PROFILE_IMAGE}
            alt={`${selectedPost.author.name} 프로필`}
            onError={(e) => {
              e.currentTarget.onerror = null; //이미지 깨짐 방지
              e.currentTarget.src = DEFAULT_PROFILE_IMAGE;
            }}
            className='h-[32px] w-[32px] rounded-full object-cover'
          />
          <div className='flex flex-col gap-[4px]'>
            <div className='text-[14px] font-semibold text-[var(--ColorBlack,#202023)]'>
              {selectedPost.author.name}
            </div>
            <div className='text-[12px] text-[var(--ColorGray3,#646464)]'>
              {selectedPost.author.major
                ? `${selectedPost.author.major} ${selectedPost.author.studentId.slice(2,4)}학번`
                : '전공이 설정되지 않았어요'}
            </div>
          </div>
        </div>
      </button>
      {!isMine && !isAdminAuthor && (<button
        type='button'
        className='inline-flex items-center justify-center rounded-[10px] border border-[var(--ColorMain,#00C56C)] px-[10px] py-[6px] text-[12px] font-normal text-[var(--ColorMain,#00C56C)]'
        onClick={() =>
          navigate(`/alumni/profile/${selectedPost.author.id}?coffeeChat=1`, {
            state: {
              author: {
                name: selectedPost.author.name,
                major: selectedPost.author.major,
                studentId: selectedPost.author.studentId,
                profileImageUrl: selectedPost.author.profileImageUrl,
              },
            },
          })
        }
      >
        커피챗 보내기
      </button>)}
    </div>
  );

  // 본문/이미지/태그
  const contentBlock = (
    <div className='flex flex-col gap-[20px]'>
      <div className='text-[16px] leading-[160%] text-[var(--ColorGray3,#646464)] whitespace-pre-wrap break-keep [overflow-wrap:anywhere]'>
        <LinkifiedText text={selectedPost.content ?? ''} />
      </div>
      {selectedPost.postImages && selectedPost.postImages.length > 0 && (
        <div className='mt-[30px] -mr-5 overflow-x-auto sm:-mr-[25px]'>
          <div className='flex w-max gap-[5px] pr-[20px]'>
            {selectedPost.postImages.map((imageUrl: string, index: number) => {
              const imageKey = `${selectedPost.id}-image-${index + 1}`;
              if (failedImages[imageKey]) {
                return (
                  <div
                    key={imageKey}
                    className='h-[150px] w-[150px] shrink-0 rounded-[5px] bg-[#D9D9D9]'
                    aria-label='이미지 불러오기 실패'
                  />
                );
              }
              return (
                <img
                  key={imageKey}
                  src={imageUrl}
                  alt={`${selectedPost.title} 이미지 ${index + 1}`}
                  className='h-[150px] w-[150px] shrink-0 rounded-[5px] object-cover'
                  onClick={() => setSelectedImageUrl(imageUrl)}
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [imageKey]: true }))
                  }
                />
              );
            })}
          </div>
        </div>
      )}
      <div className='flex flex-wrap gap-[5px]'>
        {selectedPost.categories.map((category: string) => (
          <Category key={category} label={category} />
        ))}
      </div>
    </div>
  );

  // 댓글 목록
  const commentsSection = (
    <section className='flex flex-col'>
      <div className='px-[25px] pb-[15px] pt-[20px] text-[16px] font-semibold text-[var(--ColorBlack,#202023)]'>
        댓글 ({commentCount})
      </div>
      {isLoadingComments ? (
        <div className='flex items-center justify-center px-[25px] py-[30px] text-m-14 text-[var(--ColorGray2,#A1A1A1)]'>
          댓글을 불러오는 중...
        </div>
      ) : (
        <div className='flex flex-col'>
          {sortedComments.length === 0 ? (
            <div className='flex items-center justify-center px-[25px] py-[30px] text-m-14 text-[var(--ColorGray2,#A1A1A1)]'>
              첫 댓글을 작성해 보세요
            </div>
          ) : (
            sortedComments.map((comment) => renderComment(comment))
          )}
          {hasNextPage ? (
            <button
              type='button'
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
              className='mx-[25px] my-[15px] rounded-[10px] border border-[var(--ColorGray1,#ECECEC)] py-[10px] text-m-14 text-[var(--ColorGray3,#646464)] disabled:opacity-50'
            >
              {isFetchingNextPage ? '댓글을 불러오는 중...' : '댓글 더 보기'}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );

  return (
    <HeaderLayout
      headerSlot={
        <MainHeader
          title='대외활동'
          leftAction={{onClick: () => navigate(-1)}}
          rightActions={[
            { icon: 'more_menu', onClick: () => setIsOptionOpen(true), ariaLabel: '게시글 옵션 열기' },
          ]}
        />
      }
    >
      <div className='flex w-full justify-center bg-white'>
         <div className={`flex w-full max-w-[720px] flex-col sm:px-[25px] ${isGuest ? '' : 'pb-[90px]'}`}>
           {isGuest ? (
            <>
              <section className='flex flex-col px-5 pb-[35px] pt-[22px] sm:px-[25px]'>
                {titleBlock}
              </section>
              {/* 비회원 - 작성자/본문/댓글을 한 번에 블러 처리 */}
              <GuestContentBlur className='min-h-[360px] max-h-[600px]'>
                <section className='flex flex-col gap-[35px] border-b border-[#ECECEC] px-5 pb-[30px] sm:px-[25px]'>
                  {authorBlock}
                  {contentBlock}
                </section>
                {commentsSection}
              </GuestContentBlur>
            </>
          ) : (
            <>
              <section className='flex flex-col gap-[35px] border-b border-[#ECECEC] px-5 pb-[30px] pt-[22px] sm:px-[25px]'>
                {titleBlock}
                {authorBlock}
                {contentBlock}
              </section>

              {isMine ? (
                <div className='border-b border-[#ECECEC] px-[25px] py-[20px]'>
                  <button
                    type='button'
                    onClick={() => setIsCloseRecruitPopupOpen(true)}
                    disabled={status === 'CLOSED'}
                    className={`text-b-16-hn flex h-[44px] w-full items-center justify-center rounded-[10px] disabled:cursor-not-allowed ${
                      status === 'CLOSED'
                        ? 'bg-gray-300 text-white'
                        : 'bg-[#FFEFEF] text-red'
                    }`}
                  >
                    {status === 'CLOSED' ? '모집 완료됨' : '모집 완료하기'}
                  </button>
                </div>
              ) : null}

              {commentsSection}
            </>
          )}

        </div>
      </div>

      {!isGuest && (
        <BottomChat
          content={commentContent}
          onChange={setCommentContent}
          onSubmit={handleSubmitComment}
          disabled={isSubmittingComment}
          replyTargetName={replyTarget?.name}
          focusToken={replyFocusToken}
          maxLength={5000}
          showLike={false}
          isSaved={isBookmarked}
          onSaveChange={() => bookmarkMutation.mutate()}
        />
      )}

      <BottomSheetModal isOpen={isOptionOpen} onClose={() => setIsOptionOpen(false)} height='auto'>
        <div className='flex flex-col px-[clamp(16px,6vw,25px)] pt-[30px] pb-[max(50px,env(safe-area-inset-bottom,0px))]'>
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

      <BottomSheetModal
        isOpen={isCommentOptionOpen}
        onClose={() => setIsCommentOptionOpen(false)}
        height='auto'
      >
        <div className='flex flex-col px-[clamp(16px,6vw,25px)] pb-[max(50px,env(safe-area-inset-bottom,0px))] pt-[30px]'>
          <div className='flex flex-col divide-y divide-[var(--ColorGray1,#ECECEC)]'>
            {selectedCommentIsMine ? (
              <button
                type='button'
                onClick={() => handleCommentOptionClick('edit')}
                className='flex items-center gap-[15px] py-[15px] text-left'
              >
                <BottomSheetIcon name='writing' />
                <span className='text-[16px] font-medium text-[var(--ColorGray3,#646464)]'>
                  댓글 수정
                </span>
              </button>
            ) : !selectedCommentIsAdmin ? (
              <button
                type='button'
                onClick={() => handleCommentOptionClick('profile')}
                className='flex items-center gap-[15px] py-[15px] text-left'
              >
                <BottomSheetIcon name='account' />
                <span className='text-[16px] font-medium text-[var(--ColorGray3,#646464)]'>
                  작성자 프로필 보기
                </span>
              </button>
            ) : null}
            {canReportSelectedComment ? (
              <button
                type='button'
                onClick={() => handleCommentOptionClick('report')}
                className='flex items-center gap-[15px] py-[15px] text-left'
              >
                <BottomSheetIcon name='report' />
                <span className='text-[16px] font-medium text-[var(--ColorGray3,#646464)]'>
                  댓글 신고
                </span>
              </button>
            ) : null}
            {selectedCommentIsMine || isAdmin ? (
              <button
                type='button'
                onClick={() => handleCommentOptionClick('delete')}
                className='flex items-center gap-[15px] py-[15px] text-left'
              >
                <BottomSheetIcon name='trash' />
                <span className='text-[16px] font-medium text-red'>댓글 삭제</span>
              </button>
            ) : null}
          </div>
        </div>
      </BottomSheetModal>

      <PopUp
        isOpen={isCloseRecruitPopupOpen}
        type='info'
        title='모집을 완료하시겠습니까?'
        content={'모집 완료 후에는 다시 모집 중 상태로 변경할 수 없습니다.'}
        onLeftClick={() => setIsCloseRecruitPopupOpen(false)}
        onRightClick={() => {setIsCloseRecruitPopupOpen(false); closeMutation.mutate();}}
      />

      <PopUp
        isOpen={isDeletePopupOpen}
        type='warning'
        title='정말 삭제하시겠습니까?'
        content='삭제된 내용은 복구 불가능합니다.'
        onLeftClick={() => {setIsDeletePopupOpen(false); deleteMutation.mutate();}}
        onRightClick={() => setIsDeletePopupOpen(false)}
      />

      <PopUp
        isOpen={isCommentDeletePopupOpen}
        type='warning'
        title='댓글을 삭제하시겠습니까?'
        content='삭제된 댓글은 복구할 수 없습니다.'
        onLeftClick={() => {
          if (selectedComment) deleteComment(selectedComment.id);
          setIsCommentDeletePopupOpen(false);
        }}
        onRightClick={() => setIsCommentDeletePopupOpen(false)}
      />

      <PopUp
        isOpen={Boolean(errorPopup)}
        type={errorPopup?.type ?? 'error'}
        title={errorPopup?.title ?? ''}
        content={errorPopup?.content ?? ''}
        rightButtonText='확인'
        onClick={closeCommunityError}
      />

      {!isAdminAuthor && (
        <ReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          reportedUserId={Number(selectedPost.author.id)}
          reportedUserName={selectedPost.author.name}
          reportedPostId={activityId}
          postType="ACTIVITY"
        />
      )}

      {reportComment && (
        <ReportModal
          isOpen={true}
          onClose={() => setReportComment(null)}
          reportedUserId={Number(reportComment.author.id)}
          reportedUserName={reportComment.author.name}
          reportedPostId={Number(reportComment.id)}
          postType="ACTIVITY_COMMENT"
        />
      )}
      <GuestLoginModal isOpen={isGuestModalOpen} onClose={() => setIsGuestModalOpen(false)} />

      <ImagePopUp
        isOpen={Boolean(selectedImageUrl)}
        imageUrl={selectedImageUrl}
        onClose={() => setSelectedImageUrl(null)}
      />
    </HeaderLayout>
  );
};

export default ActivityPostPage;
