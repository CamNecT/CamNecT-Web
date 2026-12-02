import Icon from './Icon';

type ImagePopUpProps = {
  isOpen: boolean;
  imageUrl: string | null;
  onClose: () => void;
};

const ImagePopUp = ({ isOpen, imageUrl, onClose }: ImagePopUpProps) => {
  if (!isOpen || !imageUrl) return null;

  // 하단 내비게이션(z-100)이 이미지 확대 화면을 가리거나 클릭을 받지 않게 한다.
  return (
    <div
      className='fixed inset-0 z-[110] bg-black/40'
      role='dialog'
      aria-modal='true'
    >
      {/* PC에서도 앱 화면 폭(최대 480px) 안에서만 펼쳐지도록 제한하고, 노치·홈 인디케이터 영역을 피해 배치 */}
      <div className='mx-auto flex h-full w-full max-w-[var(--app-mobile-max-width)] items-center justify-center px-[25px] pt-[max(25px,env(safe-area-inset-top))] pb-[max(25px,env(safe-area-inset-bottom))]'>
        {/* 카드는 남은 화면 높이를 넘지 않고, 사진은 카드 안에서 남는 공간만큼 줄어들도록 처리 */}
        <div className='flex max-h-full w-full min-h-0 flex-col rounded-[20px] bg-white pb-[25px] shadow-[0_12px_30px_rgba(0,0,0,0.16)]'>
          <div className='flex h-[44px] shrink-0 items-center justify-end px-[25px] py-[10px]'>
            <button type='button' aria-label='닫기' onClick={onClose}>
              <Icon name='x' className='h-[24px] w-[24px]' />
            </button>
          </div>
          <img
            src={imageUrl}
            alt='첨부 이미지'
            className='min-h-0 w-full object-contain object-center'
          />
        </div>
      </div>
    </div>
  );
};

export default ImagePopUp;
