import { useEffect, useRef, useState } from 'react';
import { matchPath, Outlet, useLocation, useMatches, type Location } from 'react-router-dom';
import GlobalOfflineBanner from './components/GlobalOfflineBanner';
import { ScrollToTop } from './components/ScrollToTop';
import { useUnreadCountQuery } from './hooks/useChatQuery';
import { PushDeviceContext, useFcmNotification } from './hooks/useFcmNotification';
import { useGlobalNetworkStatus } from './hooks/useGlobalNetworkStatus';
import { defaultPageMetadata, usePageMetadata, type PageMetadata } from './hooks/usePageMetadata';
import { useSocketInitializer } from './hooks/useSocketInitializer';
import { useAuthStore } from './store/useAuthStore';
import './styles/global.css';

const siteNameStructuredData = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: '캠넥트',
  alternateName: 'CamNect',
  url: 'https://camnect.site/',
});

const externalActivityMetadata = {
  title: '대외활동 | CamNect',
  description: '건국대 학생과 동문을 위한 대외활동과 공모전 공고를 확인하세요.',
};

const activityTabMetadata = new Map<string, PageMetadata>([
  ['external', externalActivityMetadata],
  ['job', {
    title: '취업정보 | CamNect',
    description: '건국대 학생과 동문을 위한 채용 공고와 취업정보를 확인하세요.',
  }],
  ['study', { title: '건국대 스터디 | CamNect' }],
  ['club', { title: '건국대 동아리 | CamNect' }],
]);

const sectionTitles = {
  '/home/notices': '알림',
  '/community': '건국대 커뮤니티',
  '/activity/internal': '건국대 동아리·스터디',
  '/activity/write': '건국대 동아리·스터디',
  '/activity/edit': '건국대 동아리·스터디',
  '/activity/external': '대외활동·취업정보',
  '/activity/recruit': '팀원 모집',
  '/alumni': '건국대 동문 찾기',
  '/chat': '건국대 동문과의 커피챗',
  '/schedule': '일정',
  '/me': '마이페이지',
  '/shop': '기프티콘 샵',
  '/login': '로그인',
  '/signup': '회원가입',
  '/find-account': '계정 찾기',
  '/admin/post/external': '대외활동',
  '/admin/post/job': '취업정보',
  '/admin': '관리자',
};

const getPageMetadata = (pathname: string, search: string): PageMetadata => {
  const path = pathname.toLowerCase().replace(/\/+$/, '');
  const tab = new URLSearchParams(search).get('tab') ?? '';

  if (path === '/home') {
    return {
      title: '건국대 학생·동문 커뮤니티 홈 | CamNect',
      description: '캠넥트 홈에서 건국대 정보게시판과 주목받는 공모전을 둘러보세요.',
    };
  }

  if (path === '/community') {
    return tab === 'info'
      ? {
          title: '건국대 정보게시판 | CamNect',
          description: '건국대 학생과 동문이 공유하는 학교생활·진로 정보글을 읽어보세요.',
        }
      : {
          title: '건국대 커뮤니티 | CamNect',
          description: '건국대 학생과 동문이 나누는 학교생활 정보와 질문을 둘러보세요.',
        };
  }

  if (path === '/activity') return activityTabMetadata.get(tab) ?? externalActivityMetadata;

  if (matchPath('/activity/:activityId/recruit-write/*', path)) {
    return { title: '팀원 모집 | CamNect' };
  }

  const section = Object.entries(sectionTitles).find(([prefix]) =>
    path === prefix || path.startsWith(`${prefix}/`),
  );
  return section ? { title: `${section[1]} | CamNect` } : defaultPageMetadata;
};

function App() {
  const [isLoaded, setIsLoaded] = useState(false);
  const restoredScrollLocationRef = useRef<Location | null>(null); // 스크롤을 복원한 화면의 Location을 하위 화면과 공유함
  const { pathname, search } = useLocation(); // 현재 URL의 경로와 쿼리 문자열을 가져옴
  const routeHandle = useMatches().at(-1)?.handle as { managesPageMetadata?: boolean } | undefined;

  // 홈·목록은 URL 기준, 글 상세는 API 응답 기준으로 제목·설명 설정
  // 상세 경로의 handle이 켜져 있으면 App에서 갱신 X (글 제목 덮어쓰기 방지)
  usePageMetadata(routeHandle?.managesPageMetadata ? null : getPageMetadata(pathname, search));

  // 앱이 켜질 때 로컬스토리지에 저장된 로그인 정보를 불러옵니다.
  useEffect(() => {
    const check = () => {
      if (useAuthStore.persist.hasHydrated()) {
        setIsLoaded(true);
      } else {
        useAuthStore.persist.onFinishHydration(() => setIsLoaded(true));
      }
    };
    check();
  }, []);

  useSocketInitializer(); //todo 여기서부터 호출하는 이유?
  useUnreadCountQuery();
  const pushDevice = useFcmNotification(isLoaded); // 현재 계정의 푸시 상태를 환경설정과 공유

  // 브라우저 연결 상태를 구독하고 전역 offline 팝업을 렌더링하는 UI 진입점을 담당한다.
  // 구체적인 API 실패 문구와 재시도 정책은 각 도메인 호출부에서 결정한다.
  useGlobalNetworkStatus();
  // 로그인 정보를 다 불러오기 전까지는 아무것도 보여주지 않습니다 (로그아웃 튕김 방지)
  if (!isLoaded) return null;

  return (
    // 전역 레이아웃 적용 (반응형)
    <div className="w-full max-w-[var(--app-mobile-max-width)] mx-auto min-h-[100dvh] bg-white relative shadow-lg">
      {pathname === '/' && (
        <script type="application/ld+json">{siteNameStructuredData}</script>
      )}
      <ScrollToTop restoredScrollLocationRef={restoredScrollLocationRef} />
      <PushDeviceContext.Provider value={pushDevice}>
        <Outlet context={restoredScrollLocationRef} />
      </PushDeviceContext.Provider>
      <GlobalOfflineBanner />
    </div>
  );
}
export default App;
