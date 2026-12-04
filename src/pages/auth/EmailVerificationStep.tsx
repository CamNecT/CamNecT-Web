import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useShallow } from 'zustand/react/shallow';
import { requestEmailCode, verifyEmailCode } from '../../api/auth';
import Button from '../../components/Button';
import SingleInput from '../../components/common/SingleInput';
import PopUp from '../../components/Pop-up';
import { PASSWORD_RESET_VERIFY_ERROR_MESSAGES } from '../../constants/serverErrors/authErrors';
import { useAuthStore } from '../../store/useAuthStore';
import { useSignupStore } from '../../store/useSignupStore';
import { getServerErrorCode } from '../../utils/getServerErrorCode';
import { EmailDeliveryHint } from './components/EmailDeliveryHint';
import { z } from './zod';

interface EmailVerificationStepProps {
    onNext: () => void;
}

type EmailPopupConfig = { title: string; content: string };

const MAX_CODE_ATTEMPTS = 5;

const duplicateEmailPopup: EmailPopupConfig = {
    title: "이미 가입한 이메일이에요.",
    content: "이 이메일로 가입한 계정에 로그인해 주세요.",
};

const getEmailVerificationErrorPopup = (errorCode: string | undefined): EmailPopupConfig => {
    switch (errorCode) {
        case "42030":
        case "42031":
            return {
                title: "새 인증번호를 받아 주세요.",
                content: "인증요청 버튼을 눌러 다시 받아 주세요.",
            };
        case "42920":
            return {
                title: "잠시 후 새 번호를 받아 주세요.",
                content: "인증 시도 횟수를 초과했어요.",
            };
        case "41901":
            return duplicateEmailPopup;
        case "41902":
            return {
                title: "이미 사용 중인 아이디예요.",
                content: "이전 단계에서 다른 아이디를 입력해 주세요.",
            };
        case "40000":
            return {
                title: "입력 정보를 확인해 주세요.",
                content: "인증번호와 가입 정보를 다시 확인해 주세요.",
            };
        case "41010":
        case "41020":
        case "41904":
            return {
                title: "가입 정보를 확인해 주세요.",
                content: "이전 단계에서 가입 정보를 다시 확인해 주세요.",
            };
        default:
            return {
                title: "인증을 완료하지 못했어요.",
                content: "잠시 후 다시 시도해 주세요.",
            };
    }
};

// 이메일 인증 폼 검증 (zod)
// z.object : 폼 필드별 유효성 규칙 정의. 검증 실패 시 두 번째 인자 문자열이 errors에 담김
const emailSchema = z.object({
    // 1. 이메일 값
    email: z
    .string()
    .min(1, "이메일을 입력해 주세요")
    .regex(
        /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
        "이메일 형식이 올바르지 않습니다"
    ),
    // 2. 이메일 인증번호
    verificationCode: z.string().length(6, "인증번호 6자리를 입력해 주세요"),
});

// zod schema에서 type 자동으로 추론 (직접 type 선언 불필요)
type EmailFormData = z.infer<typeof emailSchema>;

