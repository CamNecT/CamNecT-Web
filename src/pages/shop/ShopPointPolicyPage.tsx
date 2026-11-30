import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { MainHeader } from '../../layouts/headers/MainHeader';
import { pointPolicySections } from './pointPolicyContent';

const policyPath = '/shop/policy';
const rowClassName = 'flex min-h-[46px] items-center justify-between gap-2 border-b border-gray-150 px-[25px] py-[10px] text-m-18 tracking-[-0.04em] text-gray-900';
const descriptionClassName = 'whitespace-pre-line break-words text-r-12 tracking-[-0.02em]';

export const ShopPointPolicyPage = () => {
  const { section } = useParams<'section'>();
  const { state } = useLocation();
  const navigate = useNavigate();
  const selectedSection = pointPolicySections.find(({ detail }) => detail && detail.slug === section);
  const detail = selectedSection?.detail;
  const backPath = detail ? policyPath : '/shop';

  if (section && !detail) return <Navigate replace to={policyPath} />;

  const handleBack = () => {
    if (state?.from === backPath) navigate(-1);
    else navigate(backPath, { replace: true });
  };

  return (
    <HeaderLayout
      headerSlot={
        <MainHeader
          title={selectedSection?.title ?? '포인트 운영 정책'}
          className='border-b border-gray-150'
          largeTouchTarget
          leftAction={{ onClick: handleBack }}
        />
      }
    >
      {detail ? (
        <>
          {detail.summary && (
            <section className='flex flex-col gap-[3px] bg-gray-150 px-[25px] py-[14px]'>
              <h2 className='text-m-14 tracking-[-0.04em] text-gray-750'>{detail.summary.title}</h2>
              <p className={`${descriptionClassName} text-gray-700`}>{detail.summary.description}</p>
            </section>
          )}
          <div className='flex flex-col gap-5 px-[25px] pt-5'>
            {detail.groups.map((group, index) => (
              <div key={group[0].title} className={`flex flex-col gap-5 ${index > 0 ? 'border-t border-gray-150 pt-5' : ''}`}>
                {group.map(({ title, description, points }) => (
                  <section key={title} className='flex flex-col gap-[5px]'>
                    <h2 className='flex flex-wrap items-baseline gap-x-[7px] text-sb-14 tracking-[-0.04em] text-gray-900'>
                      {title}
                      {points && (
                        <span className={`text-m-14 ${points.startsWith('+') ? 'text-primary' : 'text-red'}`}>
                          {points} Point
                        </span>
                      )}
                    </h2>
                    <p className={`${descriptionClassName} text-gray-650`}>{description}</p>
                  </section>
                ))}
              </div>
            ))}
            {detail.notes && (
              <div className='flex flex-col gap-5 border-t border-gray-150 pt-5'>
                {detail.notes.map(({ title, description }) => (
                  <section key={title} className='flex flex-col gap-[5px]'>
                    <h2 className='flex items-center gap-[3px] text-m-14 tracking-[-0.04em] text-gray-750'>
                      <Icon name='info_circle' size={20} className='text-gray-750' />
                      {title}
                    </h2>
                    <p className={`${descriptionClassName} text-gray-500`}>{description}</p>
                  </section>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <nav aria-label='포인트 정책 목차' className='pt-[15px]'>
          <ol>
            {pointPolicySections.map(({ title, detail }, index) => {
              const label = (
                <>
                  <span>{index + 1}. {title}</span>
                  <Icon name='arrow_right' size={24} className='text-gray-450' />
                </>
              );

              return (
                <li key={title}>
                  {detail ? (
                    <Link to={detail.slug} state={{ from: policyPath }} className={rowClassName}>
                      {label}
                    </Link>
                  ) : (
                    <span aria-disabled='true' className={rowClassName}>{label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      )}
    </HeaderLayout>
  );
};
