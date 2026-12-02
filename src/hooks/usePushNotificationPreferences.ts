import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PushNotificationPreferences } from "../api-types/pushApiTypes";
import { getPushNotificationPreferences, updatePushNotificationPreferences } from "../api/push";
import { type AuthUser, useAuthStore } from "../store/useAuthStore";

// 계정별 전체 푸시 알림 설정을 구분하기 위한 조회 캐시 키
const preferencesKey = (userId: string | undefined) => ["pushNotificationPreferences", userId] as const;

// 환경설정에서 미리 조회한 값을 푸시 알림 화면에서 재사용
export const pushNotificationPreferencesOptions = (userId: string | undefined) => queryOptions({
    queryKey: preferencesKey(userId),
    queryFn: async ({ signal }) => {
        const response = await getPushNotificationPreferences(signal);
        return response.data;
    },
    staleTime: 10 * 1000, // 탭으로 이동하는 동안 같은 설정을 다시 조회하지 않음
});

// 전체 푸시 알림 설정 조회/저장 훅 (GET/PATCH /api/me/notification-preferences)
export const usePushNotificationPreferences = (shouldFetchPreferences = true) => {
    const user = useAuthStore((state) => state.isAuthenticated ? state.user : null);
    const queryClient = useQueryClient(); // 저장 성공 후 조회 캐시를 최신화

    // 1. 전체 푸시 알림 설정 조회 [GET]
    const preferencesQuery = useQuery({
        ...pushNotificationPreferencesOptions(user?.id),
        // 설정 값을 표시하는 화면에서 로그인한 계정의 설정을 조회
        enabled: shouldFetchPreferences && !!user?.id,
    });

    // 2. 전체 푸시 알림 설정 저장 [PATCH] (isSavingPreferences : 진행 여부 확인)
    const { mutateAsync, isPending: isSavingPreferences } = useMutation({
        mutationKey: ["updatePushNotificationPreferences", user?.id],
        scope: { id: `pushNotificationPreferences:${user?.id}` }, // 같은 계정의 저장 요청이 겹치면 한 번에 하나씩
        mutationFn: async ({ preferences, requestedBy }: {
            preferences: PushNotificationPreferences; // 설정 (서버에 전달)
            requestedBy: AuthUser | null; // 유저
        }) => {
            // 실제 요청을 보내기 전에 로그인이 바뀐 경우 -> 이전 요청 중단
            if (!requestedBy?.id || useAuthStore.getState().user !== requestedBy) {
                throw new Error("로그인 세션이 변경되어 푸시 설정을 저장할 수 없습니다.");
            }

            // PATCH 응답에서 서버에 실제로 저장된 설정을 반환
            const response = await updatePushNotificationPreferences(preferences);
            return response.data;
        },
        onSuccess: async (preferences, { requestedBy }) => {
            // 응답을 기다리는 중 로그인이 바뀌었으면 캐시 반영 중단
            if (!requestedBy || useAuthStore.getState().user !== requestedBy) return;

            const queryKey = preferencesKey(requestedBy.id);
            // 저장 전에 시작된 조회가 저장 응답을 덮어쓰지 않도록 취소
            await queryClient.cancelQueries({ queryKey, exact: true });

            // 조회 취소를 기다리는 동안에도 로그인이 바뀔 수 있어 쓰기 직전에 다시 확인
            if (useAuthStore.getState().user === requestedBy) {
                queryClient.setQueryData(queryKey, preferences);
            }
        },
    });

    // 전체 알림 on/off PATCH 함수
    // 저장을 누른 시점의 사용자를 설정값과 함께 전달
    const savePreferences = (preferences: PushNotificationPreferences) =>
        mutateAsync({ preferences, requestedBy: user });

    return { preferencesQuery, savePreferences, isSavingPreferences };
};
