import { CommunityPostLink } from './CommunityPostLink';
import { GuestPostAuthor } from './GuestPostAuthor';
import { useAuthStore } from '../../../store/useAuthStore';
import Card from '../../../components/Card';
import Category from '../../../components/Category';
import Icon from '../../../components/Icon';
import defaultProfileImg from '../../../assets/image/defaultProfileImg.png';
import type { InfoPost } from '../../../types/community';
import { formatTimeAgo } from '../time';

type MainBoxPost = InfoPost & {
  postImageUrl?: string;
};

type MainBoxProps = {
  post: MainBoxPost;
};

// 메인 캐러셀에서 사용하는 요약 카드
const MainBox = ({ post }: MainBoxProps) => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  // 보호된 본문과 썸네일은 GRANTED일 때만 카드에 노출한다.
  const isGranted = post.accessStatus === 'GRANTED';
  const postImageUrl = isGranted ? post.postImageUrl ?? post.imageUrl : undefined;

  return (
    <CommunityPostLink postId={post.id} accessStatus={post.accessStatus}>
      <Card
        width="100%"
        height="260px"
        className="flex flex-col justify-between"
        style={{ padding: '20px'}}
      >
        <div className='flex flex-col' style={{ gap: '15px' }}>
          <div className='flex flex-col' style={{ gap: '10px' }}>
            {!isAuthenticated ? (
              <GuestPostAuthor size={48} />
            ) : post.author.id !== 'unknown' ? (
              <div className='flex' style={{ gap: '15px' }}>
                <img
                  // API 목록 매퍼가 작성자 정보와 프로필 이미지를 author 객체에 함께 보존한다.
                  src={post.author.profileImageUrl ?? defaultProfileImg}
                  alt={`${post.author.name} 프로필`}
                  className='h-[48px] w-[48px] rounded-full object-cover'
                  onError={(event) => {
                    event.currentTarget.onerror = null;
                    event.currentTarget.src = defaultProfileImg;
                  }}
                />
                <div className='flex flex-col justify-center' style={{ gap: '3px' }}>
                  <div className='text-sb-14' style={{ color: 'var(--ColorBlack, #202023)' }}>
                    {post.author.name}
                  </div>
                  {post.author.major ? (
                    <div className='text-r-12' style={{ color: 'var(--ColorGray3, #646464)' }}>
                      {post.author.major}
                      {post.author.studentId
                        ? ` ${post.author.studentId}학번`
                        : ''}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className='flex' style={{ gap: '15px' }}>
              <div className='flex flex-1 flex-col' style={{ gap: '7px' }}>
                <div
                  className='text-sb-16-hn'
                  style={{
                    color: 'var(--ColorBlack, #202023)',
                    display: '-webkit-box',
                    WebkitLineClamp: 1,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {post.title}
                </div>
                {isGranted ? (
                  <div className='line-clamp-2 whitespace-pre-wrap text-r-14' style={{ color: 'var(--ColorGray3, #646464)' }}>
                    {post.content}
                  </div>
                ) : (
                  <div className='text-r-12 text-[var(--ColorMain,#00C56C)]'>
                    {post.accessStatus === 'LOGIN_REQUIRED'
                      ? '로그인 후 열람 가능'
                      : post.accessStatus === 'INSUFFICIENT_POINTS'
                        ? '포인트가 부족합니다'
                        : `${post.requiredPoints ?? 0} P`}
                  </div>
                )}
              </div>
              {postImageUrl && (
                <img
                  src={postImageUrl}
                  alt=''
                  className='h-[80px] w-[80px] rounded-[8px] object-cover'
                />
              )}
            </div>
          </div>

          <div className='flex flex-wrap items-center' style={{ gap: '5px' }}>
            {post.categories.map((category) => (
              <Category key={category} label={category} className='h-[20px] px-[6px]' />
            ))}
          </div>
        </div>

        <div className='flex items-center justify-between text-r-12' style={{ color: 'var(--ColorGray3, #646464)' }}>
          {/* 상세 화면 메타와 같은 순서·크기: 조회수(15px)·좋아요(12px)·댓글(14px)
              카드 폭이 넓어 상세(5px)보다 항목 간격을 조금 넓게 둔다. */}
          <div className='flex items-center gap-[8px]'>
            {post.views !== undefined && (
              <span className='flex items-center gap-[2px]'>
                <Icon name='view' className='h-[15px] w-[15px]' />
                <span className='sr-only'>조회수 </span>
                {post.views}
              </span>
            )}
            <span className='flex items-center gap-[3px]'>
              <Icon name='thumbs_up_stroke' className='h-[12px] w-[12px]' />
              {post.likes}
            </span>
            <span className='flex items-center gap-[2px]'>
              <Icon name='comment' className='h-[14px] w-[14px]' />
              {post.comments}
            </span>
          </div>
          <span>{formatTimeAgo(post.createdAt)}</span>
        </div>
      </Card>
    </CommunityPostLink>
  );
};

export type { MainBoxPost };
export default MainBox;
