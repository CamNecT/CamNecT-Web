// 공통 응답 구조
export interface BaseResponse<T> {
    status: number;
    message: string;
    data: T;
}

// GET/PATCH /api/me/notification-preferences (설정화면 열기 / 스위치 저장)
export interface PushNotificationPreferences {
    pushEnabled: boolean;
}

export type PushNotificationPreferencesResponse = BaseResponse<PushNotificationPreferences>;

// POST /api/notifications/push/tokens
export interface RegisterFcmTokenRequest {
    deviceId: string;
    platform: "WEB";
    token: string;
}

export interface RegisterFcmTokenData {
    pushDeviceId: number;
    created: boolean;
}

export type RegisterFcmTokenResponse = BaseResponse<RegisterFcmTokenData>;
