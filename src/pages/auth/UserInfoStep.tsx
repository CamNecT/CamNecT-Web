import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useShallow } from 'zustand/react/shallow';
import { checkIdDuplicate } from '../../api/auth';
import Button from '../../components/Button';
import Icon from '../../components/Icon';
import PressableMotion from '../../components/PressableMotion';
import SingleInput from '../../components/common/SingleInput';
import { useSignupStore } from "../../store/useSignupStore";
import { z } from './zod';

interface UserInfoStepProps {
    onNext: () => void;
}

const passwordPattern = /^(?=.*\d)(?=.*[a-z])[A-Za-z0-9!@#$%^&*()_+={}[\]|\\:;"'<>,.?/~`-]{8,16}$/;

// zod : input 데이터 규칙 검사기
// .refine() : 필드간 비교
const userInfoSchema = z.object({
        name: z
            .string()
            .min(1, "이름을 입력해 주세요")
            .regex(/^(?:[가-힣]+|[a-zA-Z]+)$/, "이름은 한글 또는 영문만 입력할 수 있습니다"),
        // phoneNum: z
        //     .string() 
        //     .regex(/^01[0-9]\d{8}$/, "전화번호 형식이 올바르지 않습니다"),
        username: z
            .string()
            .min(1, "아이디를 입력해 주세요")
            .regex(/^[a-z0-9]+$/, "아이디는 영문 소문자와 숫자만 입력 가능합니다"),
        password: z
            .string()
            .regex(
                passwordPattern,
                "비밀번호는 8~16자, 숫자 1개 이상, 소문자 1개 이상, 공백 없이 영문/숫자/특수문자만 사용 가능합니다"
            ),
        confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
        message: "비밀번호가 일치하지 않습니다",
        path: ["confirmPassword"],
    });

// .infer : zod 스키마에서 만든 사용자 입력 요소를 타입화
type UserInfoFormData = z.infer<typeof userInfoSchema>;

// 가입자 정보 입력 단계 (이름 / 아이디 / 비밀번호)
export const UserInfoStep = ({ onNext }: UserInfoStepProps) => {

    const [isUserNameChecked, setIsUserNameChecked] = useState(false);  // 아이디 중복확인 여부
    const [isConfirmPasswordBelow, setIsConfirmPasswordBelow] = useState(false);
    const inputAreaRef = useRef<HTMLDivElement>(null);
    const confirmPasswordRef = useRef<HTMLInputElement>(null);

    const {
        username, setUsername,
        password, setPassword,
        name, setName,
        // phoneNum, setPhoneNum
    } = useSignupStore(
        useShallow((state) => ({
            username: state.username,
            setUsername: state.setUsername,
            password: state.password,
            setPassword: state.setPassword,
            name: state.name,
            setName: state.setName,
            // phoneNum: state.phoneNum,
            // setPhoneNum: state.setPhoneNum
        }))
    );

    // React Hook Form : 여러개의 input 값 관리 (유효성 검사, 에러처리, submit처리)
    // isValid : 입력된 데이터들 유효확인
    const { register, handleSubmit, control,
        setError, clearErrors, formState: { errors, isValid } } = useForm({
        resolver: zodResolver(userInfoSchema), // 검증은 zod로
        mode: "onChange", // 입력될 때 마다 검사
        defaultValues: {
            name: name,
            // phoneNum: phoneNum,
            username: username,
            password: password,
            confirmPassword: ""
        }
    });

    // SingleInput에 입력되는 값들 실시간 감지
    const userNameValue = useWatch({ control, name: "username" });
    const passwordValue = useWatch({ control, name: "password" });
    const confirmPasswordValue = useWatch({ control, name: "confirmPassword" });
    const { ref: confirmPasswordFieldRef, ...confirmPasswordField } = register("confirmPassword");

    // 비밀번호 확인 입력칸이 스크롤 영역 아래에 가려져 있는 동안 화살표 표시
    useEffect(() => {
        const inputArea = inputAreaRef.current;
        const confirmPasswordInput = confirmPasswordRef.current;
        if (!inputArea || !confirmPasswordInput) return;

        const observer = new IntersectionObserver(([entry]) => {
            if (!entry.rootBounds) return;

            setIsConfirmPasswordBelow(entry.boundingClientRect.bottom > entry.rootBounds.bottom);
        }, { root: inputArea, threshold: [0, 1] });

        observer.observe(confirmPasswordInput);
        return () => observer.disconnect();
    }, []);

    const idCheckMutation = useMutation({
        mutationFn: checkIdDuplicate,

        onSuccess: (isAvailable) => {
            if (isAvailable) {
                clearErrors("username");
                setIsUserNameChecked(true);
            } else {
                setError("username", {
                    type: "manual",
                    message: "이미 사용 중인 아이디입니다",
                });
                setIsUserNameChecked(false);
            }
        },

        onError: () => {
            setError("username", {
                type: "manual",
                message: "중복 확인 중 오류가 발생했습니다",
            });
            setIsUserNameChecked(false);
        }
    })

    // 아이디 중복확인 함수 
    const handleCheckUserName = () => {

        idCheckMutation.mutate({ username: userNameValue });
    };

    const onSubmit = (data : UserInfoFormData) => {

        setName(data.name);
        // setPhoneNum(data.phoneNum);
        setUsername(data.username);
        setPassword(data.password);
        onNext();
    };

    //


    // handleSubmit : 모든 input값을 zod로 검증한 후 onSubmit 실행
    return (
        <form onSubmit={handleSubmit(onSubmit)}>

            <div className="flex flex-col overflow-hidden absolute inset-0 bg-white px-[25px]">
                {/* 1. 헤더 섹션 (고정) */}
                <h1 className="flex-none relative z-10 pt-[20px] text-[24px] font-bold leading-[140%] tracking-[-0.6px] text-gray-900 ">
                    <p>가입정보를 입력해주세요</p>
                </h1>
                
                {/* 2. 입력 섹션 (스크롤 가능) */}
                {/* overflow-y-auto : 넘치면 스크롤, flex-1 : 남은 공간 차지 (유동적) */}
                {/* 헤더 아래 84px 여백은 스크롤 영역 밖에 고정 */}
                <div ref={inputAreaRef} className="mt-[84px] flex-1 min-h-0 overflow-y-auto overscroll-y-none space-y-[30px] scrollbar-hide">
                    {/* 이름 */}
                    <SingleInput 
                        label='이름' 
                        placeholder='이름을 입력해 주세요' 
                        {...register("name")} 
                        error={errors.name?.message} 
                    /> 

                    {/* 아이디 : 중복확인 버튼은 action 슬롯에 넣어 인풋과 자동 정렬 */}
                    <SingleInput
                        label='아이디'
                        placeholder='아이디를 입력해 주세요'
                        {...register("username", {
                            onChange: () => setIsUserNameChecked(false),
                        })}
                        error={errors.username?.message}
                        successMessage={isUserNameChecked ? "사용 가능한 아이디입니다" : ""}
                        action={
                            <Button
                                label="중복확인"
                                font="m-16"
                                className="w-[74px] h-[48px] rounded-[5px] disabled:text-white"
                                type="button"
                                disabled={!userNameValue || !!errors.username}
                                onClick={handleCheckUserName}
                            />
                        }
                    />

                    {/* 비밀번호 그룹: 라벨 하나에 인풋 두 개가 '긴밀하게' 붙어있는 구조 */}
                    <div className="space-y-[12px]">
                        <SingleInput 
                            label='비밀번호' 
                            placeholder='비밀번호를 입력해 주세요' 
                            type="password"
                            helperText="비밀번호 조건"
                            {...register("password")}
                            error={errors.password?.message}
                        /> 
                        <SingleInput 
                            placeholder='비밀번호 재확인' 
                            type="password"
                            helperText="비밀번호를 한번 더 입력해 주세요"
                            {...confirmPasswordField}
                            ref={input => {
                                confirmPasswordRef.current = input;
                                confirmPasswordFieldRef(input);
                            }}
                            error={errors.confirmPassword?.message}
                            successMessage={
                                passwordValue && 
                                confirmPasswordValue && 
                                passwordValue === confirmPasswordValue && 
                                !errors.confirmPassword &&
                                !errors.password
                                    ? "비밀번호 설정이 완료되었습니다." 
                                    : ""
                            }
                        /> 
                    </div>

                    {/* 전화번호 관련 주석처리 */}
                    {/* <SingleInput 
                        label='전화번호' 
                        helperText='하이픈(-) 없이 숫자만 입력해주세요' 
                        placeholder='전화번호를 입력해 주세요' 
                        {...register("phoneNum")}
                        error={errors.phoneNum?.message}
                    /> */}
                </div>

                {/* 3. 하단 버튼 구역 (고정) */}
                <div className="flex h-[40px] flex-none items-center justify-center">
                    {isConfirmPasswordBelow && (
                        <PressableMotion
                            as="button"
                            intensity="soft"
                            type="button"
                            aria-label="비밀번호 확인으로 이동"
                            className="inline-flex items-center justify-center rounded-full bg-white p-[8px] shadow-[0_2px_8px_0_rgba(0,0,0,0.08)]"
                            onClick={event => {
                                const inputArea = inputAreaRef.current;
                                if (!inputArea) return;

                                if (event.detail === 0) confirmPasswordRef.current?.focus({ preventScroll: true });
                                inputArea.scrollTo({ top: inputArea.scrollHeight, behavior: "smooth" });
                            }}
                        >
                            <Icon name="chat_preview_arrow_down" size={14} />
                        </PressableMotion>
                    )}
                </div>
                
                <div className="flex-none pb-[60px] relative z-10 w-full flex justify-center">
                    <Button 
                        disabled={!isValid || !isUserNameChecked}
                        label="다음" 
                        type = "submit"
                    />
                </div>
            </div>
        </form>
    )
}
