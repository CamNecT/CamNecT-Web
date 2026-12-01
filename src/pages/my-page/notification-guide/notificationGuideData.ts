export type NotificationGuideMode = 'install';

export type GuideDeviceId =
    | 'ios-safari'
    | 'ios-chrome'
    | 'android-chrome'
    | 'desktop-chrome'
    | 'mac-safari';

export type GuideIconName = 'share' | 'chromeMenu' | 'install';
type GuideIconStep = { icon: GuideIconName; text?: string };
export type GuideStep = string | GuideIconStep;

export interface GuideItem {
    id: GuideDeviceId;
    title: string;
    subtitle?: string;
    paths: { steps: GuideStep[]; hint?: string }[];
    note?: string;
}

interface NotificationGuide {
    title: string;
    items: GuideItem[];
    notesTitle: string;
    notes: string[];
}

export const notificationGuides: Record<NotificationGuideMode, NotificationGuide> = {
    install: {
        title: '앱 설치 방법',
        items: [
            {
                id: 'ios-safari',
                title: '아이폰 · Safari',
                paths: [{
                    steps: ['페이지 메뉴', { icon: 'share' }, '홈 화면에 추가', '웹 앱으로 열기(보이면 켜기)', '추가'],
                }],
                note: '공유 버튼이 보이면 바로 누르세요.',
            },
            {
                id: 'ios-chrome',
                title: '아이폰 · Chrome',
                paths: [{ steps: [{ icon: 'share', text: '주소창 오른쪽' }, '홈 화면에 추가', '추가'] }],
            },
            {
                id: 'android-chrome',
                title: '안드로이드 · Chrome',
                paths: [{ steps: [{ icon: 'chromeMenu' }, '설치 및 바로가기 만들기', '설치'] }],
            },
            {
                id: 'desktop-chrome',
                title: 'PC · Chrome',
                subtitle: 'Windows · Mac',
                paths: [
                    { steps: [{ icon: 'install', text: '주소 표시줄 오른쪽' }, '설치'] },
                    {
                        hint: '아이콘이 없으면',
                        steps: [{ icon: 'chromeMenu' }, '캐스팅, 저장, 공유 / 저장 및 공유', 'CamNect 설치… / 페이지를 앱으로 설치…', '설치'],
                    },
                ],
            },
            {
                id: 'mac-safari',
                title: 'Mac · Safari',
                paths: [{ steps: [{ icon: 'share' }, 'Dock에 추가', '추가'] }],
            },
        ],
        notesTitle: '설치 유의사항',
        notes: [
            '아이폰은 iOS 16.4 이상에서 홈 화면 앱으로 열어야 알림을 받을 수 있어요.',
            '카카오톡 등에서 열었다면 Chrome이나 Safari로 다시 열어 주세요.',
        ],
    },
};
