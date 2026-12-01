import { useContext, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PopUp from '../../../components/Pop-up';
import { PushDeviceContext } from '../../../hooks/useFcmNotification';
import { usePushNotificationPreferences } from '../../../hooks/usePushNotificationPreferences';
import { useAuthStore } from '../../../store/useAuthStore';

// 홈에서 처음 알림을 켤 때 계정 푸시 설정과 현재 기기 권한을 함께 설정
export const HomePushPrompt = ({ userId }: { userId: string }) => {
    const navigate = useNavigate();
    const device = useContext(PushDeviceContext);
    const { savePreferences } = usePushNotificationPreferences(false); // 홈에서는 명시적으로 켤 때만 저장
    const seenKey = `HAS_SEEN_FCM_PROMPT:${userId}`; // 같은 브라우저를 쓰는 계정마다 선택 여부를 구분
    const [hasSeenPrompt, setHasSeenPrompt] = useState(() => localStorage.getItem(seenKey) === 'true');
    const [isEnabling, setIsEnabling] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const isEnablingRef = useRef(false); // 버튼이 비활성화되기 전에 들어온 연속 클릭 방지

    const finishPrompt = () => {
        localStorage.setItem(seenKey, 'true');
        setHasSeenPrompt(true);
    };

    const handleLater = () => {
        if (!isEnablingRef.current) finishPrompt();
    };

    const handleEnable = async () => {
        if (!device || isEnablingRef.current) return;
        const requestedBy = useAuthStore.getState().user;
        const isCurrentUser = () => useAuthStore.getState().user === requestedBy;

        isEnablingRef.current = true;
        setIsEnabling(true);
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
            if (isCurrentUser()) {
                finishPrompt();
                setIsEnabling(false);
            }
            isEnablingRef.current = false;
        }
    };

    if (errorMessage) {
        return (
            <PopUp
                isOpen
                type="info"
                title="알림 설정을 확인해 주세요"
                content={errorMessage}
                leftButtonText="닫기"
                rightButtonText="환경설정"
                onLeftClick={() => setErrorMessage(null)}
                onRightClick={() => navigate('/me/settings')}
            />
        );
    }

    // 권한을 묻기 전 상태에서만 열고, 클릭 후 등록하는 동안에는 팝업 유지
    if (hasSeenPrompt || (!isEnabling && device?.status !== 'off')) return null;

    return (
        <PopUp
            isOpen
            type="info"
            title="캠넥트 알림을 받을까요?"
            content={'캠넥트의 새 소식을 푸시 알림으로 받아보세요.\n알림 켜기를 누르면 이 기기를 연결하고 계정의 전체 푸시 알림을 켜요.'}
            leftButtonText="나중에"
            rightButtonText="알림 켜기"
            isActionPending={isEnabling}
            onLeftClick={handleLater}
            onRightClick={handleEnable}
        />
    );
};
