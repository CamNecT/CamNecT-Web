import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { viewChatRequestDetail, viewChatRequestList, viewChatRoomDetail } from '../../api/chat';
import { axiosInstance } from '../../api/axiosInstance';
import { viewGifticonProduct } from '../../api/gifticon';
import {
  requestNotificationRead,
  requestNotificationReadAll,
  requestNotifications,
} from '../../api/notifications';
import type { ApiResponse, CommunityPostCommentResponse } from '../../api-types/communityApiTypes';
import type { NotificationListResponse } from '../../api-types/notificationApiTypes';
import { EmptyState } from '../../components/EmptyState';
import PopUp from '../../components/Pop-up';
import { getRequestErrorKind } from '../../components/requestErrorPopup';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { MainHeader } from '../../layouts/headers/MainHeader';
import { useAuthStore } from '../../store/useAuthStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { shouldSkipLocalErrorUI } from '../../utils/getGlobalNetworkErrorType';
import {
  notificationIconAssets,
  type NotificationItem,
  type NotificationType,
} from './notificationData';
import { mapNotificationResponseToItems } from './notificationMapper';
import { resolveNotificationDestination } from './notificationRouting';
import { getNotificationErrorPopupConfig, type NotificationErrorPopupConfig as PopUpConfig } from './utils/notificationError';

const resolveUserIdParam = (value: string | number | null | undefined) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : trimmed;
};

const getErrorStatus = (error: unknown) => {
  if (!error || typeof error !== 'object') return null;
  const response = (error as { response?: { status?: number } }).response;
  return typeof response?.status === 'number' ? response.status : null;
};

// 알림 종류별로 사용자가 다음 행동을 알 수 있도록 이동 실패 문구를 구체화한다.
const getFallbackNavigationPopUpConfig = (notification?: NotificationItem): PopUpConfig => {
  if (!notification) {
    return {
      title: '알림으로 이동할 수 없어요',
      content: '연결된 화면을 열 수 없어요.',
    };
  }

  switch (notification.type) {
    case 'coffeeChatRequest':
    case 'coffeeChatAccepted':
      return {
        title: '커피챗을 열 수 없어요',
        content:
          '요청이 취소되었거나 종료된 커피챗이에요.',
      };
    case 'chatMessageReceived':
      return {
        title: '채팅방을 열 수 없어요',
        content:
          '이미 종료되었거나 나간 채팅방이에요.',
      };
    case 'comment':
    case 'reply':
    case 'commentAccepted':
      return {
        title: '게시글을 확인할 수 없어요',
        content:
          '게시글이나 댓글이 삭제되었을 수 있어요.',
      };
    case 'followingPosted':
      return {
        title: '새 게시글을 열 수 없어요',
        content:
          '삭제되었거나 볼 수 없는 게시글이에요.',
      };
    case 'teamApplicationReceived':
    case 'teamRecruitAccepted':
      return {
        title: '모집 글을 확인할 수 없어요',
        content:
          '모집이 종료되었거나 삭제된 글이에요.',
      };
    case 'pointUse':
    case 'pointEarn':
      return {
        title: '포인트 내역을 열 수 없어요',
        content:
          '연결된 포인트 내역을 찾을 수 없어요.',
      };
    default:
      return {
        title: '알림으로 이동할 수 없어요',
        content:
          '연결된 화면을 열 수 없어요.',
      };
  }
};

// 서버 검증 실패와 앱 내부에서 만든 이동 불가 사유를 같은 팝업 형태로 맞춘다.
const getNavigationErrorPopUpConfig = (
  error: unknown,
  notification?: NotificationItem,
): PopUpConfig => {
  const config = (error as { popUpConfig?: PopUpConfig })?.popUpConfig;
  if (config) return config;

  const requestError = getRequestErrorKind(error);
  if (requestError) return { requestError };

  const status = getErrorStatus(error);
  if (status === 403) {
    return {
      title: '알림 내용을 볼 수 없어요',
      content:
        '이 알림과 연결된 화면을 볼 권한이 없어요.',
    };
  }
  if (status === 404) {
    return getFallbackNavigationPopUpConfig(notification);
  }
  return getFallbackNavigationPopUpConfig(notification);
};

const createNavigationError = (popUpConfig: PopUpConfig) => ({ popUpConfig });

const getDestinationPathname = (destination: string) => {
  try {
    return new URL(destination, window.location.origin).pathname;
  } catch {
    return destination.split('?')[0] ?? destination;
  }
};

