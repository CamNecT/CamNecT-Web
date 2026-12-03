import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { AlumniProfileTag } from '../../../api-types/alumniApiTypes';
import BottomSheetModal from '../../../components/BottomSheetModal/BottomSheetModal';
import Button from '../../../components/Button';
import Card from '../../../components/Card';
import Category from '../../../components/Category';
import type { CoffeeChatSubmitPayload } from '../../../types/alumni/alumniTypes';

type CoffeeChatModalProps = {
  isOpen: boolean;
  onClose: () => void;
  interestTags: AlumniProfileTag[];
  onSubmit: (payload: CoffeeChatSubmitPayload) => Promise<boolean>;
  isSubmitting?: boolean;
};

const tagCategoryLabels: Record<string, string> = {
  field_major: '전공',
  job_skill: '직무·스킬',
  activity_spec: '대외활동·스펙',
  certificate_interest: '자격증·관심사',
  community: '커뮤니티',
};

// 커피챗 요청을 작성하는 바텀시트 모달.
const CoffeeChatModal = ({
  isOpen,
  onClose,
  interestTags,
  onSubmit,
  isSubmitting = false,
}: CoffeeChatModalProps) => {
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>([]);
  const [message, setMessage] = useState('');
  // 모바일 키보드가 열릴 때 바텀 인셋을 보정합니다.
  const [keyboardInset, setKeyboardInset] = useState(0);
  const maxLength = 100;

  // visualViewport 변화를 구독해 키보드 인셋을 계산합니다.
  useEffect(() => {
    if (!isOpen) return;
    const viewport = window.visualViewport;
    if (!viewport) return;

    const updateInset = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      setKeyboardInset(inset);
    };

    updateInset();
    viewport.addEventListener('resize', updateInset);
    viewport.addEventListener('scroll', updateInset);

    return () => {
      viewport.removeEventListener('resize', updateInset);
      viewport.removeEventListener('scroll', updateInset);
    };
  }, [isOpen]);

  const availableTagIds = new Set(interestTags.map((tag) => tag.id));
  const hasUnavailableSelection = selectedTagIds.some((id) => !availableTagIds.has(id));
  const isSubmitEnabled = message.trim().length > 0 && !hasUnavailableSelection;
  const countText = useMemo(() => `${message.length}/${maxLength}`, [message.length]);

  const toggleTag = (id: number) => {
    setSelectedTagIds((previous) =>
      previous.includes(id) ? previous.filter((selectedId) => selectedId !== id) : [...previous, id],
    );
  };

  const getTagLabel = ({ id, name, categoryCode }: AlumniProfileTag) => {
    const otherTagsWithSameName = interestTags.filter((tag) => tag.id !== id && tag.name === name);
    if (otherTagsWithSameName.length === 0) return name;

    const category = tagCategoryLabels[categoryCode] ?? categoryCode;
    const sameCategory = otherTagsWithSameName.some((tag) => tag.categoryCode === categoryCode);
    return sameCategory ? `${name} (${category} #${id})` : `${name} (${category})`;
  };

  // 입력 길이 제한 적용.
  const handleMessageChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value.slice(0, maxLength);
    setMessage(value);
  };

  // 제출 시 부모로 선택 정보 전달.
  const handleSubmit = async () => {
    // 요청 처리 중 커피챗 재요청 방지로직
    if (!isSubmitEnabled || isSubmitting) return;
    try {
      if (await onSubmit({ tagIds: selectedTagIds, message })) onClose();
    } catch {
      // keep modal open on error
    }
  };

  return (
    <BottomSheetModal isOpen={isOpen} onClose={onClose} closeDisabled={isSubmitting}>
      <div
        className='flex flex-col [gap:clamp(24px,8cqw,36px)] overflow-y-auto h-full'
        style={{
          paddingTop: 'clamp(36px,11cqw,45px)',
          paddingLeft: 'clamp(18px,7cqw,25px)',
          paddingRight: 'clamp(18px,7cqw,25px)',
          paddingBottom: `calc(50px + ${keyboardInset}px)`,
        }}
      >
        {/* 요청 분야 + 요청 내용 영역 */}
        <div className='flex flex-col gap-[20px]'>
          <div className='flex flex-col gap-[15px]'>
            <span className='text-sb-18 text-[color:var(--ColorBlack,#202023)]'>요청 분야</span>
            <div className='flex flex-wrap gap-[10px]'>
              {interestTags.map((tag) => {
                const isActive = selectedTagIds.includes(tag.id);
                const label = getTagLabel(tag);
                return (
                  <button
                    key={tag.id}
                    type='button'
                    aria-pressed={isActive}
                    onClick={() => toggleTag(tag.id)}
                    className={isActive
                      ? 'inline-flex h-[24px] items-center justify-center align-middle p-0'
                      : 'inline-flex h-[24px] items-center justify-center rounded-[5px] border border-[var(--ColorGray2,#A1A1A1)] bg-[var(--ColorGray1,#ECECEC)] px-[10px] text-r-12 font-normal leading-[24px] opacity-100 text-[color:var(--ColorGray2,#A1A1A1)] box-border'}
                  >
                    {isActive ? <Category label={label} /> : label}
                  </button>
                );
              })}
            </div>
            {hasUnavailableSelection && (
              <div className='flex flex-col items-start gap-2 text-r-14 text-gray-750'>
                <p role='alert'>선택한 요청 분야 중 더 이상 사용할 수 없는 항목이 있어요.</p>
                <button
                  type='button'
                  className='text-primary underline'
                  onClick={() => setSelectedTagIds((previous) => previous.filter((id) => availableTagIds.has(id)))}
                >
                  사용할 수 없는 분야 선택 해제
                </button>
              </div>
            )}
          </div>

          <div className='flex flex-col gap-[15px]'>
            <span className='text-sb-18 text-[color:var(--ColorBlack,#202023)]'>요청 내용 (필수)</span>
            <div className='flex flex-col gap-[8px]'>
              <Card width='100%' height={130} className='px-[15px] py-[15px]'>
                <textarea
                  value={message}
                  onChange={handleMessageChange}
                  placeholder={`커피챗을 요청하는 이유와 궁금한 점을 간결하게 작성해주세요.\n(예: 백엔드 개발에 대한 멘토링을 부탁드립니다.)`}
                  className='h-full w-full resize-none bg-transparent outline-none text-r-16 text-[color:var(--ColorGray3,#646464)] placeholder:text-[color:var(--ColorGray2,#A1A1A1)]'
                />
              </Card>
              <div className='text-right text-r-12 text-[color:var(--ColorGray2,#A1A1A1)]'>
                {countText}
              </div>
            </div>
          </div>
        </div>

        {/* 커피챗 요청 버튼 */}
        {/* 부모 mutation의 pending 상태를 버튼 loading/disabled로 연결합니다. */}
        <Button
          type='button'
          label='커피챗 요청하기'
          font='sb-18-flat'
          onClick={handleSubmit}
          disabled={!isSubmitEnabled}
          loading={isSubmitting}
          className={`max-w-none rounded-[27px] transition-none cursor-default ${
            isSubmitEnabled && !isSubmitting
              ? 'bg-[var(--ColorMain,#00C56C)] text-[color:var(--ColorWhite,#FFF)]'
              : 'bg-[var(--ColorGray1,#ECECEC)] text-[color:var(--ColorGray2,#A1A1A1)]'
          }`}
        />
      </div>
    </BottomSheetModal>
  );
};

export default CoffeeChatModal;
