import { useNavigate } from 'react-router-dom';
import type { ActivityPost } from '../../types/activityPage/activityPageTypes';
import { formatOnlyDate, getDDay } from '../../utils/formatDate';
import replaceImg from "../../assets/image/replaceImg.png"
import PressableMotion from '../PressableMotion';
import Icon from '../Icon';

const REPLACE_IMAGE = replaceImg;

type ExternalActivityPostProps = {
  post: ActivityPost;
};

const ExternalActivityPost = ({ post }: ExternalActivityPostProps) => {
  const navigate = useNavigate();
  const thumbnailUrl = post.thumbnailUrl ?? post.postImages?.[0];
  const isJobPost = post.tab === 'job';
  const dDay = post.deadline ? getDDay(post.deadline) : null;

  return (
    <PressableMotion
      as='button'
      intensity='soft'
      className='flex flex-col gap-[10px] px-[25px] py-[20px] border-b border-gray-150 text-left w-full'
      onClick={() => navigate(`/activity/external/${post.id}`)}
    >
      {/* Tags */}
      <div className='flex flex-wrap gap-[5px]'>
        {post.categories.map((tag) => (
          <span
            key={tag}
            className='flex justify-center items-center px-[10px] py-[4px] rounded-[5px] text-r-12-hn border bg-green-50 text-primary border-primary'
          >
            {tag}
          </span>
        ))}
      </div>

      <div className='flex gap-[16px]'>
        <div className='min-w-0 flex-1 flex flex-col gap-[20px] items-start'>
          <div className='flex flex-col gap-[10px]'>
            {/* Title */}
            <span className='text-b-20-hn text-gray-900 line-clamp-2'>
              {post.title}
            </span>

            {/* 주최자/접수 마감 (취업정보는 본문 미리보기) */}
            <div className='flex flex-col gap-[5px] text-r-14-hn text-gray-750'>
              {isJobPost ? (
                <span className='text-r-14 min-h-[42px] line-clamp-2'>{post.content}</span>
              ) : (
                <>
                  {post.organizer && <span>{post.organizer}</span>}
                  {post.deadline && <span>접수 마감 : {formatOnlyDate(post.deadline)}</span>}
                </>
              )}
            </div>

            {/* 조회수/북마크 수 */}
            <div className='flex items-center gap-[5px] text-r-12-hn text-gray-650'>
              <div className='flex items-center gap-[2px]'>
                <Icon name='visible' className='h-[15px] w-[15px]' />
                <span>{post.viewCount}</span>
              </div>
              <div className='flex items-center gap-[2px]'>
                <Icon name='bookmark_stroke' className='h-[15px] w-[15px]' />
                <span>{post.saveCount}</span>
              </div>
            </div>
          </div>

          {dDay !== null && (
            <div className='flex justify-center items-center px-[12px] py-[6px] rounded-[20px] bg-primary text-b-14-hn text-white'>
              {post.status === 'CLOSED'
                ? '마감'
                : dDay > 0
                  ? `D-${dDay}`
                  : dDay === 0
                    ? 'D-Day'
                    : '마감'}
            </div>
          )}
        </div>

        {thumbnailUrl && thumbnailUrl !== "기본이미지" && (
          <div className='relative'>
            <img
              src={thumbnailUrl ?? REPLACE_IMAGE}
              alt={post.title}
              className='w-[94px] h-[134px] object-cover flex-shrink-0'
              onError={(e) => {
                  e.currentTarget.onerror = null; //이미지 깨짐 방지
                  e.currentTarget.src = REPLACE_IMAGE;
              }}
            />
          </div>
        )}
      </div>
    </PressableMotion>
  );
};

export default ExternalActivityPost;
