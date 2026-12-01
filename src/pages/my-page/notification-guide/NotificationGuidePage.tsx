import { LuEllipsisVertical, LuMonitorDown, LuShare, LuSlidersHorizontal } from 'react-icons/lu';
import { useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../../components/Icon';
import { HeaderLayout } from '../../../layouts/HeaderLayout';
import { MainHeader } from '../../../layouts/headers/MainHeader';
import { isStandalone } from '../../../utils/isStandalone';
import { getCurrentGuideDeviceId } from './guideDevice';
import { notificationGuides, type GuideIconName, type GuideItem, type GuideStep, type NotificationGuideMode } from './notificationGuideData';

const stepIcons = {
    share: { label: '공유', icon: LuShare },
    chromeMenu: { label: '더보기', icon: LuEllipsisVertical },
    install: { label: '설치', icon: LuMonitorDown },
    siteInfo: { label: '사이트 정보 보기', icon: LuSlidersHorizontal },
};

const GuideStepIcon = ({ name }: { name: GuideIconName }) => {
    const { label, icon: StepIcon } = stepIcons[name];
    return (
        <span
            role="img"
            aria-label={label}
            title={label}
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-[5px] border border-gray-150 text-gray-750"
        >
            <StepIcon aria-hidden="true" size={16} strokeWidth={1.6} />
        </span>
    );
};

const GuideSteps = ({ steps }: { steps: GuideStep[] }) => (
    <ol role="list" className="flex flex-wrap items-center gap-x-[6px] gap-y-1 text-m-14 text-gray-750">
        {steps.map((step, index) => (
            <li key={typeof step === 'string' ? step : step.icon} className="inline-flex items-center gap-x-[5px]">
                {index > 0 && <span aria-hidden="true" className="text-gray-750">→</span>}
                {typeof step === 'string' ? (
                    <span>{step}</span>
                ) : (
                    <span className="inline-flex items-center gap-x-1">
                        {step.text}
                        <GuideStepIcon name={step.icon} />
                    </span>
                )}
            </li>
        ))}
    </ol>
);

const GuideDeviceItem = ({ item, isCurrent = false }: { item: GuideItem; isCurrent?: boolean }) => (
    <section className="flex flex-col gap-[10px] py-[15px]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-sb-16 text-gray-900">{item.title}</h2>
            {isCurrent && (
                <span className="rounded-full bg-green-50 px-2 py-0.5 text-m-12-hn text-primary">사용 중</span>
            )}
            {item.subtitle && <span className="text-r-12 text-gray-750">{item.subtitle}</span>}
        </div>

        {item.paths.map(({ steps, hint }) => (
            <div key={hint ?? 'default'} className="flex flex-col gap-1">
                {hint && <p className="text-r-12 text-gray-750">{hint}</p>}
                <GuideSteps steps={steps} />
            </div>
        ))}

        {item.note && <p className="text-r-12 text-gray-750">{item.note}</p>}
    </section>
);

// 앱 설치/알림 켜기 안내 공통 화면 (mode로 안내 내용 선택)
export const NotificationGuidePage = ({ mode }: { mode: NotificationGuideMode }) => {
    const navigate = useNavigate();
    const { key } = useLocation();
    const guide = notificationGuides[mode]; // 현재 주소에 해당하는 제목과 안내 문구

    // 1. 기기와 브라우저, 설치 앱으로 열었는지에 따라 안내 한 건을 선택
    const currentDeviceId = getCurrentGuideDeviceId(mode, navigator.userAgent, navigator.maxTouchPoints, isStandalone());
    const currentItem = guide.items.find((item) => item.id === currentDeviceId);

    // 2. 현재 안내를 찾았으면 나머지를 접고, 판별에 실패했으면 전체를 펼쳐서 표시
    const otherItems = currentItem ? guide.items.filter((item) => item.id !== currentItem.id) : [];

    // 직접 주소로 진입한 경우에는 연결된 설정 화면으로, 메뉴에서 진입한 경우에는 이전 화면으로 이동
    const handleBack = () => {
        if (key === 'default') {
            navigate(mode === 'notifications' ? '/me/settings/push-notifications' : '/me/settings', { replace: true });
            return;
        }
        navigate(-1);
    };

    return (
        <HeaderLayout headerSlot={<MainHeader title={guide.title} leftAction={{ onClick: handleBack }} />}>
            <div className="px-[25px] pt-[10px] pb-5">
                <div className="divide-y divide-gray-150 border-b border-gray-150">
                    {currentItem
                        ? <GuideDeviceItem item={currentItem} isCurrent />
                        : guide.items.map((item) => <GuideDeviceItem key={item.id} item={item} />)}
                </div>

                {otherItems.length > 0 && (
                    <details key={mode} className="group border-b border-gray-150">
                        <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 focus-visible:outline-2 focus-visible:outline-green-100 [&::-webkit-details-marker]:hidden">
                            <span className="text-sb-16 text-gray-750">다른 기기</span>
                            <span className="text-r-12 text-gray-750">{otherItems.length}개</span>
                            <span aria-hidden="true" className="ml-auto flex group-open:rotate-180">
                                <Icon name="arrow_down" size={20} className="text-gray-750" />
                            </span>
                        </summary>
                        <div className="mb-[15px] divide-y divide-gray-150 border-l-2 border-gray-150 pl-3">
                            {otherItems.map((item) => <GuideDeviceItem key={item.id} item={item} />)}
                        </div>
                    </details>
                )}

                <section className="mt-5">
                    <h2 className="text-sb-14 text-gray-900">{guide.notesTitle}</h2>
                    <ul role="list" className="mt-2 flex flex-col gap-1 text-r-14 text-gray-750">
                        {guide.notes.map((note) => <li key={note}>{note}</li>)}
                    </ul>
                </section>
            </div>
        </HeaderLayout>
    );
};
