import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useShallow } from 'zustand/react/shallow';
import { checkIdDuplicate } from '../../api/auth';
import Button from '../../components/Button';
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
    const inputAreaRef = useRef<HTMLDivElement>(null);
    const inputFieldsRef = useRef<HTMLDivElement>(null);
    const scrollIndicatorRef = useRef<HTMLSpanElement>(null);
    const scrollDragRef = useRef<{ pointerId: number; startY: number; startScrollTop: number } | null>(null);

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

    // 입력 영역의 스크롤 위치를 오른쪽 막대 위치에 반영
    useEffect(() => {
        const inputArea = inputAreaRef.current;
        const inputFields = inputFieldsRef.current;
        const indicator = scrollIndicatorRef.current;
        if (!inputArea || !inputFields || !indicator) return;

        const updateIndicator = () => {
            const { clientHeight, scrollHeight, scrollTop } = inputArea;
            const maxScroll = scrollHeight - clientHeight;
            const canScroll = clientHeight > 0 && maxScroll > 0;

            // 스크롤 영역 맨 끝에 닿기 전까지만 막대 표시 (소수점 스크롤 오차 1px 허용)
            const showIndicator = canScroll && scrollTop < maxScroll - 1;
            indicator.style.opacity = showIndicator ? "1" : "0";
            indicator.style.pointerEvents = showIndicator ? "auto" : "none";
            if (!canScroll) return;

            const progress = Math.min(1, Math.max(0, scrollTop / maxScroll));
            const travel = clientHeight - indicator.offsetHeight;
            indicator.style.transform = `translateY(${progress * travel}px)`;
        };

        // 화면 높이와 입력 오류 메시지로 폼 높이가 바뀔 때도 막대 갱신
        const observer = new ResizeObserver(updateIndicator);
        observer.observe(inputArea);
        observer.observe(inputFields);
        inputArea.addEventListener("scroll", updateIndicator, { passive: true });
        updateIndicator();

        return () => {
            observer.disconnect();
            inputArea.removeEventListener("scroll", updateIndicator);
        };
    }, []);

    const handleScrollDragStart = (event: PointerEvent<HTMLSpanElement>) => {
        const inputArea = inputAreaRef.current;
        if (!inputArea || event.button !== 0 || scrollDragRef.current) return;

        event.preventDefault();
        // 막대 밖으로 포인터가 이동해도 드래그를 이어서 처리
        event.currentTarget.setPointerCapture(event.pointerId);
        scrollDragRef.current = {
            pointerId: event.pointerId,
            startY: event.clientY,
            startScrollTop: inputArea.scrollTop,
        };
    };

    const handleScrollDragMove = (event: PointerEvent<HTMLSpanElement>) => {
        const inputArea = inputAreaRef.current;
        const drag = scrollDragRef.current;
        if (!inputArea || !drag || drag.pointerId !== event.pointerId) return;

        const maxScroll = inputArea.scrollHeight - inputArea.clientHeight;
        const travel = inputArea.clientHeight - event.currentTarget.offsetHeight;
        if (maxScroll <= 0 || travel <= 0) return;

        // 막대를 움직인 거리를 실제 입력 영역의 스크롤 거리로 환산
        const scrollDelta = (event.clientY - drag.startY) * maxScroll / travel;
        inputArea.scrollTop = drag.startScrollTop + scrollDelta;
    };

    const handleScrollDragEnd = (event: PointerEvent<HTMLSpanElement>) => {
        if (scrollDragRef.current?.pointerId === event.pointerId) scrollDragRef.current = null;
    };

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
                <div className="relative mt-[84px] flex min-h-0 flex-1 flex-col">
                    <div
                        ref={inputAreaRef}
                        role="region"
                        aria-label="가입 정보 입력란"
                        tabIndex={0}
                        className="min-h-0 flex-1 overflow-y-auto overscroll-y-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                    >
                        <div ref={inputFieldsRef} className="space-y-[30px]">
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
                                    {...register("confirmPassword")}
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
                    </div>
                    <span
                        ref={scrollIndicatorRef}
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-[25px] top-0 flex h-[90px] max-h-[75%] w-[25px] cursor-grab touch-none select-none pl-[5px] opacity-0 transition-opacity duration-300 ease-out active:cursor-grabbing"
                        onPointerDown={handleScrollDragStart}
                        onPointerMove={handleScrollDragMove}
                        onLostPointerCapture={handleScrollDragEnd}
                    >
                        <span className="h-full w-[5px] rounded-full bg-[var(--Gray-600,#A1A1A1)]" />
                    </span>
                </div>

                {/* 3. 하단 버튼 구역 (고정) */}
                <div className="h-[40px] flex-none" />
                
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
