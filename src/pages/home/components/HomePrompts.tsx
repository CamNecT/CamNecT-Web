import { useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PopUp from '../../../components/Pop-up';
import { PushDeviceContext } from '../../../hooks/useFcmNotification';
import { usePushNotificationPreferences } from '../../../hooks/usePushNotificationPreferences';
import { useAuthStore } from '../../../store/useAuthStore';
import { isStandalone } from '../../../utils/isStandalone';
import { getCurrentGuideDeviceId } from '../../my-page/notification-guide/guideDevice';

const INSTALL_PROMPT_SEEN_KEY = 'HAS_SEEN_HOME_INSTALL_PROMPT';

export const HomePrompts = ({ userId }: { userId: string }) => {
    const navigate = useNavigate();
    const device = useContext(PushDeviceContext);
    const { savePreferences } = usePushNotificationPreferences(false); // 홈에서는 명시적으로 켤 때만 저장
    const pushPromptSeenKey = `HAS_SEEN_FCM_PROMPT:${userId}`;
    const [hasSeenPushPrompt, setHasSeenPushPrompt] = useState(() => localStorage.getItem(pushPromptSeenKey) === 'true');
    const [hasSeenInstallPrompt, setHasSeenInstallPrompt] = useState(() => localStorage.getItem(INSTALL_PROMPT_SEEN_KEY) === 'true');
    const [isEnabling, setIsEnabling] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const isEnablingRef = useRef(false); // 버튼이 비활성화되기 전에 들어온 연속 클릭 방지

    const showPushPrompt = isEnabling || (!hasSeenPushPrompt && device?.status === 'off');
    const showInstallPrompt = !hasSeenInstallPrompt && device && device.status !== 'checking'
        && window.isSecureContext && !isStandalone()
        && (device.status === 'install-required'
            || getCurrentGuideDeviceId('install', navigator.userAgent, navigator.maxTouchPoints, false) !== undefined);
    const activePrompt = showPushPrompt ? 'push' : showInstallPrompt ? 'install' : null;

    useEffect(() => {
        const syncAnsweredPrompt = (event: StorageEvent) => {
            if (event.storageArea !== localStorage || event.newValue !== 'true') return;
            if (event.key === pushPromptSeenKey) setHasSeenPushPrompt(true);
            if (event.key === INSTALL_PROMPT_SEEN_KEY) setHasSeenInstallPrompt(true);
        };

        window.addEventListener('storage', syncAnsweredPrompt);
        return () => window.removeEventListener('storage', syncAnsweredPrompt);
    }, [pushPromptSeenKey]);

    const finishPushPrompt = () => {
        localStorage.setItem(pushPromptSeenKey, 'true');
        setHasSeenPushPrompt(true);
    };

    const finishInstallPrompt = () => {
        localStorage.setItem(INSTALL_PROMPT_SEEN_KEY, 'true');
        setHasSeenInstallPrompt(true);
    };

    const handleEnable = async () => {
        if (!device || isEnablingRef.current) return;
        const requestedBy = useAuthStore.getState().user;
        const isCurrentUser = () => useAuthStore.getState().user === requestedBy;

        isEnablingRef.current = true;
        setIsEnabling(true);
        // 권한 창을 띄운 뒤 탭을 닫아도 이미 응답한 기록이 남아야 함
        finishPushPrompt();
        try {
            // 1. 클릭 안에서 권한을 요청하고 현재 기기 등록까지 기다림
            const isConnected = await device.allowNotifications();
            if (!isCurrentUser()) return;
            if (!isConnected) {
                setErrorMessage('이 기기에서 알림을 켜지 못했어요. 환경설정에서 다시 확인해 주세요.');
                return;
            }

            // 2. 홈 팝업에서 명시적으로 켜기를 선택한 경우에만 계정 전체 ON 저장
            await savePreferences({ pushEnabled: true });
        } catch {
            if (isCurrentUser()) setErrorMessage('전체 푸시 알림을 저장하지 못했어요. 환경설정에서 다시 시도해 주세요.');
        } finally {
            if (isCurrentUser()) setIsEnabling(false);
            isEnablingRef.current = false;
        }
    };

    if (errorMessage) {
        return (
            <PopUp
                key="push-error"
                isOpen
                type="info"
                title="알림 설정을 확인해 주세요"
                content={errorMessage}
                leftButtonText="닫기"
                rightButtonText="환경설정"
                onLeftClick={() => setErrorMessage(null)}
                onRightClick={() => navigate('/me/settings/push-notifications')}
            />
        );
    }

    if (activePrompt === 'install') {
        return (
            <PopUp
                key="install"
                isOpen
                type="confirm"
                title="캠넥트를 앱으로 열어보세요"
                content="설치 방법은 마이페이지 메뉴에 있어요."
                onClick={finishInstallPrompt}
            />
        );
    }

    if (activePrompt !== 'push') return null;

    return (
        <PopUp
            key="push"
            isOpen
            type="info"
            title="캠넥트 알림을 받을까요?"
            content={'새 채팅을 실시간 알림으로 받아보세요.\n환경설정에서 언제든 켜고 끌 수 있어요.'}
            leftButtonText="나중에"
            rightButtonText="알림 켜기"
            isActionPending={isEnabling}
            onLeftClick={() => {
                if (!isEnablingRef.current) finishPushPrompt();
            }}
            onRightClick={handleEnable}
        />
    );
};
