import { isStandalone } from './isStandalone';

export type PushUnsupportedReason = 'in-app-browser' | 'old-ios' | 'insecure-origin' | 'browser-unsupported';
export type BrowserPushPermission = NotificationPermission | 'install-required' | PushUnsupportedReason;

// 앱 내 브라우저에서는 외부 브라우저에서 다시 열도록 안내
export const isInAppBrowser = (userAgent: string) => /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\/|;\s*wv\b/i.test(userAgent);

// OS·실행 방식에 따라 현재 브라우저에서 확인할 수 있는 푸시 권한
export const getBrowserPushPermission = (isMessagingSupported = true): BrowserPushPermission => {
    const { userAgent, maxTouchPoints } = navigator;
    const isIPadDesktop = /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
    const isIOS = /iPhone|iPad|iPod/i.test(userAgent) || isIPadDesktop;
    const iosVersion = userAgent.match(/(?:CPU (?:iPhone )?OS|iPhone OS) (\d+)[_.](\d+)/i)
        ?? (isIPadDesktop ? userAgent.match(/Version\/(\d+)\.(\d+)/i) : null);
    const majorVersion = Number(iosVersion?.[1]);
    const minorVersion = Number(iosVersion?.[2]);
    const isOldIOS = isIOS && (majorVersion < 16 || (majorVersion === 16 && minorVersion < 4));
    if (isInAppBrowser(userAgent)) return 'in-app-browser';
    if (isOldIOS) return 'old-ios';
    if (window.location.protocol !== 'https:') return 'insecure-origin';

    // iOS 탭에서는 Notification API가 없어도 설치 안내를 먼저 보여줌
    if (isIOS && !isStandalone()) return 'install-required';
    if (!isMessagingSupported || !window.isSecureContext || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        return 'browser-unsupported';
    }

    return Notification.permission;
};
