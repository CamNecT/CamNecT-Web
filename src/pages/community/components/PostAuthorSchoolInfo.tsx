import type { AuthorProfile } from '../../../types/community';

type PostAuthorSchoolInfoProps = Pick<AuthorProfile, 'major' | 'studentId'>;

export const PostAuthorSchoolInfo = ({ major, studentId }: PostAuthorSchoolInfoProps) => (
  <div className='text-[12px] text-[var(--ColorGray3,#646464)]'>
    {[major, studentId && `${studentId}학번`].filter(Boolean).join(' ')}
  </div>
);
