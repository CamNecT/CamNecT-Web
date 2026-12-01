import type {
    PushNotificationPreferences,
    PushNotificationPreferencesResponse,
    RegisterFcmTokenRequest,
    RegisterFcmTokenResponse,
} from "../api-types/pushApiTypes";
import { axiosInstance } from "./axiosInstance";

const pushPreferencesPath = "/api/me/notification-preferences";

export const getPushNotificationPreferences = async (signal?: AbortSignal) => {
    const response = await axiosInstance.get<PushNotificationPreferencesResponse>(pushPreferencesPath, { signal });
    return response.data;
};

export const updatePushNotificationPreferences = async (data: PushNotificationPreferences) => {
    const response = await axiosInstance.patch<PushNotificationPreferencesResponse>(pushPreferencesPath, data);
    return response.data;
};

export const registerFcmToken = async (data: RegisterFcmTokenRequest, signal?: AbortSignal) => {
    const response = await axiosInstance.post<RegisterFcmTokenResponse>("/api/notifications/push/tokens", data, { signal });
    return response.data;
};
