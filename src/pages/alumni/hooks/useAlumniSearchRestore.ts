import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useLocation, useNavigationType, useOutletContext, type Location } from 'react-router-dom';

// 동문 상세·채팅에서 돌아왔을 때 검색 조건과 스크롤 위치를 복원하는 데 사용
// 탭을 닫으면 사라져도 되는 화면 상태라 sessionStorage에 저장
const STORAGE_KEY = 'alumniSearchState';

type SavedAlumniSearch = {
  userId: number | null;
  searchTerm: string;
  selectedTags: string[];
  scrollY: number;
};

const readSaved = (): SavedAlumniSearch | null => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { userId, searchTerm, selectedTags, scrollY } = parsed as Record<string, unknown>;
    if (
      (typeof userId !== 'number' && userId !== null) ||
      typeof searchTerm !== 'string' ||
      !Array.isArray(selectedTags) ||
      !selectedTags.every((tag) => typeof tag === 'string') ||
      typeof scrollY !== 'number'
    ) {
      return null;
    }
    return { userId, searchTerm, selectedTags, scrollY };
  } catch {
    return null;
  }
};

const writeSaved = (value: SavedAlumniSearch) => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // 저장이 막혀도 목록을 계속 사용할 수 있도록 저장 실패를 무시
  }
};

// 뒤로가기(POP)이고 같은 계정이 저장한 값일 때 복원함
// 하단 메뉴 등으로 새로 진입하면(PUSH) 빈 검색 조건과 맨 위에서 시작함
export const useRestoredAlumniSearch = (meUserId: number | null) => {
  const navigationType = useNavigationType(); // 현재 화면에 들어온 방식(POP, PUSH, REPLACE)을 가져옴
  const [restored] = useState(() => {
    if (navigationType !== 'POP') return null;
    const saved = readSaved();
    return saved && saved.userId === meUserId ? saved : null;
  });
  return restored;
};

type UseAlumniScrollRestoreParams = {
  meUserId: number | null;
  searchTerm: string;
  selectedTags: string[];
  restored: SavedAlumniSearch | null;
  // 목록이 짧을 때 스크롤 위치가 잘리지 않도록 목록 렌더링 여부를 확인
  isListReady: boolean;
};

export const useAlumniScrollRestore = ({
  meUserId,
  searchTerm,
  selectedTags,
  restored,
  isListReady,
}: UseAlumniScrollRestoreParams) => {
  const location = useLocation(); // 현재 화면의 URL과 방문 항목의 키가 담긴 Location을 가져옴
  // App의 <Outlet context>가 전달한 스크롤 복원 기록을 가져옴
  const restoredScrollLocationRef = useOutletContext<RefObject<Location | null>>();
  const scrollYRef = useRef(restored?.scrollY ?? 0);
  const latestRef = useRef({ meUserId, searchTerm, selectedTags });
  const hasRestoredRef = useRef(!restored);

  useLayoutEffect(() => {
    latestRef.current = { meUserId, searchTerm, selectedTags };
  });

  useEffect(() => {
    let frameId = 0;
    const handleScroll = () => {
      // 복원 전에 발생한 스크롤로 저장값을 덮어쓰지 않음
      if (!hasRestoredRef.current) return;
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        scrollYRef.current = window.scrollY;
      });
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  // 화면을 떠날 때 window.scrollY가 바뀌었을 수 있어 목록에서 마지막으로 기록한 위치를 저장함
  useLayoutEffect(() => () => {
    const { meUserId: userId, searchTerm: term, selectedTags: tags } = latestRef.current;
    writeSaved({ userId, searchTerm: term, selectedTags: tags, scrollY: scrollYRef.current });
  }, []);

  useLayoutEffect(() => {
    if (hasRestoredRef.current || !restored || !isListReady) return;
    // 목록이 그려진 뒤 브라우저가 첫 화면을 표시하기 전에 저장한 스크롤 위치를 적용함
    window.scrollTo({ top: restored.scrollY, left: 0, behavior: 'instant' });
    scrollYRef.current = window.scrollY;
    hasRestoredRef.current = true;
    restoredScrollLocationRef.current = location;
  }, [isListReady, location, restored, restoredScrollLocationRef]);
};
