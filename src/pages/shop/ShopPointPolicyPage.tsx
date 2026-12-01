import { useLocation, useNavigate } from 'react-router-dom';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { MainHeader } from '../../layouts/headers/MainHeader';
import { earningItems, earningNotes, spendingItems, spendingNotes } from './pointPolicyContent';

const methodSections = [
  { title: '포인트 적립 방법', items: earningItems, pointsColor: 'text-primary' },
  { title: '포인트 사용 방법', items: spendingItems, pointsColor: 'text-red' },
];

const noteSections = [
  { title: '포인트 적립 유의사항', notes: earningNotes },
  { title: '포인트 사용 유의사항', notes: spendingNotes },
];

const descriptionClassName = 'text-r-12 tracking-[-0.02em] text-gray-650 [overflow-wrap:anywhere]';

export const ShopPointPolicyPage = () => {
  const { state } = useLocation();
  const navigate = useNavigate();

  const handleBack = () => {
    // 샵에서 열린 경우 브라우저 이력을 사용하고, 직접 진입한 경우에는 샵으로 이동한다.
    if (state?.from === '/shop') navigate(-1);
    else navigate('/shop', { replace: true });
  };

  return (
    <HeaderLayout
      headerSlot={
        <MainHeader
          title='포인트 운영 정책'
          className='border-b border-gray-150'
          largeTouchTarget
          leftAction={{ onClick: handleBack }}
        />
      }
    >
      <div className='flex flex-col gap-5 px-[25px] pt-[25px]'>
        {methodSections.map(({ title, items, pointsColor }) => (
          <section key={title} className='flex flex-col gap-5 border-b border-gray-150 pb-5'>
            <h2 className='text-sb-16 tracking-[-0.04em] text-gray-900'>{title}</h2>
            <ul className='flex flex-col gap-[15px]'>
              {items.map(({ title: itemTitle, description, pointLabel, unit }) => (
                <li key={itemTitle} className='flex items-start gap-3'>
                  <div className={`flex w-[72px] shrink-0 items-baseline gap-[3px] whitespace-nowrap text-sb-14 tracking-[-0.04em] ${pointsColor}`}>
                    <span>{pointLabel}</span>
                    {unit && <span className='text-m-14'>{unit}</span>}
                  </div>
                  <div className='flex min-w-0 flex-1 flex-col gap-[5px]'>
                    <h3 className='text-m-14 tracking-[-0.04em] text-gray-900'>{itemTitle}</h3>
                    <p className={descriptionClassName}>{description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {noteSections.map(({ title, notes }) => (
          <section key={title} className='flex flex-col gap-2'>
            <h2 className='text-m-14 tracking-[-0.04em] text-gray-750'>{title}</h2>
            <div className='flex flex-col gap-[3px]'>
              {notes.map((note) => <p key={note} className={descriptionClassName}>{note}</p>)}
            </div>
          </section>
        ))}
      </div>
    </HeaderLayout>
  );
};
