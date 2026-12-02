import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import Icon from '../../components/Icon';
import PressableMotion from '../../components/PressableMotion';
import SaveToggle from './components/SaveToggle';
import LikeToggle from './components/LikeToggle';

type BottomChatProps = {
  isLiked?: boolean;
  onLikeChange?: (next: boolean) => void;
  isSaved?: boolean;
  onSaveChange?: (next: boolean) => void;
  placeholder?: string;
  content: string;
  onChange: (value: string) => void;
  onSubmit: (event?: SyntheticEvent) => void;
  disabled?: boolean;
  replyTargetName?: string;
  focusToken?: number;
  // 댓글 API 제한을 입력 단계에서도 동일하게 적용하기 위한 최대 길이이다.
  maxLength?: number;
  showLike?: boolean;
  showSave?: boolean;
};

export const BottomChat = ({
  isLiked,
  onLikeChange,
  isSaved,
  onSaveChange,
  placeholder = '댓글을 입력해 주세요',
  content,
  onChange,
  onSubmit,
  disabled = false,
  replyTargetName,
  focusToken,
  maxLength,
  showLike = true,
  showSave = true,
}: BottomChatProps) => {
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const hasContent = !disabled && content.trim().length > 0;

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;

    const updateOffset = () => {
      const offset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      );
      setKeyboardOffset(offset);
    };

    updateOffset();
    viewport.addEventListener('resize', updateOffset);
    viewport.addEventListener('scroll', updateOffset);
    window.addEventListener('resize', updateOffset);

    return () => {
      viewport.removeEventListener('resize', updateOffset);
      viewport.removeEventListener('scroll', updateOffset);
      window.removeEventListener('resize', updateOffset);
    };
  }, []);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [content]);

  useEffect(() => {
    if (!focusToken || disabled) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
  }, [focusToken, disabled]);

  const bottomOffset = isFocused ? keyboardOffset : 0;

  // 하단 안전 영역은 내부 입력 행에서 확보하므로 외곽에 고정 여백을 중복하지 않는다.
  // 본문과의 구분은 테두리 대신 위쪽 그림자(bottom_bar 효과)로 표현한다.
  return (
    <div
      className='fixed left-1/2 z-50 w-full max-w-[var(--app-mobile-max-width)] -translate-x-1/2 bg-white shadow-[0_-4px_10px_rgba(0,0,0,0.05)]'
      style={{ bottom: bottomOffset }}
    >
      <div
        className='flex w-full items-center gap-[clamp(8px,2.2vw,10px)] px-[clamp(16px,6vw,25px)] py-[6px] box-border'
        style={{ paddingBottom: 'calc(15px + env(safe-area-inset-bottom))' }}
      >
        <div className='flex min-w-0 flex-1 flex-col gap-[6px]'>
          {replyTargetName ? (
            <div className='flex items-center gap-[3px]'>
              <Icon name='reply' className='h-5 w-5' />
              <span className='text-m-12 text-[var(--ColorGray3,#646464)]'>
                <span className='text-[var(--ColorMain,#00C56C)]'>{replyTargetName}</span> 님에게
                답글
              </span>
            </div>
          ) : null}
          <form
            className='flex min-w-0 flex-1 items-center gap-[clamp(4px,1.5vw,6px)] rounded-[30px] border border-[var(--ColorGray1,#ECECEC)] bg-[var(--Color_Gray_B,#FCFCFC)] pr-[4px]'
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit(event);
            }}
          >
            <textarea
              ref={textareaRef}
              value={content}
              placeholder={placeholder}
              disabled={disabled}
              onChange={(event) => onChange(event.target.value)}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              rows={1}
              maxLength={maxLength}
              className='min-h-[42px] max-h-[120px] min-w-0 flex-1 resize-none bg-transparent px-[clamp(12px,3.5vw,15px)] py-[9px] text-[16px] text-[var(--ColorBlack,#202023)] placeholder:text-[16px] placeholder:text-[var(--ColorGray2,#A1A1A1)] focus:outline-none focus:ring-0 disabled:cursor-not-allowed disabled:text-[var(--ColorGray2,#A1A1A1)]'
            />
            {/* 전송 버튼이 잘 보이지 않는다는 피드백으로 항상 노출하는 초록 원형 버튼으로 변경했다.
                입력 전에는 disabled로 두어 빈 댓글 제출을 막고, 터치 영역은 36px로 유지한다. */}
            <PressableMotion
              as='button'
              intensity='strong'
              type='submit'
              // 버튼을 누르는 순간 입력창 포커스가 빠지면 키보드가 닫히며 입력창이 아래로 이동해 첫 탭이 버튼을 벗어나 무시되므로 포커스를 유지
              onPointerDown={(event) => event.preventDefault()}
              disabled={!hasContent}
              className='flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-full disabled:cursor-not-allowed'
              aria-label='댓글 작성'
            >
              <span className='flex h-[28px] w-[28px] items-center justify-center rounded-full bg-[var(--ColorMain,#00C56C)]'>
                <Icon name='send' className='h-6 w-6 text-white' />
              </span>
            </PressableMotion>
          </form>
        </div>
        {showLike || showSave ? (
          <div className='flex shrink-0 items-center gap-[clamp(8px,3vw,13px)] pb-[10px] self-end'>
            {/* 좋아요 수는 본문 메타 정보에 이미 보이므로 하단에서는 on/off 상태만 표시한다. */}
            {showLike ? (
              <LikeToggle width={24} height={24} isActive={isLiked} onToggle={onLikeChange} />
            ) : null}
            {showSave ? (
              <SaveToggle width={24} height={24} isActive={isSaved} onToggle={onSaveChange} />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
