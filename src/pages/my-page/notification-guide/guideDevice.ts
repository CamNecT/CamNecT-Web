import { isInAppBrowser } from '../../../utils/pushDevicePermission';
import type { GuideDeviceId, NotificationGuideMode } from './notificationGuideData';

// 안내 화면 위에 표시할 현재 기기와 실행 방식의 안내 ID
export const getCurrentGuideDeviceId = (
    mode: NotificationGuideMode,
    userAgent: string,
    maxTouchPoints: number,
    isApp: boolean,
): GuideDeviceId | undefined => {
    const isMac = /Macintosh|Mac OS X/i.test(userAgent);
    // 데스크톱 모드의 iPad는 Mac으로 표시되므로 멀티터치 여부까지 확인
    const isIOS = /iPhone|iPad|iPod/i.test(userAgent) || (isMac && maxTouchPoints > 1);

    // 앱 안 브라우저는 Safari나 Chrome으로 표시될 수 있으므로 공통 안내 표시
    if (isInAppBrowser(userAgent)) return undefined;

    const isNotificationGuide = mode === 'notifications';
    if (isIOS && isNotificationGuide) return isApp ? 'ios-app' : 'ios-browser';

    // Safari 버전 표시에 iOS의 Mobile 항목이 붙는 경우까지 확인
    const isSafari = /Version\/\S+(?:\s+Mobile\/\S+)?\s+Safari\//i.test(userAgent);
    if (isIOS) {
        if (/CriOS\//i.test(userAgent)) return 'ios-chrome';
        return isSafari ? 'ios-safari' : undefined;
    }

    // Chrome 표기가 함께 들어가는 Edge, 삼성 인터넷 등은 별도 브라우저로 처리
    const isChrome = /\bChrome\//i.test(userAgent)
        && !/\b(?:EdgA?|OPR|Opera|SamsungBrowser|Whale|Vivaldi|YaBrowser)\//i.test(userAgent);
    if (isChrome && /Android/i.test(userAgent)) {
        return isNotificationGuide && isApp ? 'android-chrome-app' : 'android-chrome';
    }
    if (isChrome && (isMac || /Windows NT|X11|Linux|CrOS/i.test(userAgent))) {
        return isNotificationGuide && isApp ? 'desktop-chrome-app' : 'desktop-chrome';
    }

    const isSafariApp = isApp && /AppleWebKit\//i.test(userAgent) && !/\b(?:Chrome|Chromium)\//i.test(userAgent);
    if (isMac && (isSafari || isSafariApp)) {
        return isNotificationGuide && isApp ? 'mac-safari-app' : 'mac-safari';
    }

    return undefined; // 기기나 브라우저를 구분할 수 없으면 화면에서 전체 안내 표시
};
