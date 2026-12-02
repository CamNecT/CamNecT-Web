import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { recordActivityView } from '../../../api/activityApi';

// 로그인한 사용자가 대외활동 상세 화면을 열 때 조회수 증가 API를 한 번만 호출
export const useRecordActivityView = (activityId: number | null, enabled: boolean) => {
  const queryClient = useQueryClient();
  // 같은 글에 대해 다시 렌더링되거나 StrictMode로 effect가 두 번 실행돼도 중복 호출하지 않도록 기록
  const recordedIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || activityId === null || recordedIdRef.current === activityId) return;
    recordedIdRef.current = activityId;

    recordActivityView(activityId)
      // 올라간 조회수가 화면에 반영되도록 상세를 다시 조회 (GET은 조회수를 올리지 않음)
      .then(() => queryClient.invalidateQueries({ queryKey: ['activityDetail', activityId] }))
      // 조회수 집계 실패는 상세 화면 이용에 영향을 주지 않도록 무시
      .catch(() => {});
  }, [activityId, enabled, queryClient]);
};
