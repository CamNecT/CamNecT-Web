import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigationType } from 'react-router-dom';

// 동문 상세·채팅에서 뒤로가기로 돌아왔을 때 이전 검색 조건과 스크롤 위치를 되살리기 위한 저장값.
// 탭을 닫으면 사라져도 되는 화면 상태라 sessionStorage를 쓴다.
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
    // 시크릿 모드 등에서 저장이 막혀도 목록 사용에는 지장이 없으므로 무시한다.
  }
};

// 뒤로가기(POP)로 들어왔고 같은 계정이 저장한 값일 때만 복원한다.
// 탭·하단 메뉴로 새로 들어온 경우(PUSH)는 기존처럼 빈 검색 조건과 맨 위에서 시작한다.
export const useRestoredAlumniSearch = (meUserId: number | null) => {
  const navigationType = useNavigationType();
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
  // 복원할 목록이 화면에 그려졌는지. 데이터가 없을 때 스크롤하면 위치가 잘린다.
  isListReady: boolean;
};

export const useAlumniScrollRestore = ({
  meUserId,
  searchTerm,
  selectedTags,
  restored,
  isListReady,
}: UseAlumniScrollRestoreParams) => {
  const scrollYRef = useRef(restored?.scrollY ?? 0);
  const latestRef = useRef({ meUserId, searchTerm, selectedTags });
  const hasRestoredRef = useRef(!restored);

  useLayoutEffect(() => {
    latestRef.current = { meUserId, searchTerm, selectedTags };
  });

  useEffect(() => {
    let frameId = 0;
    const handleScroll = () => {
      // 복원 전에 발생하는 스크롤(전역 ScrollToTop의 맨 위 이동 등)로 저장값이 덮이지 않게 한다.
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

  // 화면을 떠날 때 저장한다. 이때 window.scrollY는 다음 화면 기준으로 바뀌었을 수 있어 ref 값을 쓴다.
  useLayoutEffect(() => () => {
    const { meUserId: userId, searchTerm: term, selectedTags: tags } = latestRef.current;
    writeSaved({ userId, searchTerm: term, selectedTags: tags, scrollY: scrollYRef.current });
  }, []);

  useEffect(() => {
    if (hasRestoredRef.current || !restored || !isListReady) return;
    // App의 ScrollToTop이 setTimeout(0)으로 맨 위로 올린 뒤에 복원해야 하므로 한 프레임 더 늦춘다.
    let frameId = 0;
    const timeoutId = window.setTimeout(() => {
      frameId = requestAnimationFrame(() => {
        window.scrollTo(0, restored.scrollY);
        hasRestoredRef.current = true;
      });
    }, 0);
    return () => {
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(frameId);
    };
  }, [isListReady, restored]);
};