const getPathId = (pathname: string, pattern: RegExp) => {
  const match = pathname.match(pattern);
  return match?.[1] ? Number(match[1]) : null;
};

const isSameOriginDestination = (destination: string) => {
  try {
    const url = new URL(destination, window.location.origin);
    return url.origin === window.location.origin;
  } catch {
    return false;
  }
};

const getCoffeeChatRequestId = (notification: NotificationItem) => {
  if (notification.type !== 'coffeeChatRequest') return null;

  const { requestId, link } = notification;
  if (requestId && Number.isSafeInteger(requestId) && requestId > 0) return requestId;
  if (!link || !isSameOriginDestination(link)) return null;
  const linkedId = getPathId(getDestinationPathname(link), /^\/chat\/requests\/(\d+)$/);
  return linkedId && Number.isSafeInteger(linkedId) ? linkedId : null;
};

const applyReadIds = (response: NotificationListResponse, readIds: ReadonlySet<string>) => {
  const { items } = response.data;
  if (!items.some((item) => !item.read && readIds.has(String(item.id)))) return response;

  return {
    ...response,
    data: {
      ...response.data,
      items: items.map((item) => readIds.has(String(item.id)) ? { ...item, read: true } : item),
    },
  };
};

const getDestinationSearchParams = (destination: string) => {
  try {
    return new URL(destination, window.location.origin).searchParams;
  } catch {
    const query = destination.split('?')[1] ?? '';
    return new URLSearchParams(query);
  }
};

const isStaticAppPath = (pathname: string) => {
  return [
    '/home',
    '/home/notices',
    '/chat',
    '/chat/requests',
    '/community',
    '/shop',
  ].includes(pathname);
};

const titleMap: Record<NotificationType, string> = {
  coffeeChatRequest: '커피챗 요청',
  pointUse: '포인트 사용',
  pointEarn: '포인트 적립',
  reply: '답글',
  comment: '댓글',
  commentAccepted: '댓글 채택',
  followingPosted: '새 게시글',
  teamApplicationReceived: '팀 지원 신청',
  coffeeChatAccepted: '커피챗 수락',
  teamRecruitAccepted: '팀 모집 수락',
  chatMessageReceived: '새 메시지',
  default: '알림',
};

const formatPoints = (points: number) => points.toLocaleString('ko-KR');

const getIconSvg = (type: NotificationType) => {
  if (type === 'pointUse') {
    return notificationIconAssets.find((icon) => icon.type === 'pointUse')?.svg;
  }
  if (type === 'pointEarn') {
    return notificationIconAssets.find((icon) => icon.type === 'pointEarn')?.svg;
  }
  return notificationIconAssets.find((icon) => icon.type === 'default')?.svg;
};

const renderContent = (notification: NotificationItem) => {
  switch (notification.type) {
    case 'coffeeChatRequest':
      if (notification.message) {
        return (
          <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
            {notification.message}
          </p>
        );
      }
      return (
        <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
          {notification.name}님께서 커피챗을 요청하였습니다.
        </p>
      );
    case 'pointUse':
      if (notification.message) {
        return (
          <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
            {notification.message}
          </p>
        );
      }
      return (
        <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
          {formatPoints(notification.points)}p 사용 완료!
        </p>
      );
    case 'pointEarn':
      if (notification.message) {
        return (
          <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
            {notification.message}
          </p>
        );
      }
      return (
        <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
          +{formatPoints(notification.points)}p 적립 완료!
        </p>
      );
    case 'commentAccepted':
      return (
        <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
          내 댓글이 채택되었어요. 지금바로 확인해보세요!
        </p>
      );
    case 'reply':
      if (notification.message) {
        return (
          <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
            {notification.message}
          </p>
        );
      }
      return (
        <div className="text-r-14 text-[var(--ColorGray3,#646464)]">
          <span className="block truncate">{notification.parentComment}</span>
          <span className="block truncate">
            새로운 답글이 달렸어요: {notification.replyContent}
          </span>
        </div>
      );
    case 'comment':
      if (notification.message) {
        return (
          <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
            {notification.message}
          </p>
        );
      }
      return (
        <div className="text-r-14 text-[var(--ColorGray3,#646464)]">
          <span className="block truncate">{notification.postTitle}</span>
          <span className="block truncate">
            새로운 댓글이 달렸어요: {notification.commentContent}
          </span>
        </div>
      );
    case 'followingPosted':
    case 'teamApplicationReceived':
    case 'coffeeChatAccepted':
    case 'teamRecruitAccepted':
    case 'chatMessageReceived':
    case 'default':
      return (
        <p className="text-r-14 text-[var(--ColorGray3,#646464)]">
          {notification.message}
        </p>
      );
    default:
      return null;
  }
};

