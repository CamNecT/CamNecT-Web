import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../../components/Icon';
import Toast, { type ToastTone } from '../../../components/Toast';
import OnOffToggle from '../../../components/Toggle/OnOffToggle';
import { PushDeviceContext } from '../../../hooks/useFcmNotification';
import { usePushNotificationPreferences } from '../../../hooks/usePushNotificationPreferences';
import { useToast } from '../../../hooks/useToast';
import { HeaderLayout } from '../../../layouts/HeaderLayout';
import { MainHeader } from '../../../layouts/headers/MainHeader';
import { useAuthStore } from '../../../store/useAuthStore';
import type { PushUnsupportedReason } from '../../../utils/pushDevicePermission';

const deviceStatuses = {
    checking: { label: '상태 확인 중', description: '' },
    connected: { label: '알림 허용됨', description: '' },
    off: { label: '알림 허용 전', description: '이 기기에서 알림을 받으려면 권한을 허용해 주세요.' },
    'registration-failed': { label: '연결 실패', description: '알림을 받을 수 있도록 기기를 다시 연결해 주세요.' },
    blocked: { label: '알림 차단됨', description: '기기나 브라우저 설정에서 알림을 허용해 주세요.' },
    'install-required': { label: '앱 설치 필요', description: '홈 화면에 캠넥트를 추가한 뒤 앱을 열어 주세요. 이미 설치했다면 홈 화면에서 바로 열어 주세요.' },
    unsupported: { label: '알림 미지원', description: '' },
};

const unsupportedDescriptions: Record<PushUnsupportedReason, string> = {
    'in-app-browser': 'Chrome 또는 Safari에서 다시 열어 주세요.',
    'old-ios': 'iOS 또는 iPadOS 16.4 이상으로 업데이트해 주세요.',
    'insecure-origin': 'HTTPS 주소에서 다시 열어 주세요.',
    'browser-unsupported': 'Chrome 또는 Safari에서 다시 열어 주세요.',
};

// 서버가 푸시로 보내는 알림 이벤트를 기능별로 모아 표시
const pushEventGroups = [
    { title: '커피챗·채팅', description: '커피챗 요청·수락, 새 채팅 메시지' },
    { title: '팀원 모집', description: '팀원 모집 지원·수락' },
    { title: '게시글·댓글', description: '내 글의 새 댓글, 내 댓글의 답글·채택, 팔로우한 사용자의 새 글' },
    { title: '포인트·소식', description: '포인트 적립·사용, 캠넥트 공지·이벤트' },
];

const retryButtonClass = 'inline-flex min-h-10 cursor-pointer items-center justify-center rounded-[8px] border border-gray-250 bg-white px-3 text-m-14-hn text-gray-750 transition-colors hover:bg-gray-100 focus-visible:ring-2 focus-visible:ring-green-100';
const deviceMenuRowClass = 'flex min-h-12 w-full cursor-pointer items-center justify-between gap-[12px] text-left text-m-16-hn text-gray-750 focus-visible:outline-2 focus-visible:outline-green-100';