// 이메일 인증 단계
export const EmailVerificationStep = ({ onNext }: EmailVerificationStepProps) => {

    const [isEmailVerificated, setIsEmailVerificated] = useState(false);
    const [emailSent, setEmailSent] = useState(false);  // 이메일 전송 여부
    const [popUpConfig, setPopUpConfig] = useState<EmailPopupConfig | null>(null);
    const [codeAttemptsCount, setCodeAttemptsCount] = useState(0);

    // 이메일 전역상태 및 가입 정보
    const { email, setEmail, getEmailVerificationData } = useSignupStore(
        useShallow((state) => ({
            email: state.email,
            setEmail: state.setEmail,
            getEmailVerificationData: state.getEmailVerificationData,
        }))
    );

    const setSignupLogin = useAuthStore((state) => state.setSignupLogin);

    // RHF로 폼 제어
    // resolver : zodResolver로 zod 규칙을 RHF에 연결 (다리 역할)
    // mode "onChange" : 입력할 때마다 실시간 검증 (default : submit 시에만 검증)
    // defaultValues : 각 필드 초기값 (없으면 uncontrolled input 경고 발생)
    const { register, handleSubmit, control, setError, clearErrors, formState: { errors } } = useForm<EmailFormData>({
        resolver: zodResolver(emailSchema),
        mode: "onChange",
        defaultValues: {
            email: email,
            verificationCode: "",
        }
    });

    // SingleInput에 입력되는 값들 실시간 감지
    // register만으로는 컴포넌트 내부에서 현재 값을 변수로 꺼낼 수 없어 useWatch 사용
    // control : useWatch가 RHF 내부 상태에 접근할 수 있도록 연결해주는 객체
    const emailValue = useWatch({ control, name: "email" });
    const codeValue = useWatch({ control, name: "verificationCode" });

    // 이메일 인증번호 요청
    const emailRequestMutation = useMutation({
        mutationFn: requestEmailCode,
        onSuccess: () => {
            setEmailSent(true);
            setCodeAttemptsCount(0);
            clearErrors("verificationCode");
        },
        onError: (error: AxiosError) => {
            if (getServerErrorCode(error) === "41901" || error.response?.status === 409) {
                setPopUpConfig(duplicateEmailPopup);
            } else if (error.response?.status === 429) {
                setPopUpConfig({
                    title: "요청이 너무 많아요.",
                    content: "잠시 후 인증요청 버튼을 눌러 주세요.",
                });
            } else {
                setPopUpConfig({
                    title: "인증 메일을 보내지 못했어요.",
                    content: "이메일 주소를 확인하고 잠시 후 다시 요청해 주세요.",
                });
            }

            setEmailSent(false);
        }
    });

    // 이메일 인증번호 검증 mutation
    const emailVerifyMutation = useMutation({
        mutationFn: verifyEmailCode,
        onSuccess: (data) => {
            // 서버에서 받은 tempToken을 signupToken으로 저장
            // 이후 학교 인증(presign) 등 인증 정보가 필요한 API 호출 시 자동으로 헤더에 포함됨
            setSignupLogin(data.tempToken, {
                id: String(data.userId),
                role: 'USER',
                nextStep: 'DOCUMENT_REQUIRED'
            });
            
            clearErrors("verificationCode");
            setPopUpConfig({ title: "인증완료", content: "" });
            setIsEmailVerificated(true);
        },
        onError: (error: AxiosError) => {
            const errorCode = getServerErrorCode(error);
            if (errorCode === "42032") {
                setCodeAttemptsCount((count) => Math.min(count + 1, MAX_CODE_ATTEMPTS));
                setError("verificationCode", {
                    type: "server",
                    message: PASSWORD_RESET_VERIFY_ERROR_MESSAGES.code,
                });
                return;
            }

            setPopUpConfig(getEmailVerificationErrorPopup(errorCode));
        }
    });

    // 인증요청 클릭 시
    const handleEmailRequest = () => {
        setEmail(emailValue);
        emailRequestMutation.mutate({ email: emailValue });
    };

    // 인증하기 버튼 클릭 시 
    const handleEmailVerify = () => {
        // 이메일 전송 여부 확인
        if (!emailSent) {
            setPopUpConfig({ title: "인증 오류", content: "먼저 인증 요청을 클릭하여 이메일을 전송해 주세요." });
            return;
        }   

        if (errors.verificationCode?.type === "server") clearErrors("verificationCode");
        emailVerifyMutation.mutate({ ...getEmailVerificationData(), code: codeValue });
    }

    // '다음'버튼 클릭 시
    // handleSubmit이 zod 검증을 먼저 실행 → 통과 시에만 onSubmit 호출
    // data : zod 검증을 통과한 폼 전체 필드값 객체 { email, verificationCode }
    const onSubmit = (data : EmailFormData) => {
        setEmail(data.email);
        onNext();
    };

    const isEmailLocked = emailRequestMutation.isPending || emailSent || emailVerifyMutation.isPending || isEmailVerificated;
    const verificationCodeMessage = errors.verificationCode?.message;
    const verificationCodeError = verificationCodeMessage === PASSWORD_RESET_VERIFY_ERROR_MESSAGES.code
        ? `${verificationCodeMessage} [${codeAttemptsCount} / ${MAX_CODE_ATTEMPTS}]`
        : verificationCodeMessage;

    return (
        // handleSubmit(onSubmit) : 문지기(검증) + 통과 후 실행 로직을 하나로 연결
        <form onSubmit={handleSubmit(onSubmit)}>
            
            <div className="absolute inset-0 bg-white px-[25px] flex flex-col overflow-hidden">
                <h1 className="pt-[20px] text-[24px] font-bold leading-[140%] tracking-[-0.6px] text-gray-900 flex-none relative z-10">
                    <p>이메일 인증을</p>
                    <p>진행해 주세요</p>
                </h1>

                <div className="flex-1 overflow-y-auto space-y-[20px] pt-[40px] scrollbar-hide">
                    <SingleInput
                        label='이메일 인증'
                        placeholder='이메일을 입력해 주세요'
                        {...register("email")}
                        readOnly={isEmailLocked}
                        tabIndex={isEmailLocked ? -1 : undefined}
                        inputClassName="read-only:bg-gray-50 read-only:text-gray-750 read-only:focus:border-gray-150 read-only:pointer-events-none read-only:caret-transparent"
                        error={errors.email?.message}
                        successMessage={emailSent ? "인증 메일이 전송되었습니다." : ""}
                        action={
                            <Button
                                label="인증요청"
                                font="m-16"
                                className="w-[74px] h-[48px] rounded-[5px] disabled:text-white"
                                type="button"
                                loading={emailRequestMutation.isPending}
                                disabled={!emailValue || !!errors.email}
                                onClick={handleEmailRequest}
                            />
                        }
                    />

                    <div className={`flex flex-col ${verificationCodeError ? 'gap-[4px]' : 'gap-[8px]'}`}>
                        <SingleInput
                            placeholder="인증 번호 6자리를 입력해 주세요"
                            {...register("verificationCode", {
                                onChange: () => {
                                    if (errors.verificationCode?.type === "server") clearErrors("verificationCode");
                                },
                            })}
                            aria-describedby="signup-email-delivery-hint"
                            error={verificationCodeError}
                            action={
                                <Button
                                    onClick={handleEmailVerify}
                                    label="인증하기"
                                    font="m-16"
                                    loading={emailVerifyMutation.isPending}
                                    className="w-[74px] h-[48px] rounded-[5px] disabled:text-white"
                                    type="button"
                                    disabled={!emailSent || codeValue.length !== 6}
                                />
                            }
                        />
                        <EmailDeliveryHint id="signup-email-delivery-hint" />
                    </div>
                </div>

                <div className="h-[40px] flex-none" />
                
                <div className="flex-none pb-[60px] relative z-10 w-full flex justify-center">
                    <Button 
                        type="submit"
                        disabled={!isEmailVerificated}
                        label="다음" 
                    />
                </div>
            
            </div>

            {popUpConfig && (
                <PopUp
                    isOpen={true}
                    type="confirm"
                    title={popUpConfig.title}
                    content={popUpConfig.content}
                    onClick={() => {
                        setPopUpConfig(null);
                    }}
                />
            )}

            <PopUp
                isOpen={emailRequestMutation.isPending}
                type="loading"
                title="인증번호를 전송하고 있습니다..."
            />
        </form> 
    )
}
