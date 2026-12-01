export type NotificationGuideMode = 'install' | 'notifications';

export type GuideDeviceId =
    | 'ios-safari'
    | 'ios-chrome'
    | 'ios-browser'
    | 'ios-app'
    | 'android-chrome'
    | 'android-chrome-app'
    | 'desktop-chrome'
    | 'desktop-chrome-app'
    | 'mac-safari'
    | 'mac-safari-app';

export type GuideIconName = 'share' | 'chromeMenu' | 'install' | 'siteInfo';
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
    notifications: {
        title: '알림 켜는 방법',
        items: [
            {
                id: 'ios-browser',
                title: '아이폰·아이패드',
                subtitle: '브라우저 탭',
                paths: [{ steps: ['홈 화면에 추가', '홈 화면에서 캠넥트 열기', '푸시 알림에서 허용하기'] }],
                note: 'iOS·iPadOS 16.4 이상에서 사용할 수 있어요. 이미 설치했다면 홈 화면에서 앱을 열어 주세요.',
            },
            {
                id: 'ios-app',
                title: '아이폰·아이패드',
                subtitle: '설치한 앱',
                paths: [
                    { hint: '처음 켜는 경우', steps: ['캠넥트 앱 열기', '푸시 알림에서 허용하기', '알림 창에서 허용'] },
                    { hint: '권한을 바꾸는 경우', steps: ['설정', '알림', 'CamNect', '알림 허용 켜기'] },
                ],
            },
            {
                id: 'android-chrome',
                title: '안드로이드 · Chrome',
                subtitle: '브라우저 탭',
                paths: [{ steps: [{ icon: 'chromeMenu' }, '사이트 제어', '권한', '알림', '허용'] }],
                note: '‘사이트 제어’가 없으면 주소 표시줄 왼쪽의 페이지 정보를 여세요.',
            },
            {
                id: 'android-chrome-app',
                title: '안드로이드 · Chrome',
                subtitle: '설치한 앱',
                paths: [{ steps: ['기기 설정', '알림', '앱 알림', 'CamNect', '알림 허용'] }],
                note: '앱 알림 목록에 캠넥트가 없으면 Chrome에서 캠넥트 사이트의 알림 권한을 확인해 주세요.',
            },
            {
                id: 'desktop-chrome',
                title: 'PC · Chrome',
                subtitle: '브라우저 탭 · Windows·Mac',
                paths: [
                    { steps: [{ icon: 'siteInfo', text: '주소 표시줄 왼쪽' }, '‘알림’ 켜기'] },
                    { hint: '알림 항목이 없으면', steps: ['사이트 설정', '알림', '허용'] },
                ],
            },
            {
                id: 'desktop-chrome-app',
                title: 'PC · Chrome',
                subtitle: '설치한 앱 · Windows·Mac',
                paths: [{ steps: [{ icon: 'chromeMenu', text: '앱 창 오른쪽 위' }, '앱 정보', '설정', '알림', '허용'] }],
            },
            {
                id: 'mac-safari',
                title: 'Mac · Safari',
                subtitle: '브라우저 탭',
                paths: [{ steps: ['Safari', '설정', '웹 사이트', '알림', '캠넥트 주소 허용'] }],
            },
            {
                id: 'mac-safari-app',
                title: 'Mac · Safari',
                subtitle: 'Dock에 추가한 앱',
                paths: [
                    { hint: '처음 켜는 경우', steps: ['Dock에서 캠넥트 열기', '푸시 알림에서 허용하기', '알림 창에서 허용'] },
                    { hint: '권한을 바꾸는 경우', steps: ['시스템 설정', '알림', '캠넥트 웹 앱', '알림 허용 켜기'] },
                ],
            },
        ],
        notesTitle: '알림 유의사항',
        notes: [
            '환경설정의 ‘전체 푸시 알림’도 켜 주세요.',
            '알림 권한은 기기마다 설정해 주세요.',
        ],
    },
};