// 환경설정 > 푸시 알림 상세 화면 (계정 전체 설정과 현재 기기 상태)
export const PushNotificationSettingsPage = () => {
    const navigate = useNavigate();
    const { key } = useLocation();
    const { preferencesQuery, savePreferences, isSavingPreferences } = usePushNotificationPreferences();
    const device = useContext(PushDeviceContext);
    const deviceStatus = device?.status ?? 'checking'; // App에서 공유받은 현재 기기 상태 (확인 전에는 확인 중)
    // 첫 진입에서 오래된 캐시만 있으면 조회에 성공할 때까지 스위치를 표시하지 않음
    const [stalePreferencesUpdatedAt] = useState(() => preferencesQuery.isStale ? preferencesQuery.dataUpdatedAt : undefined);
    const pushEnabled = stalePreferencesUpdatedAt === preferencesQuery.dataUpdatedAt
        ? undefined
        : preferencesQuery.data?.pushEnabled;
    const isSavingRef = useRef(false); // 스위치가 비활성화되기 전에 들어온 연속 클릭 방지

    const [toast, setToast] = useState<{ message: string; tone: ToastTone }>({ message: '', tone: 'default' });
    const { isOpen, isFading, openToast } = useToast();
    const showToast = useCallback((message: string, tone: ToastTone = 'default') => {
        setToast({ message, tone });
        openToast();
    }, [openToast]);

    // 기기 연결에 실패하면 경고 톤 하단 알림으로 재시도 안내
    useEffect(() => {
        if (deviceStatus === 'registration-failed') {
            showToast('기기 연결에 실패했습니다. 다시 시도해 주세요.', 'warning');
        }
    }, [deviceStatus, showToast]);

    // PATCH 성공 응답이 조회 캐시에 반영된 뒤 스위치와 하단 알림 표시
    const handleToggle = async (next: boolean) => {
        if (pushEnabled === undefined || isSavingRef.current) return;

        const requestedBy = useAuthStore.getState().user;
        isSavingRef.current = true;
        try {
            const saved = await savePreferences({ pushEnabled: next });
            if (useAuthStore.getState().user === requestedBy) {
                showToast(saved.pushEnabled ? '전체 푸시 알림을 켰습니다.' : '전체 푸시 알림을 껐습니다.');
            }
        } catch {
            if (useAuthStore.getState().user === requestedBy) showToast('잠시 후 다시 시도해 주세요.');
        } finally {
            isSavingRef.current = false;
        }
    };

    // 직접 주소로 진입한 경우에는 환경설정으로, 메뉴에서 진입한 경우에는 이전 화면으로 이동
    const handleBack = () => {
        if (key === 'default') {
            navigate('/me/settings', { replace: true });
            return;
        }
        navigate(-1);
    };

    const currentDevice = deviceStatuses[deviceStatus];
    // 현재 기기에서 할 수 있는 다음 행동을 상태에 맞게 안내
    const supportedDescription = deviceStatus === 'connected' && pushEnabled === false
        ? '푸시를 받으려면 위의 전체 푸시 알림을 켜 주세요.'
        : currentDevice.description;
    const deviceDescription = device?.status === 'unsupported'
        ? unsupportedDescriptions[device.unsupportedReason]
        : supportedDescription;
    // 상태별로 보여줄 메뉴 줄(허용하기·연결 다시 시도·알림 켜는 방법)과 경고 아이콘 여부
    const canConnectDevice = deviceStatus === 'off' || deviceStatus === 'registration-failed';
    const showNotificationGuide = deviceStatus === 'off' || deviceStatus === 'blocked' || deviceStatus === 'connected';
    const hasDeviceWarning = deviceStatus === 'blocked' || deviceStatus === 'registration-failed';
    const showStatusIcon = hasDeviceWarning || deviceStatus === 'unsupported';

    return (
        <HeaderLayout
            headerSlot={
                <MainHeader title="푸시 알림" leftAction={{ onClick: handleBack }} />
            }
        >
            <div className="px-[25px] pt-2 pb-5 break-keep">
                <h1 className="sr-only">푸시 알림</h1>

                <section aria-labelledby="push-settings-title" className="py-5">
                    <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                            <h2 id="push-settings-title" className="text-sb-16 text-gray-900">전체 푸시 알림</h2>
                            <p className="mt-1 text-r-14 text-gray-750">알림을 허용한 모든 기기에 적용돼요.</p>
                        </div>
                        {pushEnabled !== undefined ? (
                            <OnOffToggle
                                role="switch"
                                aria-labelledby="push-settings-title"
                                aria-checked={pushEnabled}
                                aria-pressed={undefined}
                                className="shrink-0 focus-visible:ring-2 focus-visible:ring-green-100 focus-visible:ring-offset-2 disabled:opacity-60"
                                toggled={pushEnabled}
                                disabled={isSavingPreferences}
                                onToggle={handleToggle}
                            />
                        ) : preferencesQuery.isError && !preferencesQuery.isFetching ? (
                            <button type="button" className={retryButtonClass} onClick={() => { void preferencesQuery.refetch(); }}>
                                다시 시도
                            </button>
                        ) : (
                            <span role="status" className="shrink-0 text-r-14 text-gray-750">불러오는 중</span>
                        )}
                    </div>
                </section>

                <section aria-labelledby="push-events-title" className="border-t border-gray-150 py-5">
                    <h2 id="push-events-title" className="text-sb-16 text-gray-900">받는 알림</h2>
                    <dl className="mt-3 flex flex-col gap-[15px] text-r-14 text-gray-750">
                        {pushEventGroups.map(({ title, description }) => (
                            <div key={title} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3">
                                <dt className="text-m-14 text-gray-850">{title}</dt>
                                <dd>{description}</dd>
                            </div>
                        ))}
                    </dl>
                </section>

                <section aria-labelledby="push-device-title" className="border-t border-gray-150 pt-5">
                    <div className="flex items-center justify-between gap-[12px]">
                        <h2 id="push-device-title" className="shrink-0 text-sb-16 text-gray-900">이 기기</h2>
                        <span role="status" className={`flex items-center gap-1 text-right ${showStatusIcon ? 'text-m-14 text-gray-850' : 'text-r-14 text-gray-750'}`}>
                            {showStatusIcon && (
                                <span aria-hidden="true" className="flex">
                                    <Icon name="error_circle_stroke" size={13} className={hasDeviceWarning ? 'text-red' : 'text-gray-750'} />
                                </span>
                            )}
                            {currentDevice.label}
                        </span>
                    </div>
                    {deviceDescription && <p className="mt-2 text-r-14 text-gray-750">{deviceDescription}</p>}

                    {deviceStatus !== 'unsupported' && deviceStatus !== 'checking' && (
                        <div className="mt-1">
                            {canConnectDevice && (
                                <button type="button" className={deviceMenuRowClass} onClick={device?.allowNotifications}>
                                    {deviceStatus === 'registration-failed' ? '연결 다시 시도' : '허용하기'}
                                    <Icon name="arrow_right" className="h-5 w-5 shrink-0 text-gray-400" />
                                </button>
                            )}
                            {deviceStatus === 'install-required' && (
                                <Link to="/me/settings/install-guide" className={deviceMenuRowClass}>
                                    앱 설치 방법
                                    <Icon name="arrow_right" className="h-5 w-5 shrink-0 text-gray-400" />
                                </Link>
                            )}
                            {showNotificationGuide && (
                                <Link to="/me/settings/notification-guide" className={deviceMenuRowClass}>
                                    알림 켜는 방법
                                    <Icon name="arrow_right" className="h-5 w-5 shrink-0 text-gray-400" />
                                </Link>
                            )}
                        </div>
                    )}
                </section>
            </div>

            <div role="status">
                <Toast isOpen={isOpen} isFading={isFading} message={toast.message} tone={toast.tone} />
            </div>
        </HeaderLayout>
    );
};