const renderIcon = (notification: NotificationItem) => {
  // 1. 포인트 또는 새 게시글 알림은 서버에서 이미지를 주더라도 무조건 전용 SVG(또는 기본 로고) 아이콘을 우선함
  if (
    notification.type === 'pointUse' ||
    notification.type === 'pointEarn' ||
    notification.type === 'followingPosted'
  ) {
    const svg = getIconSvg(notification.type);
    return (
      <div
        className="h-[50px] w-[50px]"
        aria-hidden
        dangerouslySetInnerHTML={{ __html: svg ?? '' }}
      />
    );
  }

  // 2. 프로필 이미지가 있고, 서버에서 주는 기본값(default.png)이 아닌 경우에만 이미지 렌더링
  if (
    notification.profileImageUrl &&
    !notification.profileImageUrl.includes('default.png')
  ) {
    return (
      <img
        src={notification.profileImageUrl}
        alt={`${notification.name || '유저'} 프로필`}
        className="h-[50px] w-[50px] rounded-full object-cover bg-[#ECECEC]"
      />
    );
  }

  // 3. 그 외에는 기본 로고 SVG 아이콘 출력
  const svg = getIconSvg(notification.type);

  return (
    <div
      className="h-[50px] w-[50px]"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: svg ?? '' }}
    />
  );
};

// 알림 클릭 전에 대상 리소스가 아직 접근 가능한지 확인해 빈 화면 이동을 막는다.
const validateNotificationDestination = async (
  destination: string,
  userId: string | number,
) => {
  if (!isSameOriginDestination(destination)) {
    throw createNavigationError(getFallbackNavigationPopUpConfig());
  }

  const pathname = getDestinationPathname(destination);
  const searchParams = getDestinationSearchParams(destination);
  const numericUserId = Number(userId);

  const communityPostId = getPathId(pathname, /^\/community\/post\/(\d+)$/);
  if (communityPostId) {
    await axiosInstance.get(`/api/community/posts/${communityPostId}`, {
      params: { userId: numericUserId },
    });

    const commentId = searchParams.get('commentId');
    if (commentId) {
      const response = await axiosInstance.get<ApiResponse<CommunityPostCommentResponse[]>>(
        `/api/community/posts/${communityPostId}/comments`,
      );
      const hasComment = response.data.data.some(
        (comment) => String(comment.commentId) === commentId,
      );

      if (!hasComment) {
        throw createNavigationError({
          title: '댓글을 확인할 수 없어요',
          content:
            '댓글이 삭제되었거나 볼 수 없는 상태예요.',
        });
      }
    }
    return;
  }

  const chatRequestId = getPathId(pathname, /^\/chat\/requests\/(\d+)$/);
  if (chatRequestId) {
    await viewChatRequestDetail({
      userId: numericUserId,
      requestId: chatRequestId,
    });
    return;
  }

  const chatRoomId = getPathId(pathname, /^\/chat\/(\d+)$/);
  if (chatRoomId) {
    const response = await viewChatRoomDetail({
      userId: numericUserId,
      roomId: chatRoomId,
    });

    if (response.data.closed || response.data.opponentExited) {
      throw createNavigationError({
        title: '커피챗을 열 수 없어요',
        content:
          '이미 종료되었거나 나간 커피챗이에요.',
      });
    }
    return;
  }

  const gifticonProductId = getPathId(pathname, /^\/shop\/(\d+)$/);
  if (gifticonProductId) {
    await viewGifticonProduct({ productId: gifticonProductId });
    return;
  }

  if (isStaticAppPath(pathname)) {
    return;
  }

  throw createNavigationError(getFallbackNavigationPopUpConfig());
};

