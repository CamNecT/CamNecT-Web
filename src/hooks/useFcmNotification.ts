import { getId } from 'firebase/installations';
import { getToken, onMessage } from 'firebase/messaging';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { registerFcmToken } from '../api/push';
import { getFirebaseMessaging, installations, registerFirebaseMessagingWorker } from '../shared/firebase';
import { type AuthUser, useAuthStore } from '../store/useAuthStore';
import { type BrowserPushPermission, type PushUnsupportedReason, getBrowserPushPermission } from '../utils/pushDevicePermission';

type PushDeviceStatus =
    | 'checking'
    | 'connected'
    | 'off'
    | 'registration-failed'
    | 'blocked'
    | 'install-required'
    | PushUnsupportedReason;

type PushDeviceContextValue = (
    | { status: Exclude<PushDeviceStatus, PushUnsupportedReason> }
    | { status: 'unsupported'; unsupportedReason: PushUnsupportedReason }
) & {
    allowNotifications: () => Promise<boolean>;
};

// App에서 한 번 만든 현재 기기 푸시 상태를 환경설정·홈 화면에서 같이 사용
export const PushDeviceContext = createContext<PushDeviceContextValue | null>(null);

const getInactiveStatus = (permission: Exclude<BrowserPushPermission, 'granted'>) => {
    if (permission === 'default') return 'off';
    if (permission === 'denied') return 'blocked';
    return permission;
};

