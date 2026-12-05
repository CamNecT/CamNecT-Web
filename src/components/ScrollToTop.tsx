// 다른 URL로 이동했을 때 맨 위로 스크롤함

import { useEffect, type RefObject } from 'react';
import { useLocation, type Location } from 'react-router-dom';

export function ScrollToTop({ restoredScrollLocationRef }: { restoredScrollLocationRef: RefObject<Location | null> }) {
    const location = useLocation(); // 현재 URL과 방문 항목의 키가 담긴 Location을 가져옴

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            // 해당 화면에서 스크롤을 이미 복원했으면 맨 위로 이동하지 않음
            if (restoredScrollLocationRef.current === location) return;
            window.scrollTo(0, 0);
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [location, restoredScrollLocationRef]);

    return null;
}
