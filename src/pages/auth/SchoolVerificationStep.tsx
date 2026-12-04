import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { SchoolDocType } from "../../api-types/authApiTypes";
import { requestSchoolVerification, requestSchoolVerificationPresign } from "../../api/auth";
import Button from "../../components/Button";
import ButtonWhite from "../../components/ButtonWhite";
import SingleInput from "../../components/common/SingleInput";
import Icon from "../../components/Icon";
import PopUp from "../../components/Pop-up";
import CheckBoxToggle from "../../components/Toggle/CheckBoxToggle";
import { useAuthStore } from "../../store/useAuthStore";
import { useSignupStore } from "../../store/useSignupStore";
import { uploadFileToS3 } from "../../utils/s3Upload";

interface SchoolVerificationStepProps {
    onNext: () => void;
}

const DOCUMENT_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const DOCUMENT_FILE_ERRORS = {
    type: {
        title: "지원하지 않는 파일 형식이에요.",
        content: "JPEG, PNG, WebP 또는 PDF 파일을 선택해 주세요.",
    },
    size: {
        title: "파일 용량 초과",
        content: "파일 크기는 10MB를 초과할 수 없습니다.",
    },
};

// 학번 9자리 검사 결과 (앞 4자리 = 입학년도라 올해보다 뒤일 수 없음)
const getStudentNoError = (value: string): 'length' | 'year' | null => {
    if (value.length >= 4 && Number(value.slice(0, 4)) > new Date().getFullYear()) return 'year';
    if (!/^\d{9}$/.test(value)) return 'length';
    return null;
};