// 현재 로그인 세션의 기기 등록 상태 관리 및 포그라운드 FCM 구독
export const useFcmNotification = (isReady: boolean): PushDeviceContextValue => {
    const user = useAuthStore((state) => state.isAuthenticated ? state.user : null);
    const queryClient = useQueryClient();
    const [device, setDevice] = useState<{ user: AuthUser; status: PushDeviceStatus } | null>(null); // 상태를 계정과 함께 저장 (계정이 바뀌면 이전 계정 상태를 쓰지 않기 위함)
    const allowForSession = useRef<(() => Promise<boolean>) | null>(null); // 버튼 클릭을 현재 세션의 권한 요청에 연결

    useEffect(() => {
        if (!isReady || !user?.id) return;

        // 로그아웃·계정 전환 시 진행 중인 등록 요청을 끊고, 늦게 온 응답이 새 계정 상태를 덮지 않도록 확인
        const controller = new AbortController();
        const { signal } = controller;
        const isCurrentSession = () => !signal.aborted && useAuthStore.getState().user === user;
        let status: PushDeviceStatus | undefined;
        let isConnecting = false; // focus와 visibilitychange가 같이 와도 토큰 발급은 한 번만 실행
        let isMessagingSupported = true; // 브라우저 API와 별개로 FCM이 실행 가능한지 확인
        let unsubscribe: (() => void) | undefined;
        const readPermission = () => getBrowserPushPermission(isMessagingSupported);

        const updateStatus = (next: PushDeviceStatus) => {
            if (!isCurrentSession() || status === next) return;
            status = next;
            setDevice({ user, status: next });
        };

        // 1. 자동 확인은 기존 권한만 읽고, 직접 누른 경우에만 권한 창을 표시
        const syncDevice = async (shouldRequestPermission = false): Promise<boolean> => {
            if (!isCurrentSession() || isConnecting) return false;

            const permission = readPermission();
            if (permission !== 'granted' && !(permission === 'default' && shouldRequestPermission)) {
                updateStatus(getInactiveStatus(permission));
                return false;
            }

            // 성공은 세션 내에 재사용하고 실패한 연결은 사용자가 눌렀을 때 재시도
            if (status === 'connected') return true;
            if (!shouldRequestPermission && status === 'registration-failed') return false;

            isConnecting = true;
            updateStatus('checking');
            try {
                if (permission === 'default') {
                    // iOS는 사용자 클릭 안에서 바로 권한을 요청해야 함
                    const result = await Notification.requestPermission();
                    if (result !== 'granted') {
                        updateStatus(getInactiveStatus(result));
                        return false;
                    }
                }

                if (!isCurrentSession()) return false;
                const messaging = await getFirebaseMessaging();
                if (!messaging) {
                    updateStatus('browser-unsupported');
                    return false;
                }

                await registerFirebaseMessagingWorker();
                const registration = await navigator.serviceWorker.ready;
                if (!isCurrentSession()) return false;

                // 2. 준비 중 권한이 바뀌었을 수 있어 FCM이 토큰을 발급하기 직전에 다시 확인
                const currentPermission = readPermission();
                if (currentPermission !== 'granted') {
                    updateStatus(getInactiveStatus(currentPermission));
                    return false;
                }

                const token = await getToken(messaging, {
                    vapidKey: import.meta.env.VITE_FCM_VAPID_KEY,
                    serviceWorkerRegistration: registration,
                });
                const deviceId = await getId(installations); // 로그아웃에서 보내는 것과 같은 설치 ID
                if (!isCurrentSession()) return false;
                if (!token) throw new Error('FCM 토큰을 발급받지 못했습니다.');

                await registerFcmToken({ deviceId, platform: 'WEB', token }, signal);
                if (!isCurrentSession()) return false;
                const savedPermission = readPermission();
                updateStatus(savedPermission === 'granted' ? 'connected' : getInactiveStatus(savedPermission));
                return savedPermission === 'granted';
            } catch (error) {
                if (!isCurrentSession()) return false;
                console.warn('푸시 기기 연결 실패:', error);
                const latestPermission = readPermission();
                updateStatus(latestPermission === 'granted' || latestPermission === 'default'
                    ? 'registration-failed'
                    : getInactiveStatus(latestPermission));
                return false;
            } finally {
                isConnecting = false;
            }
        };

        // 3. 로그인 직후와 설정에서 앱으로 돌아왔을 때 자동 확인
        const syncOnReturn = () => {
            if (document.visibilityState === 'visible') void syncDevice();
        };

        allowForSession.current = () => syncDevice(true);
        queueMicrotask(() => { void syncDevice(); });
        window.addEventListener('focus', syncOnReturn);
        document.addEventListener('visibilitychange', syncOnReturn);

        // 4. FCM 미지원이면 미지원 상태로 전환, 지원하면 앱을 보고 있을 때 온 푸시로 알림함·안 읽은 개수 갱신
        void getFirebaseMessaging().then((messaging) => {
            if (!isCurrentSession()) return;
            if (!messaging) {
                isMessagingSupported = false;
                void syncDevice();
                return;
            }

            unsubscribe = onMessage(messaging, () => {
                if (!isCurrentSession()) return;
                void queryClient.invalidateQueries({ queryKey: ['notificationsUnreadCount'] });
                void queryClient.invalidateQueries({ queryKey: ['notifications'] });
            });
        });

        return () => {
            // 이전 로그인에서 진행 중인 요청·이벤트를 정리
            controller.abort();
            allowForSession.current = null;
            unsubscribe?.();
            window.removeEventListener('focus', syncOnReturn);
            document.removeEventListener('visibilitychange', syncOnReturn);
        };
    }, [isReady, queryClient, user]);

    const allowNotifications = useCallback(async () => allowForSession.current?.() ?? false, []);
    const currentStatus = device && device.user === user ? device.status : 'checking'; // 계정 전환 직후 이전 계정 상태가 보이지 않도록 확인 중으로 표시

    // 화면에서는 미지원 상태와 원인을 함께 읽어서 원인별 문구 표시
    switch (currentStatus) {
        case 'in-app-browser':
        case 'old-ios':
        case 'insecure-origin':
        case 'browser-unsupported':
            return { status: 'unsupported', unsupportedReason: currentStatus, allowNotifications };
        default:
            return { status: currentStatus, allowNotifications };
    }
};
