export type ToastTone = 'default' | 'warning';

type ToastProps = {
  isOpen: boolean;
  isFading?: boolean;
  message: string;
  tone?: ToastTone;
};

const Toast = ({ isOpen, isFading = false, message, tone = 'default' }: ToastProps) => {
  if (!isOpen) return null;

  const toneClass = tone === 'warning'
    ? 'bg-[var(--Color_Red2,#FFEFEF)] text-[var(--ColorRed,#FF3838)]'
    : 'bg-[var(--ColorMain,#00C56C)] text-[var(--ColorWhite,#FFF)]';

  return (
    <div className='fixed bottom-0 left-1/2 z-50 w-full max-w-[var(--app-mobile-max-width)] -translate-x-1/2 px-[20px] pb-[65px]'>
      <div
        key={message}
        className={`flex h-[45px] w-full items-center justify-center rounded-[5px] text-b-14-hn transition-opacity duration-600 starting:opacity-0 ${toneClass} ${
          isFading ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {message}
      </div>
    </div>
  );
};

export default Toast;
