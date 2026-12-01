import { AxiosError } from 'axios';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type {
    CommunityAttachment,
    CommunityErrorResponse,
    CommunityTagSuggestionBody,
    CommunityUploadPresignItemResponse,
    UpdateCommunityPostBody,
} from '../../api-types/communityApiTypes';
import {
    createCommunityPost,
    getCommunityPostDetail,
    getCommunityTagSuggestions,
    postCommunityUploadPresign,
    updateCommunityPost,
} from '../../api/community';
import BoardTypeToggle from '../../components/BoardTypeToggle';
import BottomSheetModal from '../../components/BottomSheetModal/BottomSheetModal';
import FilterHeader from '../../components/FilterHeader';
import Icon from '../../components/Icon';
import PopUp from '../../components/Pop-up';
import { getRequestErrorKind } from '../../components/requestErrorPopup';
import TagsFilterModal from '../../components/TagsFilterModal';
import { COMMUNITY_ERROR_CODES } from '../../constants/serverErrors/communityErrors';
import { useFileUpload } from '../../hooks/useFileUpload';
import { useTagList } from '../../hooks/useTagList';
import { EmptyLayout } from '../../layouts/EmptyLayout';
import { useAuthStore } from '../../store/useAuthStore';
import type { CommunityPostDetail } from '../../types/community';
import { mapToCommunityPostDetail } from '../../utils/communityMapper';
import { getFileName } from '../../utils/getFileName';
import { getServerErrorCode } from '../../utils/getServerErrorCode';
import { useCommunityErrorPopup } from './hooks/useCommunityErrorPopup';

// 프론트에서도 Community Bean Validation과 동일한 경계를 적용해 불필요한 업로드/요청을 막는다.
const MAX_TITLE_LENGTH = 200;
const MAX_CONTENT_LENGTH = 20_000;
const MAX_ATTACHMENTS = 3;
const MAX_FILENAME_LENGTH = 255;
const MAX_FILE_SIZE_MB = 10;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_TAG_SUGGESTION_IMAGE_BYTES = 8_000_000;
const IMAGE_TAG_SUGGESTION_TIMEOUT_MS = 70_000;
const ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
]);
const isControlCharacter = (character: string) => {
    const code = character.charCodeAt(0);
    return code <= 31 || (code >= 127 && code <= 159);
};

const sanitizeTitle = (value: string) =>
    Array.from(value).filter((character) => !isControlCharacter(character)).join('');

const sanitizeContent = (value: string) =>
    Array.from(value)
        .filter((character) => {
            if (character === '\r' || character === '\n' || character === '\t') return true;
            return !isControlCharacter(character);
        })
        .join('');

const hasInvalidFilename = (value: string) =>
    value.includes('/') ||
    value.includes('\\') ||
    Array.from(value).some(isControlCharacter);

const boardTypes = ['정보', '질문'] as const;
type BoardType = (typeof boardTypes)[number];

const getSortedAttachments = (
    attachments: NonNullable<CommunityPostDetail['attachments']>,
) => attachments.slice().sort((a, b) => a.sortOrder - b.sortOrder);

const getSortedAttachmentKeys = (
    attachments: NonNullable<CommunityPostDetail['attachments']>,
) => getSortedAttachments(attachments).map((attachment) => attachment.fileKey);

const areAttachmentKeysEqual = (left: string[], right: string[]) =>
    left.length === right.length && left.every((key, index) => key === right[index]);

