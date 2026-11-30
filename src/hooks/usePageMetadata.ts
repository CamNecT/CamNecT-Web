import { useLayoutEffect } from 'react';
import { CATCHPHRASE } from '../constants/catchphrase';

export type PageMetadata = {
  title: string;
  description?: string;
};

export const defaultPageMetadata = {
  title: `캠넥트(CamNect) | ${CATCHPHRASE}`,
  description: '캠넥트(CamNect)는 건국대 학생과 동문을 위한 실명 기반 커뮤니티입니다. 정보글·대외활동·취업정보를 확인하고, 커피챗으로 동문과 교류할 수 있습니다.',
};

const POST_DESCRIPTION_LIMIT = 150;

export const getPostPageMetadata = (
  fallback: PageMetadata,
  post?: { title: string; content?: string },
): PageMetadata => {
  if (!post?.title) return fallback;

  const content = post.content?.replace(/\s+/g, ' ').trim();
  const characters = Array.from(content ?? '');
  const description = characters.length > POST_DESCRIPTION_LIMIT
    ? `${characters.slice(0, POST_DESCRIPTION_LIMIT - 1).join('').trimEnd()}…`
    : content;

  return {
    title: `${post.title} | CamNect`,
    description: description || fallback.description,
  };
};

export const usePageMetadata = (metadata: PageMetadata | null) => {
  const title = metadata?.title;
  const description = metadata?.description ?? defaultPageMetadata.description;

  // 첫 HTML은 index.html의 기본값 -> 화면을 그리기 전에 현재 페이지 제목·설명으로 갱신
  useLayoutEffect(() => {
    if (title === undefined) return;

    document.title = title;
    document.head.querySelector('meta[name="description"]')?.setAttribute('content', description);
  }, [title, description]);
};