// 학교 인증 자료 제출 화면
export const SchoolVerificationStep = ({ onNext }: SchoolVerificationStepProps) => {
    const [showPreview, setShowPreview] = useState(false);
    const [showPopUp, setShowPopUp] = useState(false);
    const [showConfirmPopUp, setShowConfirmPopUp] = useState(false);
    const [showMountPopUp, setShowMountPopUp] = useState(true);
    const [showErrorPopUp, setShowErrorPopUp] = useState(false);
    const [fileError, setFileError] = useState<keyof typeof DOCUMENT_FILE_ERRORS | null>(null);
    const [docType, setDocType] = useState<SchoolDocType>('ENROLLMENT_CERTIFICATE');
    const [isSubmitting, setIsSubmitting] = useState(false); // 전체 제출 상태 관리
    const [isStudentNoMissing, setIsStudentNoMissing] = useState(false); // 첨부 서류에 학번이 없음 체크
    const [studentNo, setStudentNo] = useState("");
    const [isStudentNoTouched, setIsStudentNoTouched] = useState(false);

    const { verificationFile, setVerificationFile, isVerificationSubmitted, setIsVerificationSubmitted } = useSignupStore(
        useShallow((state) => {
            return {
                verificationFile: state.verificationFile,
                setVerificationFile: state.setVerificationFile,
                isVerificationSubmitted: state.isVerificationSubmitted,
                setIsVerificationSubmitted: state.setIsVerificationSubmitted
            }
        } )
    );

    // 로그인/가입 세션에서 유저 ID 가져오기
    const userId = useAuthStore((state) => state.user?.id ? Number(state.user.id) : null);

    // selectedFile 변경 시 previewUrl 생성 
    const previewUrl = useMemo(() => {
        return verificationFile ? URL.createObjectURL(verificationFile) : null;
    }, [verificationFile]);

    // URL cleanup (메모리 누수 방지)
    useEffect(() => {
        return () => {
            if (previewUrl) {
                URL.revokeObjectURL(previewUrl);
            }
        };
    }, [previewUrl]);

    // 파일 첨부
    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        if (!file) return;

        if (!DOCUMENT_CONTENT_TYPES.includes(file.type)) {
            setFileError("type");
            input.value = "";
            return;
        }

        if (file.size > 10 * 1024 * 1024) {
            setFileError("size");
            input.value = "";
            return;
        }

        setVerificationFile(file);
    };

    // 미리보기 클릭
    const handlePreviewClick = () => {  
        setShowPreview(true);  
    };

    // 첨부파일 삭제
    const handleRemoveFile = () => {
        setVerificationFile(null);
        setShowPreview(false);
    };

    // 학번 입력 : 숫자만, 최대 9자리
    const handleStudentNoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setStudentNo(event.target.value.replace(/\D/g, "").slice(0, 9));
    };

    const studentNoError = getStudentNoError(studentNo);
    // 체크했으면 학번이 유효해야 제출 가능
    const isStudentNoReady = !isStudentNoMissing || studentNoError === null;
    // 입학년도 오류는 바로, 자릿수 부족은 입력칸을 벗어난 뒤에만 안내
    const studentNoErrorMessage =
        studentNoError === 'year' ? "학번 앞 4자리(입학년도)를 다시 확인해 주세요"
        : studentNoError === 'length' && isStudentNoTouched && studentNo !== "" ? "학번 9자리를 입력해 주세요"
        : undefined;

    const handleShowPopup = () => {
        setShowPopUp(true);
    };

    const handlePopUpClose = () => {
        setShowPopUp(false);
    };

    const handleConfirmPopUpClose = () => {
        setShowConfirmPopUp(false);
    };

    // presign api 연동
    const presignMutation = useMutation({
        mutationFn: requestSchoolVerificationPresign,
    });

    // 인증서 제출 api 연동 
    const verifyRequestMutation = useMutation({
        mutationFn: requestSchoolVerification,
    });

    // 인증서 제출 함수 
    const handleVerificationSubmit = async () => {
        if (!verificationFile || userId === null || userId === undefined) {
            console.error("제출 실패: 파일 또는 유저 ID가 없습니다.", { verificationFile, userId });
            return;
        }

        setIsSubmitting(true);
        setShowPopUp(false);

        try {
            // Step 1: Presigned URL 발급 요청
            const presignData = await presignMutation.mutateAsync({
                userId,
                contentType: verificationFile.type,
                size: verificationFile.size,
                originalFilename: verificationFile.name
            });

            // Step 2: S3에 파일 직접 업로드
            await uploadFileToS3(
                presignData.uploadUrl,
                verificationFile,
                presignData.requiredHeaders
            );

            // Step 3: 백엔드에 업로드 완료 및 검증 요청
            await verifyRequestMutation.mutateAsync({
                docType: docType,
                documentKey: presignData.fileKey,
                // 체크한 경우에만 학번 전송 (미체크 시 null)
                studentNo: isStudentNoMissing ? studentNo : null
            });

            // 모든 단계 성공 시
            setShowConfirmPopUp(true);
            setIsVerificationSubmitted(true);
        } catch {
            setShowErrorPopUp(true);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="absolute inset-0 bg-white px-[25px] flex flex-col overflow-hidden">
            <h1 className="pt-[20px] text-[24px] font-bold leading-[140%] tracking-[-0.6px] text-gray-900 flex-none relative z-10">
                건국대 학생 · 동문 인증
            </h1>

            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                <h2 className="pt-[10px] text-m-14 text-gray-750 tracking-[-0.56px] leading-[140%]">
                    {docType === 'GRADUATION_CERTIFICATE'
                        ? "학생증, 학력조회 화면 또는 졸업 · 학위증명서를 첨부해주세요"
                        : "학생증, 학력조회 화면 또는 재학 · 휴학증명서를 첨부해주세요"}
                    <br/>
                    인증에 사용되며 인증완료후에 폐기됩니다
                </h2>

                <ul className="pt-[12px] flex flex-col gap-[4px] text-r-12 text-gray-650 tracking-[-0.48px] leading-[140%] break-keep">
                    <li>· <span className="text-m-12 text-gray-900 mr-[1.25px]">이름 · 학과 · 학번(입학년도)</span>만 보이게 첨부해 주세요</li>
                    <li>· 학력조회 : 학사정보시스템 → 학적 → 학적관리 → 학력조회</li>
                    {docType === 'GRADUATION_CERTIFICATE' && (
                        <li>· 학력조회 화면은 학적상태까지 보이게 캡처해 주세요</li>
                    )}
                </ul>

                <p className="pt-[29px] text-m-16 text-gray-750 tracking-[-0.56px] leading-[140%]">파일첨부</p>

                <div className="pt-[10px]">
                    {!verificationFile ? (
                        <>
                            <label
                                htmlFor="file-upload"
                                className="flex items-center justify-center gap-[12px] w-full h-[54px] bg-gray-150 rounded-[10px] border-2 border-dashed border-gray-200 cursor-pointer"
                            >
                                <Icon name="folder" />
                                <span className="text-r-16 text-gray-650">
                                    인증 파일 첨부 (JPEG, PNG, WebP, PDF)
                                </span>
                            </label>
                            <input
                                id="file-upload"
                                type="file"
                                accept={DOCUMENT_CONTENT_TYPES.join(",")}
                                onChange={handleFileChange}
                                className="hidden"
                            />
                        </>
                    ) : (
                        <div className="p-[16px] bg-gray-50 rounded-[10px] flex items-center gap-[12px]">
                            <Icon name="folder" className="flex-none"/>
                            <div className="flex-1 min-w-0">
                                <p className="text-r-14 text-gray-900 break-all">{verificationFile.name}</p>
                                <p className="text-r-12 text-gray-500 mt-[4px]">
                                    {(verificationFile.size / 1024).toFixed(1)} KB
                                </p>
                            </div>
                            <div className="flex items-center gap-[6px] flex-none">
                                <Button
                                    label="미리보기"
                                    font="r-12"
                                    className="w-[72px] flex-none h-auto px-[12px] py-[6px] rounded-[5px]"
                                    onClick={handlePreviewClick}
                                />
                                <button
                                    onClick={handleRemoveFile}
                                    disabled={isVerificationSubmitted}
                                    className="w-[48px] flex-none px-[12px] py-[6px] bg-gray-200 text-gray-700 text-r-12 rounded-[5px] "
                                >
                                    삭제
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => setIsStudentNoMissing((prev) => !prev)}
                    disabled={isVerificationSubmitted || isSubmitting}
                    aria-pressed={isStudentNoMissing}
                    className="mt-[16px] flex items-center gap-[8px] w-full text-left disabled:opacity-50"
                >
                    {/* pointer-events-none : 버튼 클릭으로만 토글 */}
                    <CheckBoxToggle checked={isStudentNoMissing} readOnly tabIndex={-1} className="pointer-events-none flex-none" />
                    <span className="text-r-14 text-gray-750 tracking-[-0.56px] leading-[140%]">
                        [선택] 첨부한 서류에 학번(입학년도)이 없어요
                    </span>
                </button>

                {isStudentNoMissing && (
                    <SingleInput
                        className="pt-[10px]"
                        name="studentNo"
                        value={studentNo}
                        onChange={handleStudentNoChange}
                        onBlur={() => setIsStudentNoTouched(true)}
                        placeholder="학번 9자리 입력 (예: 202412345)"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={9}
                        disabled={isVerificationSubmitted || isSubmitting}
                        error={studentNoErrorMessage}
                        aria-label="학번 9자리"
                    />
                )}
            </div>

            <div className="flex-none pb-[60px]">
                <div className="flex flex-col items-center gap-[10px]">
                    <ButtonWhite 
                        label={isSubmitting ? "제출 중..." : "인증 요청"} 
                        onClick={handleShowPopup} 
                        disabled={(!verificationFile) || !isStudentNoReady || isVerificationSubmitted || isSubmitting}
                    />
                    <Button 
                        disabled={!isVerificationSubmitted || isSubmitting}
                        label="다음"
                        onClick={onNext}
                        className="mx-auto"
                    />
                </div>
            </div>

            {showPopUp && (
                <PopUp
                    isOpen={showPopUp}
                    type="info"
                    title="인증 파일을 제출하시겠습니까?"
                    content="파일 제출은 다시 할 수 없습니다."
                    leftButtonText="취소"
                    rightButtonText="제출"
                    onLeftClick={handlePopUpClose}
                    onRightClick={handleVerificationSubmit}
                    isActionPending={isSubmitting}
                />
            )}

            {showConfirmPopUp && (
                <PopUp
                    isOpen={showConfirmPopUp}
                    type="confirm"
                    title="제출 완료 되었습니다"
                    buttonText="확인"
                    onClick={handleConfirmPopUpClose}
                />
            )}

            {showErrorPopUp && (
                <PopUp
                    isOpen={showErrorPopUp}
                    type="error"
                    title="제출 실패"
                    content="인증 파일 제출 중 오류가 발생했습니다\n다시 시도해 주세요."
                    buttonText="확인"
                    onClick={() => setShowErrorPopUp(false)}
                />
            )}

            {fileError && (
                <PopUp
                    isOpen
                    type="error"
                    title={DOCUMENT_FILE_ERRORS[fileError].title}
                    content={DOCUMENT_FILE_ERRORS[fileError].content}
                    buttonText="확인"
                    onClick={() => setFileError(null)}
                />
            )}

            {showMountPopUp && (
                <PopUp
                    isOpen={showMountPopUp}
                    type="info"
                    title="학적 상태를 선택해 주세요"
                    content="상태에 따라 제출 서류가 달라집니다."
                    leftButtonText="졸업생"
                    rightButtonText="재학/휴학생"
                    onLeftClick={() => {
                        setDocType('GRADUATION_CERTIFICATE');
                        setShowMountPopUp(false);
                    }}
                    onRightClick={() => {
                        setDocType('ENROLLMENT_CERTIFICATE');
                        setShowMountPopUp(false);
                    }}
                />
            )}
            
            {showPreview && previewUrl && (
                <div 
                    className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50"
                    onClick={() => setShowPreview(false)}
                >
                    <div className="relative" onClick={(e) => e.stopPropagation()}>
                        <button
                            onClick={() => setShowPreview(false)}
                            className="absolute -top-[40px] right-0 text-white text-[24px]  z-10"
                        >
                            ✕
                        </button>
                        
                        {verificationFile?.type.startsWith('image/') ? (
                            <img 
                                src={previewUrl} 
                                alt="미리보기" 
                                className="max-w-[90vw] max-h-[90dvh] rounded-[10px]"
                            />
                        ) : (
                            <iframe 
                                src={previewUrl} 
                                className="w-[90vw] h-[90dvh] max-w-[800px] max-h-[600px] rounded-[10px] bg-white"
                                title="PDF 미리보기"
                            />
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};