export const WritePage = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { postId } = useParams();
    const isEditMode = Boolean(postId);
    const { filterCategories, filterTags, mapTagNamesToIds, mapTagIdToName, mapTagIdsToNames } = useTagList();

    const [editPost, setEditPost] = useState<CommunityPostDetail | null>(null);
    const [hasEditLoadError, setHasEditLoadError] = useState(false);
    const didInitEditRef = useRef(false);
    // 수정 전 첨부파일 목록과 비교해서 변경 여부를 판단하기 위해 보관한다.
    const originalAttachmentKeysRef = useRef<string[]>([]);

    const navigationBoardType = (location.state as { boardType?: unknown } | null)?.boardType;
    // 탭에서 새 글을 작성할 때만 현재 게시판을 이어받고, 직접 진입이나 수정은 기존 흐름을 유지한다.
    const initialBoardType = isEditMode
        ? (editPost?.boardType as BoardType | undefined) ?? null
        : boardTypes.find((type) => type === navigationBoardType) ?? null;
    const initialTitle = editPost?.title ?? '';
    const initialContent = editPost?.content ?? '';

    // 페이지 공통 상태: 게시판/입력/모달/미리보기
    // 게시판 선택 모달 상태
    const [isBoardOpen, setIsBoardOpen] = useState(false);
    // 게시판 타입: 확정/임시 선택
    const [boardType, setBoardType] = useState<BoardType | null>(initialBoardType);
    const [draftBoardType, setDraftBoardType] = useState<BoardType | null>(initialBoardType);
    // 입력 폼 상태
    const [title, setTitle] = useState(initialTitle);
    const [content, setContent] = useState(initialContent);
    const [viewportHeight, setViewportHeight] = useState(window.innerHeight);
    const isKeyboardUp = window.innerHeight - viewportHeight > 100;
    // 완료 확인 모달 상태
    const [isConfirmOpen, setIsConfirmOpen] = useState(false);
    const isSubmittingRef = useRef(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    // 작성 취소 경고 팝업 상태
    const [isCancelWarningOpen, setIsCancelWarningOpen] = useState(false);
    const [errorPopUp, setErrorPopUp] = useState<{ title: string; content: string } | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const {
        errorPopup: communityErrorPopup,
        showCommunityError,
        closeCommunityError,
    } = useCommunityErrorPopup();
    type AttachmentItem = {
        id: string;
        file: File;
        previewUrl: string;
        kind: 'image' | 'pdf';
    };
    const [existingAttachments, setExistingAttachments] = useState(
        editPost?.attachments ?? []
    );
    const [newAttachments, setNewAttachments] = useState<AttachmentItem[]>([]);
    const recommendationUploadsRef = useRef(new Map<string, {
        ownerId: number;
        expiresAt: string;
        attachment: CommunityAttachment;
    }>());
    // 숨김 파일 input 제어
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const { prepareFile, revokeUrl } = useFileUpload({
        allowedTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    });
    const userId = useAuthStore((state) => state.user?.id);

    const [selectedTags, setSelectedTags] = useState<string[]>(
        editPost?.categories ?? [],
    );
    const [isFilterOpen, setIsFilterOpen] = useState(false);
    const hasTagSuggestionText = Boolean(title.trim() || content.trim());
    // 추천 API는 한 장만 받으므로 첨부 순서에서 분석 가능한 첫 이미지를 사용한다.
    const suggestionImage = newAttachments.find((item) =>
        item.kind === 'image' && item.file.size <= MAX_TAG_SUGGESTION_IMAGE_BYTES,
    );
    const hasTagSuggestionInput = hasTagSuggestionText || Boolean(suggestionImage);

    const requestTagSuggestions = async (signal: AbortSignal) => {
        if (!boardType) return [];

        const draft: CommunityTagSuggestionBody = {
            boardCode: boardType === '질문' ? 'QUESTION' : 'INFO',
            title: title.trim() ? title : '',
            content: content.trim() ? content : '',
        };
        const suggest = async () => {
            if (!suggestionImage) return getCommunityTagSuggestions(draft, signal);

            try {
                const ownerId = Number(userId);
                if (!Number.isInteger(ownerId) || ownerId < 1) throw new Error('로그인 정보가 없습니다.');
                const [uploadedImage] = await uploadAttachments([suggestionImage], ownerId, signal);
                return await getCommunityTagSuggestions({ ...draft, imageKey: uploadedImage.fileKey }, signal);
            } catch (error) {
                // 이미지 업로드나 OCR에 실패해도 제목·본문이 있으면 텍스트 추천을 이용할 수 있다.
                if (signal.aborted || !hasTagSuggestionText) throw error;
                return getCommunityTagSuggestions(draft, signal);
            }
        };
        const { data } = await suggest();

        // 게시할 때도 같은 태그 ID로 변환되는 항목만 기존 태그 선택 목록에 반영한다.
        return data.flatMap(({ id }) => {
            const name = mapTagIdToName(id);
            return name && mapTagNamesToIds([name])[0] === id ? [name] : [];
        });
    };

    const openBoardSelector = () => {
        setDraftBoardType(boardType);
        setIsBoardOpen(true);
    };

    const closeBoardSelector = (shouldApply: boolean) => {
        if (shouldApply && draftBoardType) {
            setBoardType(draftBoardType);
        }
        setIsBoardOpen(false);
    };

    const boardLabel = boardType ?? '게시판';
    const boardLabelColor = boardType
        ? 'var(--ColorMain, #00C56C)'
        : 'var(--ColorGray2, #A1A1A1)';
    const confirmTitle = isEditMode
        ? `${boardType ?? '게시글'}을 수정하시겠습니까?`
        : '게시글을 등록하시겠습니까?';
    const confirmContent = isEditMode
        ? '수정된 내용으로 저장됩니다.'
        : '입력한 내용으로 게시글이 등록됩니다.';
    const isSubmitEnabled =
        (!isEditMode || Boolean(editPost)) &&
        Boolean(boardType) &&
        title.trim().length > 0 &&
        content.trim().length > 0 &&
        title.length <= MAX_TITLE_LENGTH &&
        content.length <= MAX_CONTENT_LENGTH &&
        existingAttachments.length + newAttachments.length <= MAX_ATTACHMENTS;
    // 게시판은 탭에서 기본 선택될 수 있으므로, 사용자가 직접 작성·첨부한 값만 취소 경고 대상으로 본다.
    const hasDraftContent =
        title.trim().length > 0 ||
        content.trim().length > 0 ||
        existingAttachments.length > 0 ||
        newAttachments.length > 0 ||
        selectedTags.length > 0;

    // 제출 직전에는 입력 UI 제약과 별개로 공백-only, 중복 태그, 첨부 개수를 다시 검증한다.
    const validateForm = () => {
        const nextErrors: Record<string, string> = {};
        if (!title.trim()) nextErrors.title = '제목을 입력해 주세요.';
        if (title.length > MAX_TITLE_LENGTH) nextErrors.title = `제목은 ${MAX_TITLE_LENGTH}자 이하로 입력해 주세요.`;
        if (Array.from(title).some(isControlCharacter)) nextErrors.title = '제목에는 줄바꿈이나 제어문자를 사용할 수 없습니다.';
        if (!content.trim()) nextErrors.content = '본문을 입력해 주세요.';
        if (content.length > MAX_CONTENT_LENGTH) nextErrors.content = `본문은 ${MAX_CONTENT_LENGTH.toLocaleString()}자 이하로 입력해 주세요.`;
        // 목록에 태그 없는 새 글이 생기지 않도록 등록 시 최소 한 개를 요구한다.
        if (!isEditMode && selectedTags.length === 0) {
            nextErrors.tagIds = '태그를 최소 1개 이상 선택해 주세요.';
        } else if (selectedTags.length > 5 || new Set(selectedTags).size !== selectedTags.length) {
            nextErrors.tagIds = '태그는 중복 없이 최대 5개까지 선택할 수 있습니다.';
        }
        if (existingAttachments.length + newAttachments.length > MAX_ATTACHMENTS) {
            nextErrors.attachments = `첨부파일은 최대 ${MAX_ATTACHMENTS}개까지 등록할 수 있습니다.`;
        }
        setFieldErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    // 이미지 업로드 전 가로/세로 사이즈 측정
    const getImageSize = (file: File) =>
        new Promise<{ width: number; height: number }>((resolve) => {
            const url = URL.createObjectURL(file);
            const image = new Image();
            image.onload = () => {
                resolve({ width: image.width, height: image.height });
                URL.revokeObjectURL(url);
            };
            image.onerror = () => {
                resolve({ width: 0, height: 0 });
                URL.revokeObjectURL(url);
            };
            image.src = url;
        });

    // Presign 발급 → S3 PUT → 서버에 넘길 첨부 메타 생성
    const uploadAttachments = async (
        attachments: AttachmentItem[],
        ownerId: number,
        signal?: AbortSignal,
    ) => {
        if (attachments.length === 0) return [];

        const images = attachments.filter((item) => item.kind === 'image');
        const orderedAttachments =
            images.length > 0
                ? [images[0], ...attachments.filter((item) => item !== images[0])]
                : attachments;

        const uploadedById = new Map<string, CommunityAttachment>();
        const pendingAttachments = orderedAttachments.filter(({ id }) => {
            const cached = recommendationUploadsRef.current.get(id);
            // 게시 요청이 처리되는 동안에도 임시 티켓에 만료 여유가 있어야 한다.
            if (cached?.ownerId !== ownerId || !(Date.parse(cached.expiresAt) > Date.now() + 30_000)) {
                return true;
            }
            uploadedById.set(id, cached.attachment);
            return false;
        });
        if (pendingAttachments.length === 0) return [...uploadedById.values()];

        const presignItems = pendingAttachments.map((item) => ({
            contentType: item.file.type,
            size: item.file.size,
            originalFilename: item.file.name,
        }));

        let presignResponse;
        try {
            presignResponse = await postCommunityUploadPresign({
                params: { userId: ownerId },
                body: { items: presignItems },
                signal,
            });
        } catch (error) {
            const status = (error as AxiosError)?.response?.status;
            if (status === 429) {
                const limitError = new Error('UPLOAD_LIMIT_EXCEEDED');
                limitError.name = 'UploadLimitError';
                throw limitError;
            }
            throw error;
        }

        const presignedItems: CommunityUploadPresignItemResponse[] =
            presignResponse.data.items ?? [];
        if (presignedItems.length !== pendingAttachments.length) {
            throw new Error('Presign 응답 개수가 업로드 파일 수와 일치하지 않습니다.');
        }

        const sizes = await Promise.all(
            pendingAttachments.map(async (item) => {
                if (item.kind !== 'image') return { width: 0, height: 0 };
                return getImageSize(item.file);
            }),
        );

        if (
            pendingAttachments.some(
                (item, index) =>
                    item.kind === 'image' &&
                    (sizes[index].width < 1 || sizes[index].height < 1),
            )
        ) {
            throw new Error('이미지 크기 정보를 확인할 수 없습니다.');
        }

        await Promise.all(
            presignedItems.map((presigned, index) => {
                const attachment = pendingAttachments[index];
                const headers = {
                    'Content-Type': attachment.file.type,
                    ...(presigned.requiredHeaders ?? {}),
                };
                return fetch(presigned.uploadUrl, {
                    method: 'PUT',
                    headers,
                    body: attachment.file,
                    signal,
                }).then(
                    (response) => {
                        if (!response.ok) throw response;
                    },
                    (error: unknown) => {
                        // fetch는 응답 없는 연결 실패에 상태 코드를 제공하지 않는다.
                        if (error instanceof TypeError) {
                            throw new AxiosError('첨부파일 서버에 연결하지 못했습니다.', AxiosError.ERR_NETWORK);
                        }
                        throw error;
                    },
                );
            }),
        );

        // 이미지의 width/height는 서버 계약상 한 쪽만 보낼 수 없으므로 함께 추가하고,
        // PDF처럼 크기 정보가 없는 파일에는 두 필드를 모두 생략한다.
        signal?.throwIfAborted();
        presignedItems.forEach((item, index) => {
            const { id, file, kind } = pendingAttachments[index];
            const attachment = {
                fileKey: item.fileKey,
                fileSize: file.size,
                ...(kind === 'image' ? sizes[index] : {}),
            };
            uploadedById.set(id, attachment);
            // 추천에 사용한 키는 아직 게시에 사용할 수 있는 임시 첨부 키다.
            if (signal) recommendationUploadsRef.current.set(id, { ownerId, expiresAt: item.expiresAt, attachment });
        });
        return orderedAttachments.map(({ id }) => {
            const attachment = uploadedById.get(id);
            if (!attachment) throw new Error('업로드된 첨부파일을 찾을 수 없습니다.');
            return attachment;
        });
    };

    // 모바일 키보드 높이에 맞춰 하단 사진 영역 위치 업데이트
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;

        const updateHeight = () => {
            setViewportHeight(viewport.height);
        };

        updateHeight();
        viewport.addEventListener('resize', updateHeight);
        viewport.addEventListener('scroll', updateHeight);

        return () => {
            viewport.removeEventListener('resize', updateHeight);
            viewport.removeEventListener('scroll', updateHeight);
        };
    }, []);

    useEffect(() => {
        didInitEditRef.current = false;
        originalAttachmentKeysRef.current = [];
        setEditPost(null);
        setHasEditLoadError(false);
    }, [postId]);

    useEffect(() => {
        if (!isEditMode || !postId) return;
        const numericUserId = Number(userId);
        if (!Number.isInteger(numericUserId) || numericUserId < 1) return;
        const numericPostId = Number(postId);
        if (!Number.isInteger(numericPostId) || numericPostId < 1) return;
        let isActive = true;
        getCommunityPostDetail({ postId: numericPostId, params: { userId: numericUserId } })
            .then((response) => {
                if (!isActive) return;
                // 태그명은 아래 폼 초기화에서 변환하므로 태그 목록 갱신과 상세 조회를 분리한다.
                setEditPost(mapToCommunityPostDetail(response.data));
            })
            .catch((error) => {
                if (!isActive) return;
                // 수정 원본 조회 실패 시 mock/빈 값으로 PATCH가 진행되면 실제 게시글을 덮어쓸 수 있으므로
                // 원본은 null로 유지하고 오류 안내를 닫은 뒤 커뮤니티 목록으로 이동시킨다.
                setEditPost(null);
                setHasEditLoadError(true);
                showCommunityError(error, 'postEditLoad');
            });

        return () => {
            isActive = false;
        };
    }, [isEditMode, postId, userId, showCommunityError]);

    useEffect(() => {
        if (!isEditMode || !editPost || didInitEditRef.current) return;
        const mappedTags = editPost.tagIds
            ? mapTagIdsToNames(editPost.tagIds)
            : editPost.categories ?? [];
        const needsTags = Boolean(editPost.tagIds && editPost.tagIds.length > 0);
        if (needsTags && mappedTags.length === 0) return;
        const nextBoardType = editPost.boardType as BoardType;
        setBoardType(nextBoardType);
        setDraftBoardType(nextBoardType);
        setTitle(editPost.title);
        setContent(editPost.content);
        setSelectedTags(mappedTags);
        setExistingAttachments(editPost.attachments ?? []);
        setNewAttachments([]);
        originalAttachmentKeysRef.current = getSortedAttachmentKeys(editPost.attachments ?? []);
        didInitEditRef.current = true;
    }, [isEditMode, editPost, mapTagIdsToNames]);

    // 파일 선택 -> 서버 허용 MIME/크기/파일명 검증 -> object URL 미리보기 생성
    const handleAttachmentChange = (event: ChangeEvent<HTMLInputElement>) => {
        const files = event.target.files;
        if (!files || files.length === 0) return;

        const availableCount = MAX_ATTACHMENTS - existingAttachments.length - newAttachments.length;
        const attachmentErrors = new Set<string>();
        if (availableCount <= 0 || files.length > availableCount) {
            attachmentErrors.add(`첨부파일은 최대 ${MAX_ATTACHMENTS}개까지 등록할 수 있습니다.`);
        }

        const nextAttachments = Array.from(files)
            .slice(0, Math.max(0, availableCount))
            .map((file) => {
                let isInvalid = false;
                if (file.size > MAX_FILE_SIZE_BYTES) {
                    attachmentErrors.add(`파일 용량이 제한을 초과합니다. (파일당 최대 ${MAX_FILE_SIZE_MB}MB)`);
                    isInvalid = true;
                }
                if (!ALLOWED_MIME_TYPES.has(file.type)) {
                    attachmentErrors.add('PDF, JPEG, PNG, WEBP 파일만 등록할 수 있습니다.');
                    isInvalid = true;
                }
                if (file.size < 1) {
                    attachmentErrors.add('빈 파일은 등록할 수 없습니다.');
                    isInvalid = true;
                }
                if (file.name.length > MAX_FILENAME_LENGTH || hasInvalidFilename(file.name)) {
                    attachmentErrors.add(`파일명은 ${MAX_FILENAME_LENGTH}자 이하이며 경로 구분자나 제어문자를 포함할 수 없습니다.`);
                    isInvalid = true;
                }
                if (isInvalid) return null;
                const isDuplicate = newAttachments.some(
                    (attachment) =>
                        attachment.file.name === file.name &&
                        attachment.file.size === file.size &&
                        attachment.file.lastModified === file.lastModified,
                );
                if (isDuplicate) return null;
                const prepared = prepareFile(file);
                if (!prepared) return null;
                const kind: AttachmentItem['kind'] =
                    file.type === 'application/pdf' ? 'pdf' : 'image';
                return { id: prepared.id, file, previewUrl: prepared.previewUrl, kind };
            })
            .filter(
                (attachment): attachment is AttachmentItem => attachment !== null,
            );

        // 이번 선택의 오류를 모아 표시하므로 정상·오류 파일을 함께 선택해도 오류가 지워지지 않는다.
        // 정상 파일만 추가했다면 이전 선택에서 발생한 첨부 오류만 해제한다.
        if (attachmentErrors.size > 0 || nextAttachments.length > 0) {
            setFieldErrors((previous) => ({
                ...previous,
                attachments: attachmentErrors.size > 0
                    ? Array.from(attachmentErrors).join(' ')
                    : '',
            }));
        }
        setNewAttachments((prev) => [...nextAttachments, ...prev]);
        event.target.value = '';
    };

    // 개별 미리보기 삭제 + object URL 해제
    const handleRemoveAttachment = (id: string) => {
        recommendationUploadsRef.current.delete(id);
        setNewAttachments((prev) => {
            const target = prev.find((attachment) => attachment.id === id);
            if (target) {
                if (target.previewUrl) {
                    revokeUrl(target.previewUrl);
                }
            }
            return prev.filter((attachment) => attachment.id !== id);
        });
    };

    // 완료 버튼 -> 확인 모달 오픈
    const handleSubmit = () => {
        if (isEditMode && !editPost) return;
        if (!validateForm()) return;
        setIsConfirmOpen(true);
    };

    // 확인 모달에서 "네" 클릭 시 메인으로 이동
    // 작성/수정 확정 처리
    const handleConfirm = async () => {
        if (isEditMode && !editPost) return;
        if (!userId) {
            console.warn('로그인 정보가 없습니다. 다시 로그인해 주세요.');
            return;
        }
        if (isSubmittingRef.current) return;
        if (!validateForm()) {
            setIsConfirmOpen(false);
            return;
        }
        const numericUserId = Number(userId);
        if (!Number.isInteger(numericUserId) || numericUserId < 1) {
            console.warn('로그인 정보가 올바르지 않습니다. 다시 로그인해 주세요.');
            return;
        }

        const isQuestionBoard = boardType === '질문';
        const boardCode = isQuestionBoard ? 'QUESTION' : 'INFO';
        const tagIds = mapTagNamesToIds(selectedTags);
        if (new Set(tagIds).size !== tagIds.length || tagIds.length !== selectedTags.length) {
            setFieldErrors((previous) => ({
                ...previous,
                tagIds: '유효하지 않거나 중복된 태그가 포함되어 있습니다.',
            }));
            return;
        }

        isSubmittingRef.current = true;
        setIsSubmitting(true);
        try {
            const uploadedAttachments = await uploadAttachments(
                newAttachments,
                numericUserId,
            );
            if (isEditMode && postId) {
                const currentExistingAttachments = getSortedAttachments(existingAttachments);
                const currentExistingAttachmentKeys = currentExistingAttachments.map(
                    (attachment) => attachment.fileKey,
                );
                // 변경 없음은 null, 전체 삭제는 빈 배열, 유지/추가는 모두 fileKey로 전달한다.
                const hasAttachmentChanges =
                    newAttachments.length > 0 ||
                    !areAttachmentKeysEqual(
                        originalAttachmentKeysRef.current,
                        currentExistingAttachmentKeys,
                    );
                const attachments = hasAttachmentChanges
                    ? [
                        ...currentExistingAttachments.map((attachment) => ({
                            fileKey: attachment.fileKey,
                            fileSize: attachment.fileSize,
                            ...(!attachment.fileKey.toLowerCase().endsWith('.pdf')
                                ? { width: attachment.width, height: attachment.height }
                                : {}),
                        })),
                        ...uploadedAttachments,
                    ]
                    : null;

                if (
                    attachments &&
                    new Set(attachments.map((attachment) => attachment.fileKey)).size !==
                        attachments.length
                ) {
                    setFieldErrors((previous) => ({
                        ...previous,
                        attachments: '동일한 첨부파일 키를 중복해서 사용할 수 없습니다.',
                    }));
                    return;
                }

                // PATCH에는 실제로 바뀐 필드만 넣는다. 빈 배열은 전체 제거를 의미한다.
                const body: UpdateCommunityPostBody = {};
                const nextTitle = title;
                const nextContent = content;
                if (nextTitle !== editPost?.title) body.title = nextTitle;
                if (nextContent !== editPost?.content) body.content = nextContent;
                const originalTagIds = editPost?.tagIds ?? [];
                if (
                    originalTagIds.length !== tagIds.length ||
                    originalTagIds.some((tagId, index) => tagId !== tagIds[index])
                ) {
                    body.tagIds = tagIds;
                }
                if (attachments !== null) body.attachments = attachments;

                if (Object.keys(body).length === 0) {
                    setErrorPopUp({
                        title: '수정할 내용이 없습니다',
                        content: '변경한 내용을 확인해 주세요.',
                    });
                    return;
                }

                await updateCommunityPost({
                    postId,
                    params: { userId: numericUserId },
                    body,
                });
                // 저장 후 뒤로가기로 수정 페이지에 다시 돌아오지 않도록 히스토리를 교체한다.
                navigate(`/community/post/${postId}`, { replace: true });
                return;
            }

            if (
                new Set(uploadedAttachments.map((attachment) => attachment.fileKey)).size !==
                uploadedAttachments.length
            ) {
                setFieldErrors({ attachments: '동일한 첨부파일 키를 중복해서 사용할 수 없습니다.' });
                return;
            }

            // 게시 요청에서 티켓이 사용됐을 수 있으므로 재시도에는 새 티켓을 받는다.
            recommendationUploadsRef.current.clear();
            const response = await createCommunityPost({
                params: { userId: numericUserId },
                body: {
                    boardCode,
                    title,
                    content,
                    tagIds,
                    attachments: uploadedAttachments,
                },
            });
            const nextPostId = response.data.postId;
            // 작성 후 뒤로가기로 글쓰기 페이지에 다시 돌아오지 않도록 히스토리를 교체한다.
            navigate(`/community/post/${nextPostId}`, { replace: true });
        } catch (error) {
            const action = isEditMode ? 'postUpdate' : 'postCreate';
            if (getRequestErrorKind(error)) {
                showCommunityError(error, action);
                return;
            }
            if (error instanceof Error && error.name === 'UploadLimitError') {
                setErrorPopUp({
                    title: '작성 오류',
                    content: '업로드 가능한 파일 개수 제한을 초과했습니다.',
                });
                return;
            }
            const axiosError = error as AxiosError<CommunityErrorResponse>;
            const validationErrors = axiosError.response?.data?.errors ?? [];
            if (validationErrors.length > 0) {
                // items[0].originalFilename 같은 서버 필드 경로를 화면의 첨부 오류로 묶어 표시한다.
                const nextErrors: Record<string, string> = {};
                validationErrors.forEach(({ field, message }) => {
                    const normalizedField = field.startsWith('items[')
                        ? 'attachments'
                        : field === '$request'
                            ? '$request'
                            : field.split(/[.[]/, 1)[0];
                    nextErrors[normalizedField] = message;
                });
                setFieldErrors(nextErrors);
                if (nextErrors.$request) {
                    setErrorPopUp({ title: '요청 오류', content: nextErrors.$request });
                }
                return;
            }
            const errorCode = getServerErrorCode(axiosError);
            if (errorCode === COMMUNITY_ERROR_CODES.invalidTag) {
                setFieldErrors({ tagIds: '유효하지 않은 태그가 포함되어 있습니다.' });
                return;
            }
            if (
                errorCode === COMMUNITY_ERROR_CODES.invalidAttachmentMetadata ||
                errorCode === COMMUNITY_ERROR_CODES.duplicateAttachmentKey
            ) {
                setFieldErrors({ attachments: '첨부파일 정보를 다시 확인해 주세요.' });
                return;
            }
            showCommunityError(error, action);
        } finally {
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            setIsConfirmOpen(false);
        }
    };

    const handleCancelClick = () => {
        if (hasDraftContent) {
            setIsCancelWarningOpen(true);
            return;
        }
        navigate(-1);
    };

    const handleCancelConfirm = () => {
        setIsCancelWarningOpen(false);
        navigate(-1);
    };

    const handleCancelDismiss = () => {
        setIsCancelWarningOpen(false);
    };

    return (
        <EmptyLayout>
            <div className='flex w-full flex-col bg-white overflow-hidden' style={{ height: `${viewportHeight}px` }}>
                {/* 상단 헤더: 뒤로가기, 게시판 선택, 완료 버튼 */}
                <header
                    className='flex w-full shrink-0 items-center justify-between bg-white'
                    style={{
                        padding: '10px 25px',
                        paddingTop: 'calc(10px + env(safe-area-inset-top, 0px))',
                    }}
                >
                    <button
                        type='button'
                        aria-label='작성 취소'
                        onClick={handleCancelClick}
                        className='flex items-center'
                    >
                        <Icon name='x' />
                    </button>

                    <div className='flex items-center' style={{ gap: '13px' }}>
                        {!isEditMode ? (
                            <button
                                type='button'
                                onClick={openBoardSelector}
                                className='flex text-r-16'
                                style={{ color: boardLabelColor }}
                            >
                                {boardLabel}
                                <svg
                                    xmlns='http://www.w3.org/2000/svg'
                                    width='22'
                                    height='22'
                                    viewBox='0 0 22 22'
                                    fill='none'
                                >
                                    <path
                                        d='M17.875 7.5625L11 14.4375L4.125 7.5625'
                                        stroke='#A1A1A1'
                                        strokeWidth='1.5'
                                        strokeLinecap='round'
                                        strokeLinejoin='round'
                                    />
                                </svg>
                            </button>
                        ) : (
                            <span className='text-r-16' style={{ color: boardLabelColor }}>
                                {boardLabel}
                            </span>
                        )}
                        <button
                            type='button'
                            className='text-b-16-hn'
                            style={{
                                color: isSubmitEnabled
                                    ? 'var(--ColorMain, #00C56C)'
                                    : 'var(--ColorGray2, #A1A1A1)',
                            }}
                            onClick={handleSubmit}
                            disabled={!isSubmitEnabled}
                        >
                            완료
                        </button>
                    </div>
                </header>

                {/* 글쓰기 본문 영역 */}
                <section className='flex min-h-0 w-full flex-1 flex-col px-[25px] overflow-y-auto'>
                    {/* 제목 입력 */}
                    <div
                        className='flex w-full flex-col'
                        style={{
                            padding: '10px 10px',
                            borderBottom: '1px solid var(--ColorGray2, #A1A1A1)',
                        }}
                    >
                        <input
                            id='community-title'
                            name='title'
                            type='text'
                            value={title}
                            maxLength={MAX_TITLE_LENGTH}
                            onChange={(event) => {
                                const value = sanitizeTitle(event.target.value);
                                setTitle(value);
                                setFieldErrors((previous) => ({ ...previous, title: '' }));
                            }}
                            placeholder='제목'
                            className='w-full border-none bg-transparent p-0 text-b-18 outline-none placeholder:text-gray-650'
                            style={{
                                color: title ? 'var(--ColorBlack, #202023)' : 'var(--ColorGray2, #A1A1A1)',
                            }}
                        />
                        {fieldErrors.title ? (
                            <span className='mt-[6px] text-r-12 text-[var(--Color_Red,#FF3838)]'>
                                {fieldErrors.title}
                            </span>
                        ) : null}
                    </div>

                    {/* 필터 선택 */}
                    <div
                        className='flex w-full flex-col'
                        style={{
                            padding: '6px 10px',
                            borderBottom: '1px solid var(--ColorGray2, #A1A1A1)',
                        }}
                    >
                        <FilterHeader
                            activeFilters={selectedTags}
                            onOpenFilter={() => setIsFilterOpen(true)}
                            onRemoveFilter={(tag) =>
                                setSelectedTags((prev) => prev.filter((item) => item !== tag))
                            }
                        />
                        {fieldErrors.tagIds ? (
                            <span role='alert' className='mt-[6px] text-r-12 text-[var(--Color_Red,#FF3838)]'>
                                {fieldErrors.tagIds}
                            </span>
                        ) : null}
                    </div>

                    {/* 내용 입력 */}
                    <div className='flex w-full flex-1 flex-col' style={{ padding: isKeyboardUp ? '10px 10px 20px' : '15px 10px 40px' }}>
                        <textarea
                            id='community-content'
                            name='content'
                            value={content}
                            maxLength={MAX_CONTENT_LENGTH}
                            onChange={(event) => {
                                setContent(sanitizeContent(event.target.value));
                                setFieldErrors((previous) => ({ ...previous, content: '' }));
                            }}
                            placeholder='내용을 적어주세요'
                            className='min-h-[160px] w-full flex-1 border-none bg-transparent p-0 text-[16px] font-normal leading-[140%] tracking-[-0.64px] outline-none placeholder:text-gray-650'
                            style={{
                                fontWeight: 400,
                                color: content
                                    ? 'var(--ColorGray3, #646464)'
                                    : 'var(--ColorGray2, #A1A1A1)',
                            }}
                        />
                        {fieldErrors.content ? (
                            <span className='mt-[6px] text-r-12 text-[var(--Color_Red,#FF3838)]'>
                                {fieldErrors.content}
                            </span>
                        ) : null}
                    </div>
                </section>

                {/* 하단 사진 추가/미리보기 영역 */}
                <div className='w-full shrink-0 bg-white'>
                    {/* 오류 안내도 하단 영역의 높이에 포함해 본문과 첨부 미리보기를 가리지 않는다.
                        여러 오류가 함께 발생해도 한 줄을 유지하며 가로 스크롤로 전체 내용을 확인한다. */}
                    {fieldErrors.attachments ? (
                        <div className='px-[25px] pb-[8px]'>
                            <div
                                role='alert'
                                tabIndex={0}
                                className='overflow-x-auto whitespace-nowrap text-r-12 text-[var(--Color_Red,#FF3838)]'
                            >
                                {fieldErrors.attachments}
                            </div>
                        </div>
                    ) : null}
                    <div className='flex w-full px-[25px]' style={{ paddingBottom: isKeyboardUp ? '10px' : '25px' }}>
                        <div className='flex w-full items-center overflow-x-auto' style={{ gap: '12px' }}>
                            {/* 사진 추가 버튼 */}
                            <button
                                type='button'
                                className='flex flex-col items-center justify-center rounded-[12px] flex-shrink-0'
                                style={{ 
                                    background: 'var(--ColorGray1, #ECECEC)', 
                                    gap: isKeyboardUp ? '4px' : '10px',
                                    width: isKeyboardUp ? '100px' : '128px',
                                    height: isKeyboardUp ? '80px' : '128px'
                                }}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <svg
                                    xmlns='http://www.w3.org/2000/svg'
                                    width={isKeyboardUp ? '24' : '30'}
                                    height={isKeyboardUp ? '24' : '30'}
                                    viewBox='0 0 30 30'
                                    fill='none'
                                >
                                <path
                                    d='M8.53375 7.71852C8.30874 8.07466 8.00852 8.37725 7.65417 8.60506C7.29982 8.83287 6.89991 8.98039 6.4825 9.03727C6.0075 9.10477 5.53625 9.17727 5.065 9.25602C3.74875 9.47477 2.8125 10.6335 2.8125 11.9673V22.4998C2.8125 23.2457 3.10882 23.9611 3.63626 24.4885C4.16371 25.016 4.87908 25.3123 5.625 25.3123H24.375C25.1209 25.3123 25.8363 25.016 26.3637 24.4885C26.8912 23.9611 27.1875 23.2457 27.1875 22.4998V11.9673C27.1875 10.6335 26.25 9.47477 24.935 9.25602C24.4634 9.17744 23.9909 9.10452 23.5175 9.03727C23.1003 8.98022 22.7006 8.83262 22.3465 8.60481C21.9924 8.37701 21.6924 8.07451 21.4675 7.71852L20.44 6.07352C20.2092 5.69864 19.8915 5.38489 19.5138 5.15881C19.1361 4.93274 18.7094 4.80101 18.27 4.77477C16.0916 4.65776 13.9084 4.65776 11.73 4.77477C11.2906 4.80101 10.8639 4.93274 10.4862 5.15881C10.1085 5.38489 9.79077 5.69864 9.56 6.07352L8.53375 7.71852Z'
                                    stroke='#A1A1A1'
                                    strokeWidth='1.5'
                                    strokeLinecap='round'
                                    strokeLinejoin='round'
                                />
                                <path
                                    d='M20.625 15.9375C20.625 17.4293 20.0324 18.8601 18.9775 19.915C17.9226 20.9699 16.4918 21.5625 15 21.5625C13.5082 21.5625 12.0774 20.9699 11.0225 19.915C9.96763 18.8601 9.375 17.4293 9.375 15.9375C9.375 14.4457 9.96763 13.0149 11.0225 11.96C12.0774 10.9051 13.5082 10.3125 15 10.3125C16.4918 10.3125 17.9226 10.9051 18.9775 11.96C20.0324 13.0149 20.625 14.4457 20.625 15.9375ZM23.4375 13.125H23.4475V13.135H23.4375V13.125Z'
                                    stroke='#A1A1A1'
                                    strokeWidth='1.5'
                                    strokeLinecap='round'
                                    strokeLinejoin='round'
                                />
                            </svg>
                                <span
                                    className='font-normal leading-[140%] tracking-[-0.64px]'
                                    style={{ 
                                        color: 'var(--ColorGray2, #A1A1A1)',
                                        fontSize: isKeyboardUp ? '13px' : '16px'
                                    }}
                                >
                                    파일추가
                                </span>
                        </button>
                        {/* 기존 이미지 미리보기 */}
                        {existingAttachments.map((attachment, index) => (
                            <div
                                key={`existing-${index}`}
                                className='relative flex-shrink-0'
                                style={{ 
                                    width: isKeyboardUp ? '130px' : '170px', 
                                    height: isKeyboardUp ? '80px' : '128px' 
                                }}
                            >
                                {attachment.fileKey.endsWith('.pdf') ? (
                                    <div className='flex h-full w-full flex-col items-center justify-center rounded-[12px] border border-[#ECECEC] bg-white text-center'
                                        style={{ gap: '6px', padding: '10px' }}
                                    >
                                        <span className='text-b-14-hn text-gray-900'>PDF</span>
                                        <span className='text-r-12 text-gray-650 line-clamp-2'>
                                            {getFileName(attachment.downloadUrl)}
                                        </span>
                                    </div>
                                ) : (
                                    <img
                                        src={attachment.downloadUrl}
                                        alt='existing'
                                        style={{ width: '100%', height: '100%', borderRadius: '12px', objectFit: 'cover' }}
                                    />
                                )}
                                <button
                                    type='button'
                                    aria-label='파일 삭제'
                                    className='absolute'
                                    style={{ top: '10px', right: '10px' }}
                                    onClick={() => setExistingAttachments((prev) => prev.filter((_, i) => i !== index))}
                                >
                                    <svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none'>
                                        <path d='M6 18L18 6M6 6L18 18' stroke='#646464' strokeWidth='1.5' strokeLinecap='round' strokeLinejoin='round' />
                                    </svg>
                                </button>
                            </div>
                        ))}
                        {/* 새 파일 미리보기 */}
                        {newAttachments.map((attachment) => (
                            <div
                                key={attachment.id}
                                className='relative flex-shrink-0'
                                style={{ 
                                    width: isKeyboardUp ? '130px' : '170px', 
                                    height: isKeyboardUp ? '80px' : '128px' 
                                }}
                            >
                                {attachment.kind === 'image' ? (
                                    <img
                                        src={attachment.previewUrl}
                                        alt='preview'
                                        style={{
                                            width: '100%',
                                            height: '100%',
                                            borderRadius: '12px',
                                            objectFit: 'cover',
                                        }}
                                    />
                                ) : (
                                    <div
                                        className='flex h-full w-full flex-col items-center justify-center rounded-[12px] border border-[#ECECEC] bg-white text-center'
                                        style={{ gap: '6px', padding: '10px' }}
                                    >
                                        <span className='text-b-14-hn text-gray-900'>PDF</span>
                                        <span className='text-r-12 text-gray-650 line-clamp-2'>
                                            {attachment.file.name}
                                        </span>
                                    </div>
                                )}
                                <button
                                    type='button'
                                    aria-label='파일 삭제'
                                    className='absolute'
                                    style={{ top: '10px', right: '10px' }}
                                    onClick={() => handleRemoveAttachment(attachment.id)}
                                >
                                    <svg
                                        xmlns='http://www.w3.org/2000/svg'
                                        width='24'
                                        height='24'
                                        viewBox='0 0 24 24'
                                        fill='none'
                                    >
                                        <path
                                            d='M6 18L18 6M6 6L18 18'
                                            stroke='#646464'
                                            strokeWidth='1.5'
                                            strokeLinecap='round'
                                            strokeLinejoin='round'
                                        />
                                    </svg>
                                </button>
                            </div>
                        ))}
                        {/* 숨김 파일 input */}
                        <input
                            ref={fileInputRef}
                            id='community-photos'
                            name='photos'
                            type='file'
                            accept='image/jpeg,image/png,image/webp,application/pdf'
                            multiple
                            className='hidden'
                            onChange={handleAttachmentChange}
                        />
                    </div>
                </div>
            </div>
            </div>

            {/* 게시판 선택 모달 */}
            {!isEditMode && (
                <BottomSheetModal isOpen={isBoardOpen} onClose={() => closeBoardSelector(true)}>
                    <div
                        className='flex w-full flex-col'
                        style={{
                            // 화면 하단을 덮는 모달이라 내비게이션 높이는 더하지 않는다. 여백 50px이 홈 인디케이터보다 크므로 max로 겹쳐 쓴다.
                            padding: '10px 24px max(50px, env(safe-area-inset-bottom, 0px))',
                            background: 'var(--Color_Gray_B, #FCFCFC)',
                            gap: '20px',
                        }}
                    >
                        <div className='flex flex-col' style={{ gap: '20px' }}>
                            <span className='text-b-18' style={{ color: 'var(--ColorBlack, #202023)' }}>
                                게시판 선택
                            </span>

                            <div className='flex flex-col' style={{ gap: '20px' }}>
                                {boardTypes.map((type) => (
                                    <div
                                        key={type}
                                        className='flex items-center justify-between'
                                        style={{ padding: '0 12px' }}
                                    >
                                        <span className='text-m-16' style={{ color: 'var(--ColorGray3, #646464)' }}>
                                            {type}
                                        </span>
                                        <BoardTypeToggle
                                            label={type}
                                            selected={draftBoardType === type}
                                            onClick={() => setDraftBoardType(type)}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </BottomSheetModal>
            )}

            {/* 완료 확인 모달 */}
            <PopUp
                isOpen={isConfirmOpen}
                type='info'
                title={confirmTitle}
                content={confirmContent}
                isActionPending={isSubmitting}
                onLeftClick={() => setIsConfirmOpen(false)}
                onRightClick={handleConfirm}
            />

            <PopUp
                isOpen={isCancelWarningOpen}
                type='warning'
                title={'작성된 내용이 있습니다.\n삭제하시겠습니까?'}
                content='삭제된 내용은 복구 불가능 합니다.'
                onLeftClick={handleCancelConfirm}
                onRightClick={handleCancelDismiss}
            />
            {(communityErrorPopup ?? errorPopUp) && (
                <PopUp
                    isOpen={true}
                    type='error'
                    requestError={communityErrorPopup?.requestError}
                    title={(communityErrorPopup ?? errorPopUp)?.title}
                    content={(communityErrorPopup ?? errorPopUp)?.content}
                    onClick={() => {
                        closeCommunityError();
                        setErrorPopUp(null);
                        if (hasEditLoadError) {
                            navigate('/community', { replace: true });
                        }
                    }}
                />
            )}

            <TagsFilterModal
                isOpen={isFilterOpen}
                tags={selectedTags}
                onClose={() => setIsFilterOpen(false)}
                onSave={(next) => {
                    setSelectedTags(next);
                    setFieldErrors((previous) => ({ ...previous, tagIds: '' }));
                    setIsFilterOpen(false);
                }}
                categories={filterCategories}
                allTags={filterTags}
                recommendation={isEditMode ? undefined : {
                    enabled: Boolean(boardType) && hasTagSuggestionInput,
                    disabledMessage: !boardType && hasTagSuggestionInput
                        ? '추천 태그를 받으려면 게시판을 먼저 선택해 주세요.'
                        : undefined,
                    timeoutMs: suggestionImage ? IMAGE_TAG_SUGGESTION_TIMEOUT_MS : undefined,
                    request: requestTagSuggestions,
                }}
            />
        </EmptyLayout>
    );
};
