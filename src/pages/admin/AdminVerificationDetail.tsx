import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AxiosError } from "axios";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { requestAdminVerificationDetail, requestAdminVerificationDownloadUrl, requestAdminVerificationProcess } from "../../api/auth";
import { getInstitutionMajors } from "../../api/institutionApi";
import BottomSheetModal from "../../components/BottomSheetModal/BottomSheetModal";
import Button from "../../components/Button";
import SingleInput from "../../components/common/SingleInput";
import Icon from "../../components/Icon";
import PopUp from "../../components/Pop-up";
import { MainHeader } from "../../layouts/headers/MainHeader";
import { useAuthStore } from "../../store/useAuthStore";
import { formatStudentLabel } from "../../utils/formatStudent";

export const AdminVerificationDetail = () => {

    const navigate = useNavigate();
    const { id } = useParams(); // /admin/school-verification/:id
    const queryClient = useQueryClient();

    // 현재 관리자(로그인된 유저)의 ID 가져오기
    const adminId = useAuthStore((state) => Number(state.user!.id));
    const submissionId = Number(id);
    const hasSubmissionId = Number.isInteger(submissionId) && submissionId > 0;
    
    const [isApproveModalOpen, setIsApproveModalOpen] = useState(false);
    const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState("");
    const [isErrorDismissed, setIsErrorDismissed] = useState(false);
    const [showProcessError, setShowProcessError] = useState(false);

    // 승인 모달 입력 데이터 상태 (객체로 통합 관리)
    const [approveForm, setApproveForm] = useState({
        studentName: "",
        institutionId: 1, // 건국대학교 고정
        studentNo: "",
        majorId: ""
    });

    const [majorSearch, setMajorSearch] = useState("");
    const [isMajorListOpen, setIsMajorListOpen] = useState(false);
    const [activeMajorId, setActiveMajorId] = useState<number | null>(null);
    const majorListId = useId();
    const majors = useQuery({
        queryKey: ["institutionMajors", approveForm.institutionId],
        queryFn: () => getInstitutionMajors(approveForm.institutionId),
        enabled: isApproveModalOpen,
    });
    const search = majorSearch.trim();
    const majorList = majors.data ?? [];

    // 정확히 일치한 ID를 맨 위에 두고, 나머지는 서버에서 받은 순서대로 표시
    const exactMajor = majorList.find(major => String(major.id) === search);
    const partialMatches = majorList.filter(major => major !== exactMajor && (
        major.nameKor.includes(search) || String(major.id).includes(search)
    ));
    const options = exactMajor ? [exactMajor, ...partialMatches] : partialMatches;

    // 목록에서 선택한 학과를 우선 사용하고, 직접 입력한 ID는 정확히 일치할 때만 승인에 사용
    const selectedMajor = approveForm.majorId
        ? majorList.find(major => String(major.id) === approveForm.majorId)
        : exactMajor;

    // 검색 중에는 입력값을 유지하고, 학과 선택 후에는 ID 숫자만 표시
    const majorInputValue = selectedMajor && (approveForm.majorId || !isMajorListOpen)
        ? String(selectedMajor.id)
        : majorSearch;
    const showMajorOptions = isMajorListOpen && !majors.isPending && !majors.isError && options.length > 0;
    const activeMajor = showMajorOptions ? options.find(major => major.id === activeMajorId) : undefined;
    const activeMajorOptionId = activeMajor ? `${majorListId}-${activeMajor.id}` : undefined;

    useEffect(() => {
        if (activeMajorOptionId) {
            document.getElementById(activeMajorOptionId)?.scrollIntoView({ block: "nearest" });
        }
    }, [activeMajorOptionId]);

    // 입학년도 유효성 검사 (4자리 숫자, 현재 년도 이하) -> 학번으로 사용 
    const isEntryYearValid = (year: string) => {
        if (!/^\d{4}$/.test(year)) return false;
        const entryYear = parseInt(year, 10);
        const currentYear = new Date().getFullYear();
        return entryYear <= currentYear && entryYear >= 1900;
    };

    // 전체 승인 폼 유효성 검사
    const isApproveFormValid = 
        approveForm.studentName.trim() !== "" && 
        isEntryYearValid(approveForm.studentNo) && 
        !!selectedMajor && !majors.isError;
    
    // 인증 요청 상세 조회 (아이디, 이메일, 파일명, 신청자가 입력한 학번)
    const { data: detail, isLoading: isDetailLoading, isError: isDetailError } = useQuery({
        queryKey: ['verificationDetail', submissionId],
        queryFn: () => requestAdminVerificationDetail({ submissionId }),
        enabled: hasSubmissionId, // id(pathparameter)가 있어야 실행
    })

    // 인증서 파일 다운로드 URL 호출
    const { data: verificationFile, isLoading: isFileLoading, isError: isFileError } = useQuery({
        queryKey: ['verificationFile', submissionId],
        queryFn: () => requestAdminVerificationDownloadUrl({ submissionId: submissionId }),
        enabled: hasSubmissionId, // id(pathparameter)가 있어야 실행
    })

    const isLoading = isDetailLoading || isFileLoading;
    const isError = isDetailError || isFileError;

    // 신청자가 입력한 학번 → "24학번" (미입력이면 빈 문자열)
    const studentLabel = formatStudentLabel(detail?.submittedStudentNo ?? undefined);

    // 인증서 심사 mutation
    const verifyMutation = useMutation({
        mutationFn: requestAdminVerificationProcess,
        onSuccess: () => {
            // 인증서 목록 refetch (queryKey 무효화 -> 캐시 삭제 -> 서버에서 다시 가져옴)
            queryClient.invalidateQueries({ queryKey: ['verificationList'] });
            navigate("/admin/school-verification");
        },
        onError: (error: AxiosError) => {
            const status = error.response?.status;
            if (status === 400) {
                setShowProcessError(true);
            }
        }
    })

    // 인증서 파일 새 창에서 보기
    const handlePreviewClick = () => {
        if (verificationFile?.downloadUrl) {
            window.open(verificationFile.downloadUrl, '_blank');
        }
    };

    // 승인 폼 입력 핸들러
    const handleApproveFormChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;

        setApproveForm(prev => ({
            ...prev,
            [name]: value
        }));
    };

    const closeMajorList = () => {
        setIsMajorListOpen(false);
        setActiveMajorId(null);
    };

    const closeApproveModal = () => {
        closeMajorList();
        setIsApproveModalOpen(false);
    };

    const handleMajorSelect = (majorId: number) => {
        setApproveForm(prev => ({ ...prev, majorId: String(majorId) }));
        setMajorSearch("");
        closeMajorList();
    };

    const handleMajorKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        // 한글 입력을 확정하는 Enter가 학과 선택으로 처리되지 않도록 방지
        if (event.nativeEvent.isComposing) return;

        if (event.key === "Escape" && isMajorListOpen) {
            event.preventDefault();
            closeMajorList();
        }

        const majorToSelect = activeMajor ?? selectedMajor;
        if (event.key === "Enter" && majorToSelect && !majors.isError) {
            event.preventDefault();
            handleMajorSelect(majorToSelect.id);
        }

        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        setIsMajorListOpen(true);
        if (majors.isPending || majors.isError || options.length === 0) return;

        const currentIndex = options.findIndex(major => major.id === activeMajorId);
        const nextIndex = event.key === "ArrowDown"
            ? Math.min(currentIndex + 1, options.length - 1)
            : currentIndex < 0 ? options.length - 1 : Math.max(currentIndex - 1, 0);
        setActiveMajorId(options[nextIndex].id);
    };

    const handleApproveSubmit = () => {
        if (!isApproveFormValid || !selectedMajor || verifyMutation.isPending) return;
        // 승인 API 호출
        verifyMutation.mutate({
            adminId: adminId,
            submissionId: submissionId,
            decision: "APPROVE",
            studentName: approveForm.studentName,
            studentNo: approveForm.studentNo,
            institutionId: approveForm.institutionId,
            majorId: selectedMajor.id
        });
        closeApproveModal();
    }

    const handleRejectSubmit = () => {
        // 거절 API 호출
        verifyMutation.mutate({
            adminId: adminId,
            submissionId: submissionId,
            decision: "REJECT",
            reason: rejectReason
        });
        setIsRejectModalOpen(false);
    }
    
    return (
        <div className="flex flex-col h-full bg-white">
            <MainHeader title="학교 인증 상세페이지" />

            <section className="flex flex-col gap-[20px] px-5">
                <div className="flex py-4 pt-[20px]">
                    <div className="flex w-full min-w-0 items-center gap-[15px]">
                        {/* 아바타 아이콘 */}
                        <div className="flex h-[70px] w-[70px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-150">
                            <Icon name="Navigation_mypage_stroke" className="h-[42px] w-[42px] text-gray-400" />
                        </div>
                    
                        {/* 유저 정보 */}
                        <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
                            <div className="flex min-w-0 items-baseline gap-[6px]">
                                <span
                                    className="min-w-0 break-words text-b-20 text-gray-900 [overflow-wrap:anywhere]"
                                    style={{ letterSpacing: '-0.8px' }}
                                >
                                    {detail?.username || "Unknown"}
                                </span>
                                {studentLabel && (
                                    <span
                                        className="flex-none text-m-16 text-gray-650"
                                        style={{ letterSpacing: '-0.4px' }}
                                    >
                                        {studentLabel}
                                    </span>
                                )}
                            </div>
                            {/* 전화번호 주석 처리 및 이메일 표시 */}
                            {/* <span
                                className="text-gray-750 text-m-16 font-medium"
                                style={{ letterSpacing: '-0.4px' }}
                            >
                                {item?.phoneNum || "010-0000-0000"}
                            </span> */}
                            <span
                                className="break-words text-m-16 font-medium text-gray-750 [overflow-wrap:anywhere]"
                                style={{ letterSpacing: '-0.4px' }}
                            >
                                {detail?.email}
                            </span>
                        </div>
                    </div>
                </div>

                <div className="bg-gray-50 rounded-[10px] w-full">
                    <div className="p-[15px] flex items-center justify-between w-full gap-[15px]">
                        <Icon name="folder" className="flex-none"/>
                        <div className="flex-1 min-w-0">
                            <p className="text-r-14 text-gray-900 break-all">
                                {detail?.originalFilename || "인증서 파일"}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handlePreviewClick}
                            className="w-[60px] flex-none py-[6px] bg-gray-350 text-white text-r-12 rounded-[5px] cursor-pointer active:opacity-80"
                        >
                            보기
                        </button>
                    </div>
                </div>

                <div className="flex gap-[10px] justify-center items-center w-full">
                    <Button 
                        label="거부하기" 
                        onClick={() => setIsRejectModalOpen(true)}
                        className="flex-1 !py-[13px] !h-[45px] !rounded-[10px] !text-SB-16 !bg-[#FFEFEF] !text-[#FF3838]"
                    />
                    <Button 
                        label="승인하기" 
                        onClick={() => setIsApproveModalOpen(true)}
                        className="flex-1 !h-[45px] !rounded-[10px] !text-SB-16"
                    />
                </div>
                    
            </section>

            {/* 승인 모달 */}
            <BottomSheetModal 
                isOpen={isApproveModalOpen} 
                onClose={closeApproveModal}
            >
                <div className="flex max-h-[calc(100dvh_-_64px)] flex-col gap-6 overflow-y-auto px-[25px] pb-8">
                    <div className="flex flex-col gap-4 w-full">
                        <SingleInput 
                            label="이름" 
                            name="studentName"
                            value={approveForm.studentName} 
                            onChange={handleApproveFormChange} 
                            placeholder="이름 입력"
                            className="w-full" 
                        />
                        <SingleInput 
                            label="학교" 
                            name="institutionName"
                            value="건국대학교" 
                            disabled
                            placeholder="학교"
                            className="w-full [&_input]:!text-gray-900" 
                        />
                        <SingleInput 
                            label="입학년도" 
                            name="studentNo"
                            value={approveForm.studentNo} 
                            onChange={handleApproveFormChange} 
                            placeholder="입학년도 입력"
                            className="w-full" 
                        />
                        <div onBlur={event => {
                            if (!event.currentTarget.contains(event.relatedTarget)) closeMajorList();
                        }}>
                            <SingleInput
                                label="학과"
                                name="majorSearch"
                                value={majorInputValue}
                                placeholder="학과 이름 또는 ID 입력"
                                autoComplete="off"
                                role="combobox"
                                aria-label="학과"
                                aria-autocomplete="list"
                                aria-expanded={showMajorOptions}
                                aria-controls={showMajorOptions ? majorListId : undefined}
                                aria-activedescendant={activeMajorOptionId}
                                onFocus={() => setIsMajorListOpen(true)}
                                onClick={() => setIsMajorListOpen(true)}
                                onKeyDown={handleMajorKeyDown}
                                onChange={event => {
                                    // 새 검색은 목록 맨 위부터 보여주고, 이전에 선택한 학과 ID는 비움
                                    document.getElementById(majorListId)?.scrollTo({ top: 0 });
                                    setMajorSearch(event.target.value);
                                    setApproveForm(prev => ({ ...prev, majorId: "" }));
                                    setActiveMajorId(null);
                                    setIsMajorListOpen(true);
                                }}
                            />
                            {showMajorOptions && (
                                <div id={majorListId} role="listbox" aria-label="학과 검색 결과"
                                    className="mt-1 max-h-[250px] overflow-y-auto overscroll-contain rounded-[5px] border border-gray-150 bg-gray-100">
                                    {options.map(major => (
                                        <button
                                            key={major.id}
                                            id={`${majorListId}-${major.id}`}
                                            type="button"
                                            role="option"
                                            aria-selected={major.id === selectedMajor?.id}
                                            tabIndex={-1}
                                            onMouseDown={event => event.preventDefault()}
                                            onClick={() => handleMajorSelect(major.id)}
                                            className={`w-full border-b border-gray-150 p-[15px] text-left text-r-16-hn last:border-b-0 hover:bg-gray-200 ${
                                                major.id === activeMajorId ? 'bg-gray-200' : ''
                                            } ${major.id === selectedMajor?.id ? 'text-primary' : 'text-gray-750'}`}
                                        >
                                            {major.nameKor} ({major.id})
                                        </button>
                                    ))}
                                </div>
                            )}
                            {majors.isPending && <p role="status" className="mt-2 text-r-14 text-gray-650">학과 조회 중</p>}
                            {majors.isError && (
                                <button type="button" className="mt-2 text-r-14 text-primary" onClick={() => majors.refetch()}>
                                    학과 목록 다시 불러오기
                                </button>
                            )}
                            {isMajorListOpen && !majors.isPending && !majors.isError && !options.length && (
                                <p role="status" className="mt-2 text-r-14 text-gray-650">검색 결과 없음</p>
                            )}
                        </div>
                    </div>
                    <Button 
                        label={verifyMutation.isPending ? "처리 중..." : "승인하기"} 
                        onClick={handleApproveSubmit}
                        disabled={!isApproveFormValid || verifyMutation.isPending}
                        className={`w-full !max-w-none !text-white !h-[50px] !rounded-[27px] 
                            ${(!isApproveFormValid || verifyMutation.isPending) 
                                ? '!bg-gray-150' 
                                : 'bg-primary'
                            }`}
                    />
                </div>
            </BottomSheetModal>

            {/* 거절 모달 */}
            <BottomSheetModal 
                isOpen={isRejectModalOpen} 
                onClose={() => setIsRejectModalOpen(false)}
            >
                <div className="flex flex-col px-[25px] pb-8 gap-6">
                    <div className="flex flex-col gap-2">
                        <span className="text-m-16 text-gray-900">거부사유</span>
                        <textarea 
                            className="w-full h-[180px] p-4 rounded-[10px] border border-gray-150 focus:outline-none focus:border-primary resize-none text-r-16 text-gray-900 placeholder:text-gray-400"
                            placeholder="거부 상세사유 입력"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                        />
                    </div>
                    <Button 
                        label={verifyMutation.isPending ? "처리 중..." : "거부하기"} 
                        onClick={handleRejectSubmit}
                        disabled={!rejectReason.trim() || verifyMutation.isPending}
                        className={`w-full !max-w-none !h-[50px] !rounded-[27px] ${(!rejectReason.trim() || verifyMutation.isPending) ? '!bg-gray-150 !text-gray-400' : '!bg-[#FFEFEF] !text-[#FF3838]'}`}
                    />
                </div>
            </BottomSheetModal>

            <PopUp 
                isOpen={isLoading} 
                type="loading" 
                title="데이터를 불러오는 중입니다..." 
            />

            {/* 에러 팝업 (에러가 발생했고 + 아직 닫지 않았을 때만 노출) */}
            <PopUp 
                isOpen={isError && !isErrorDismissed} 
                type="error" 
                title="오류 발생" 
                content="데이터를 불러오는 중 문제가 발생했습니다." 
                buttonText="닫기"
                onClick={() => setIsErrorDismissed(true)}
            />

            {/* 심사 처리 에러 팝업 (400 등) */}
            <PopUp 
                isOpen={showProcessError} 
                type="error" 
                title="처리 불가" 
                content="요청값 검증에 실패했거나\n현재 처리할 수 없는 상태입니다." 
                buttonText="확인"
                onClick={() => setShowProcessError(false)}
            />

            {/* 심사 처리 로딩 팝업 */}
            <PopUp 
                isOpen={verifyMutation.isPending} 
                type="loading" 
                title="심사 결과를 전송하고 있습니다..." 
            />
        </div>
    );
};