export const NotificationPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [popUpConfig, setPopUpConfig] = useState<PopUpConfig | null>(null);
  const [dismissedErrorAt, setDismissedErrorAt] = useState<number | null>(null);
  const [hasDismissedEntryError, setHasDismissedEntryError] = useState(false);
  const [pendingListAction, setPendingListAction] = useState(0);
  // 직접 실행한 읽음 작업은 한 번에 하나만 진행한다.
  const pendingActionRef = useRef(false);
  const attemptedAutoReadIds = useRef(new Set<string>());
  const [pendingReadId, setPendingReadId] = useState<string | null>(null);
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);
  const userId = useAuthStore((state) => state.user?.id);
  const userIdParam = resolveUserIdParam(userId);
  const hasValidUserId = userIdParam !== null;
  const items = useNotificationStore((state) => state.items);
  const markAsRead = useNotificationStore((state) => state.markAsRead);
  const setItems = useNotificationStore((state) => state.setItems);

  const notificationsQueryKey = useMemo(() => ['notifications', userIdParam], [userIdParam]);
  const { data: notificationResponse, dataUpdatedAt, error: notificationError, errorUpdatedAt, isLoading, isLoadingError, isFetching, refetch } = useQuery({
    queryKey: notificationsQueryKey,
    queryFn: async () => {
      const response = await requestNotifications({ userId: userIdParam as string | number, size: 20 });
      const cached = queryClient.getQueryData<NotificationListResponse>(notificationsQueryKey);
      // 읽음 처리 전에 시작된 목록 응답이 도착해도 이미 저장된 읽음 상태를 유지한다.
      const readIds = new Set(cached?.data.items.filter((item) => item.read).map((item) => String(item.id)));
      return applyReadIds(response, readIds);
    },
    enabled: hasValidUserId,
    staleTime: 30 * 1000,
  });

  const mappedItems = useMemo(() => mapNotificationResponseToItems(notificationResponse), [notificationResponse]);
  const hasCoffeeChatRequests = mappedItems.some((item) => getCoffeeChatRequestId(item) !== null);
  const { data: waitingRequestIds, isLoading: isCheckingCoffeeChatRequests, isPlaceholderData } = useQuery({
    queryKey: ['notificationCoffeeChatRequests', userIdParam, dataUpdatedAt],
    queryFn: async () => {
      const response = await viewChatRequestList({ userId: Number(userIdParam), type: 'COFFEE_CHAT' });
      return new Set(response.data.chatRequestList.map((request) => request.requestId));
    },
    enabled: hasValidUserId && hasCoffeeChatRequests,
    // 목록을 갱신하는 동안 이미 표시한 대기 요청이 깜빡이지 않게 한다.
    placeholderData: (previous, query) => query?.queryKey[1] === userIdParam ? previous : undefined,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const isWaitingForCoffeeChatCheck = hasCoffeeChatRequests && isCheckingCoffeeChatRequests;
  const visibleItems = items.filter((item) => {
    const requestId = getCoffeeChatRequestId(item);
    if (requestId === null) return true;
    if (isWaitingForCoffeeChatCheck) return false;
    return waitingRequestIds?.has(requestId) ?? true;
  });

  useEffect(() => {
    if (!notificationResponse) return;
    setItems(mappedItems);
  }, [notificationResponse, mappedItems, setItems]);

  const confirmNotificationsRead = useCallback((ids: ReadonlySet<string>) => {
    const cachedList = queryClient.getQueryState<NotificationListResponse>(notificationsQueryKey);
    if (!cachedList?.data) return;

    // 목록 조회 시각을 유지해 읽음 반영만으로 대기 목록을 다시 요청하지 않는다.
    const updatedList = applyReadIds(cachedList.data, ids);
    if (updatedList !== cachedList.data) {
      queryClient.setQueryData(notificationsQueryKey, updatedList, { updatedAt: cachedList.dataUpdatedAt });
    }
    if (resolveUserIdParam(useAuthStore.getState().user?.id) === userIdParam) {
      markAsRead(ids);
    }
  }, [markAsRead, notificationsQueryKey, queryClient, userIdParam]);

  const autoReadKey = ['notificationAutoRead', userIdParam];
  const pendingAutoReads = useIsMutating({ mutationKey: autoReadKey, exact: true });
  const { mutate: autoReadNotifications } = useMutation({
    mutationKey: autoReadKey,
    mutationFn: async ({ userId, ids }: { userId: string | number; ids: string[] }) => {
      const results = await Promise.allSettled(ids.map((id) => requestNotificationRead({ userId, id })));
      return new Set(ids.filter((_, index) => results[index].status === 'fulfilled'));
    },
    onSuccess: (readIds, { userId }) => {
      if (readIds.size === 0) return;
      confirmNotificationsRead(readIds);
      void queryClient.invalidateQueries({ queryKey: ['notificationsUnreadCount', userId] });
    },
  });

  useEffect(() => {
    if (userIdParam === null || !waitingRequestIds || isPlaceholderData || isFetching || pendingAutoReads) return;

    const attempted = attemptedAutoReadIds.current;
    const unreadIds = mappedItems.filter((item) => {
      const requestId = getCoffeeChatRequestId(item);
      return requestId !== null && !waitingRequestIds.has(requestId) && !item.isRead && !attempted.has(item.id);
    }).map((item) => item.id);
    if (unreadIds.length === 0) return;

    unreadIds.forEach((id) => attempted.add(id));
    autoReadNotifications({ userId: userIdParam, ids: unreadIds });
  }, [autoReadNotifications, isFetching, isPlaceholderData, mappedItems, pendingAutoReads, userIdParam, waitingRequestIds]);

  const queryErrorConfig = useMemo(() => {
    if (pendingListAction || dismissedErrorAt === errorUpdatedAt) return null;
    // 오프라인 안내는 전역 배너에 맡기되 서버 코드별 안내와 조회 재시도는 유지한다.
    if (shouldSkipLocalErrorUI(notificationError, navigator.onLine)) return null;
    const requestError = getRequestErrorKind(notificationError);
    if (isLoadingError && requestError && (isFetching || hasDismissedEntryError)) return null;
    return getNotificationErrorPopupConfig(notificationError, 'list', isLoadingError);
  }, [notificationError, errorUpdatedAt, dismissedErrorAt, hasDismissedEntryError, isFetching, isLoadingError, pendingListAction]);

  const retryNotifications = async () => {
    setPendingListAction((count) => count + 1);
    setPopUpConfig(null);
    try {
      const result = await refetch();
      setDismissedErrorAt(result.errorUpdatedAt);
      if (!shouldSkipLocalErrorUI(result.error, navigator.onLine)) {
        setPopUpConfig(getNotificationErrorPopupConfig(result.error, 'list', true));
      }
    } finally {
      setPendingListAction((count) => count - 1);
    }
  };

  const refreshReadNotifications = async (hasActionError = false) => {
    // 읽음 저장 후 이동이 실패했으면, 저장 후 목록 갱신에서 두 번째 팝업을 열지 않는다.
    if (hasActionError) setPendingListAction((count) => count + 1);
    try {
      void queryClient.invalidateQueries({ queryKey: ['notificationsUnreadCount', userIdParam] });
      await queryClient.invalidateQueries({ queryKey: notificationsQueryKey });
    } finally {
      if (hasActionError) {
        const updatedAt = queryClient.getQueryState(notificationsQueryKey)?.errorUpdatedAt;
        if (updatedAt) setDismissedErrorAt(updatedAt);
        setPendingListAction((count) => count - 1);
      }
    }
  };

  const handleNotificationClick = async (notification: NotificationItem) => {
    if (pendingActionRef.current) return;
    pendingActionRef.current = true;
    let didMarkAsRead = false;
    let hasActionError = false;
    try {
      setPopUpConfig(null);
      const destination = resolveNotificationDestination(notification);

      // 저장 중에는 화면에만 읽음을 반영한다.
      if (!notification.isRead && hasValidUserId) {
        setPendingReadId(notification.id);

        try {
          await requestNotificationRead({
            userId: userIdParam as string | number,
            id: notification.id,
          });
          confirmNotificationsRead(new Set([notification.id]));
          didMarkAsRead = true;
        } catch (error) {
          // 오프라인 안내는 전역 배너에 맡긴다.
          if (shouldSkipLocalErrorUI(error, navigator.onLine)) return;
          setPopUpConfig(getNotificationErrorPopupConfig(error, 'read', true));
          return;
        } finally {
          setPendingReadId(null);
        }
      }

      if (notification.type === 'pointUse' || notification.type === 'pointEarn') {
        return;
      }

      if (!destination) {
        hasActionError = true;
        setPopUpConfig(getFallbackNavigationPopUpConfig(notification));
        return;
      }

      try {
        if (hasValidUserId) {
          await validateNotificationDestination(destination, userIdParam as string | number);
        }
      } catch (error) {
        hasActionError = true;
        if (shouldSkipLocalErrorUI(error, navigator.onLine)) return;
        setPopUpConfig(getNavigationErrorPopUpConfig(error, notification));
        return;
      }

      navigate(destination);
    } finally {
      if (didMarkAsRead) void refreshReadNotifications(hasActionError);
      pendingActionRef.current = false;
    }
  };

  const handleMarkAllAsRead = async () => {
    if (!hasValidUserId || pendingActionRef.current) return;

    if (!items.some((item) => !item.isRead)) return;

    setPopUpConfig(null);
    pendingActionRef.current = true;
    setIsMarkingAllRead(true);

    // 진행 상태는 화면에만 반영해 실패해도 동시에 저장된 자동 읽음을 보존한다.
    const unreadIds = new Set(items.filter((item) => !item.isRead).map((item) => item.id));

    try {
      await requestNotificationReadAll({
        userId: userIdParam as string | number,
      });

      confirmNotificationsRead(unreadIds);
      void refreshReadNotifications();
    } catch (error) {
      if (!shouldSkipLocalErrorUI(error, navigator.onLine)) {
        setPopUpConfig(getNotificationErrorPopupConfig(error, 'readAll', true));
      }
    } finally {
      pendingActionRef.current = false;
      setIsMarkingAllRead(false);
    }
  };

  const activePopUpConfig = popUpConfig ?? queryErrorConfig;
  const hasUnreadNotifications = items.some((item) => !item.isRead);

  return (
    <HeaderLayout
      headerSlot={
        <MainHeader
          title="알림"
          rightElement={
            visibleItems.length > 0 || hasUnreadNotifications ? (
              <button
                type="button"
                className="text-m-16 text-[var(--ColorGray4,#A1A1A1)] disabled:cursor-default disabled:opacity-50"
                onClick={handleMarkAllAsRead}
                disabled={isMarkingAllRead || !hasUnreadNotifications}
              >
                모두 읽음
              </button>
            ) : null
          }
        />
      }
    >
      <section className="w-full flex-1 bg-white flex flex-col">
        {notificationError && (
          <div role="alert" className="px-[25px] py-[20px] text-center">
            <p className="text-r-14">알림을 불러오지 못했어요.</p>
            <button
              type="button"
              className="mt-[10px] text-m-16 disabled:opacity-50"
              disabled={isFetching || pendingListAction > 0}
              onClick={() => void retryNotifications()}
            >
              {isFetching ? '불러오는 중' : '다시 시도'}
            </button>
          </div>
        )}
        {visibleItems.length > 0 ? (
          visibleItems.map((notification) => (
            <div
              key={notification.id}
              className={`grid min-h-[70px] w-full grid-cols-[50px_minmax(0,1fr)] items-center gap-[13px] px-[25px] py-[10px] border-t border-[var(--Color_Gray_B,#ECECEC)] last:border-b ${
                notification.isRead || isMarkingAllRead || pendingReadId === notification.id
                  ? 'bg-white'
                  : 'bg-[var(--ColorSub2,#F2FCF8)]'
              }`}
              role="button"
              tabIndex={0}
              onClick={() => handleNotificationClick(notification)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  handleNotificationClick(notification);
                }
              }}
            >
              {renderIcon(notification)}
              <div className="flex min-w-0 flex-col gap-[4px]">
                <div className="flex items-start justify-between gap-[8px]">
                  <p className="min-w-0 truncate text-sb-14 text-[var(--ColorBlack,#202023)]">
                    [{titleMap[notification.type]}]
                  </p>
                  <span className="shrink-0 text-r-12 text-[var(--ColorGray3,#646464)]">
                    {notification.dateLabel}
                  </span>
                </div>
                {renderContent(notification)}
              </div>
            </div>
          ))
        ) : (
          !isLoading && !isWaitingForCoffeeChatCheck && !notificationError && (
            <EmptyState message="아직 도착한 알림이 없어요" />
          )
        )}
      </section>
      {activePopUpConfig && (
        <PopUp
          isOpen={!!activePopUpConfig}
          type="error"
          requestError={activePopUpConfig.requestError}
          showInquiryLink={activePopUpConfig.showInquiryLink}
          title={activePopUpConfig.title}
          content={activePopUpConfig.content}
          onClick={() => {
            setPopUpConfig(null);
            setDismissedErrorAt(errorUpdatedAt);
            if (!popUpConfig && queryErrorConfig?.requestError) setHasDismissedEntryError(true);
          }}
        />
      )}
    </HeaderLayout>
  );
};
