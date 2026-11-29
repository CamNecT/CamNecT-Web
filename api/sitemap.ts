import type { ActivityListData } from '../src/api-types/activityApiTypes.js';
import type { ApiResponse, CommunityPostItem, CursorPage } from '../src/api-types/communityApiTypes.js';

// /sitemap.xml 요청 -> vercel.json에서 /api/sitemap으로 연결 (Vercel 서버에서 실행)
const SITE_URL = 'https://camnect.site';
const API_URL = 'https://api.camnect.site';
const PAGE_SIZE = '50';

const publicPages = [
  '/',
  '/home',
  '/community?tab=info',
  '/activity?tab=external',
  '/activity?tab=job',
];

async function fetchList<T>(path: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const url = new URL(path, API_URL);
  url.search = new URLSearchParams({ ...params, size: PAGE_SIZE }).toString();

  // 백엔드로 보내는 요청 (userId 없이 조회 -> 비회원에게 공개된 목록)
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`${url.pathname}: HTTP ${response.status}`);

  // T는 호출부가 기대하는 목록 타입 (실제 배열·페이지 값은 각 목록 함수에서 확인)
  const { status, data } = await response.json() as ApiResponse<T>;
  if (status !== 200 || !data) throw new Error(`${url.pathname}: 목록 조회 실패`);
  return data;
}

async function getCommunityPaths(signal: AbortSignal) {
  const paths: string[] = [];
  const seenCursors = new Set<number>();
  const params: Record<string, string> = { tab: 'INFO', sort: 'LATEST' };

  while (true) {
    const { items, hasNext, nextCursorId } = await fetchList<CursorPage<CommunityPostItem>>(
      '/api/community/posts', params, signal,
    );
    if (!Array.isArray(items) || typeof hasNext !== 'boolean') {
      throw new Error('커뮤니티 목록 응답 형식 오류');
    }

    // 비회원이 본문까지 읽을 수 있는 정보글만 포함 (질문글 제목은 목록에 보일 수 있음)
    for (const post of items) {
      if (post.boardCode === 'INFO' && post.accessStatus === 'GRANTED') {
        paths.push(`/community/post/${getPostId(post.postId)}`);
      }
    }

    if (!hasNext) return paths;

    // 최신순 커뮤니티 목록은 다음 글 ID를 커서로 사용 (같은 커서가 반복되면 갱신 중단)
    const cursorId = getPostId(nextCursorId);
    if (seenCursors.has(cursorId)) throw new Error('커뮤니티 목록 커서 반복');
    seenCursors.add(cursorId);
    params.cursorId = String(cursorId);
  }
}

async function getActivityPaths(category: 'EXTERNAL' | 'RECRUITMENT', signal: AbortSignal) {
  const paths: string[] = [];

  // 활동 목록은 0번 페이지부터 조회 -> last가 true일 때 종료
  for (let page = 0; ; page += 1) {
    const { content, number, last } = await fetchList<ActivityListData>('/api/activity', {
      category,
      sortType: 'LATEST',
      page: String(page),
    }, signal);
    if (!Array.isArray(content) || number !== page || typeof last !== 'boolean') {
      throw new Error(`${category} 목록 페이지 응답 오류`);
    }

    // 대외활동과 취업정보는 같은 상세 경로 사용 (라우터의 /activity/external/:postId)
    for (const post of content) {
      paths.push(`/activity/external/${getPostId(post.activityId)}`);
    }

    if (last) return paths;
  }
}

function getPostId(id: unknown): number {
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) {
    throw new Error('게시글 ID 형식 오류');
  }
  return id;
}

// Vercel이 요청을 받으면 호출 (공개 목록 조회 -> 상세 주소 모으기 -> XML 응답)
export default {
  async fetch(request: Request): Promise<Response> {
    const isHead = request.method === 'HEAD';
    if (request.method !== 'GET' && !isHead) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    try {
      const signal = AbortSignal.timeout(8000);
      const [communityPaths, externalPaths, jobPaths] = await Promise.all([
        getCommunityPaths(signal),
        getActivityPaths('EXTERNAL', signal),
        getActivityPaths('RECRUITMENT', signal),
      ]);

      const paths = new Set([...publicPages, ...communityPaths, ...externalPaths, ...jobPaths]);
      // <loc> 한 줄에 공개 주소 하나 (현재 API는 작성 시각만 제공하므로 lastmod 생략)
      const urls = Array.from(paths, (path) => `  <url><loc>${SITE_URL}${path}</loc></url>`);
      const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...urls,
        '</urlset>',
      ].join('\n');

      return new Response(isHead ? null : xml, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          // Vercel이 XML 응답을 5분 재사용 -> 만료 후 다음 요청에서 공개 목록 다시 조회
          'Cache-Control': 'public, max-age=0, s-maxage=300',
        },
      });
    } catch (error) {
      // 목록 조회가 하나라도 실패하면 글이 빠진 사이트맵이 캐시되지 않도록 503 반환
      console.error('사이트맵 생성 실패', error);
      return new Response(isHead ? null : 'Sitemap temporarily unavailable', {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
  },
};
