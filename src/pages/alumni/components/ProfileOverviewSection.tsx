import defaultImg from '../../../assets/image/defaultProfileImg.png';
import Category from '../../../components/Category';
import { ExpandableIntroduction } from '../../../components/ExpandableIntroduction';
import type { AlumniProfile } from '../../../types/alumni/alumniTypes';
import AlumniCoffeeChatButton from './AlumniCoffeeChatButton';
import FollowButton from './FollowButton';

type ProfileOverviewSectionProps = {
  profile: AlumniProfile;
  isFollowing: boolean;
  followerCount: number;
  isFollowPending: boolean;
  canRequestCoffeeChat: boolean;
  hasChat: boolean;
  isChatPending: boolean;
  onChatClick: () => void;
  onFollowToggle: () => void;
  onCoffeeChatClick: () => void;
};

const introductionPositionClassName = '[padding-top:clamp(8px,3cqw,11px)] [grid-column:2/3] [grid-row:2/3]';
const introductionTextClassName = 'text-r-14 text-[color:var(--ColorGray2,#A1A1A1)]';

const ProfileOverviewSection = ({
  profile,
  isFollowing,
  followerCount,
  isFollowPending,
  canRequestCoffeeChat,
  hasChat,
  isChatPending,
  onChatClick,
  onFollowToggle,
  onCoffeeChatClick,
}: ProfileOverviewSectionProps) => (
  <>
    <section className='flex flex-col [padding:clamp(32px,10cqw,40px)_clamp(18px,7cqw,25px)_0] [gap:clamp(18px,6cqw,24px)]'>
      <div className='grid items-start [grid-template-columns:auto_minmax(0,1fr)] [column-gap:clamp(24px,6cqw,32px)] [row-gap:clamp(14px,4.5cqw,20px)]'>
        <img
          src={profile.profileImage ?? defaultImg}
          alt={`${profile.author.name} 프로필`}
          onError={(event) => {
            event.currentTarget.onerror = null;
            event.currentTarget.src = defaultImg;
          }}
          className='h-[clamp(64px,22.4cqw,84px)] w-[clamp(64px,22.4cqw,84px)] shrink-0 rounded-full object-cover'
        />

        <div className='flex min-w-0 flex-1 flex-col [gap:clamp(10px,3.5cqw,14px)]'>
          <div className='flex items-start justify-between [gap:clamp(10px,3.5cqw,14px)]'>
            <div className='flex flex-col pt-[7px]'>
              <div className='text-[18px] leading-none font-bold tracking-[-0.72px] text-[color:var(--ColorBlack,#202023)]'>
                {profile.author.name}
              </div>
              <div className='mt-[6px] text-[12px] leading-none font-normal tracking-[-0.48px] text-[color:var(--ColorGray3,#646464)]'>
                {profile.author.major} {profile.author.studentId}학번
              </div>
              {profile.lastAccessLabel && (
                <div className='mt-[4px] text-r-12 tracking-[-0.24px] text-[#C8C8C8]'>
                  최근 접속 : {profile.lastAccessLabel}
                </div>
              )}
            </div>

            <FollowButton
              isFollowing={isFollowing}
              isPending={isFollowPending}
              onClick={onFollowToggle}
            />
          </div>

          <div className='flex flex-wrap [gap:clamp(3px,1.5cqw,5px)]'>
            {profile.categories.map((category) => (
              <Category key={category} label={category} />
            ))}
          </div>
        </div>

        {profile.privacy.showFollowStats ? (
          <div className='flex flex-col [gap:clamp(6px,2.2cqw,8px)] [grid-column:1/2] [grid-row:2/3]'>
            <div className='flex flex-col [gap:clamp(2px,2cqw,4px)] [padding:11px_clamp(2px,1cqw,3px)] pl-[3px]'>
              <div className='flex items-center [gap:clamp(2px,1cqw,3px)]'>
                <span className='text-r-14 text-[color:var(--ColorBlack,#202023)]'>팔로잉</span>
                <span className='text-sb-14 text-[color:var(--ColorBlack,#202023)]'>
                  {profile.followingCount}
                </span>
              </div>
              <div className='flex items-center [gap:clamp(2px,1cqw,3px)]'>
                <span className='text-r-14 text-[color:var(--ColorBlack,#202023)]'>팔로워</span>
                <span className='text-sb-14 text-[color:var(--ColorBlack,#202023)]'>
                  {followerCount}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div aria-hidden className='h-full [grid-column:1/2] [grid-row:2/3]' />
        )}

        {profile.intro.trim() ? (
          <ExpandableIntroduction
            text={profile.intro}
            className={introductionPositionClassName}
            textClassName={introductionTextClassName}
          />
        ) : (
          <p className={`${introductionPositionClassName} ${introductionTextClassName}`}>
            아직 등록된 자기소개가 없어요
          </p>
        )}
      </div>
    </section>

    {(hasChat || canRequestCoffeeChat) && (
      <section className='flex [padding:0_clamp(18px,7cqw,25px)_clamp(24px,8cqw,30px)]'>
        <AlumniCoffeeChatButton
          hasChat={hasChat}
          isPending={isChatPending}
          onClick={hasChat ? onChatClick : onCoffeeChatClick}
        />
      </section>
    )}
  </>
);

export default ProfileOverviewSection;
