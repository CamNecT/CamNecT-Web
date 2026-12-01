import {
  type MutableRefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import BottomSheetModal from './BottomSheetModal/BottomSheetModal';
import Button from './Button';
import Icon from './Icon';

type TagItem = {
  id: string;
  name: string;
  category?: string;
};

export type TagCategory = {
  id: string;
  name: string;
  tags: TagItem[];
};

type TagSelectionGroup = {
  tagNames: string[];
  maxSelected: number;
};

const TAG_RECOMMENDATION_TIMEOUT_MS = 8_000;

type TagsFilterModalProps = {
  isOpen: boolean;
  tags: string[];
  onClose: () => void;
  onSave: (newTags: string[]) => void;
  categories: TagCategory[];
  allTags: TagItem[];
  extraCategories?: TagCategory[];
  maxSelected?: number;
  selectionGroups?: TagSelectionGroup[];
  selectionGuide?: string;
  title?: string;
  recommendation?: {
    enabled: boolean;
    disabledMessage?: string;
    timeoutMs?: number;
    request: (signal: AbortSignal) => Promise<string[]>;
  };
};

const TagsFilterModal = ({
  isOpen,
  tags,
  onClose,
  onSave,
  categories,
  allTags,
  extraCategories = [],
  maxSelected = 5,
  selectionGroups = [],
  selectionGuide,
  recommendation,
}: TagsFilterModalProps) => {
  const onCloseRef = useRef<() => void>(() => onClose);
  const handleBottomSheetClose = () => onCloseRef.current();

  return (
    <BottomSheetModal
      isOpen={isOpen}
      onClose={handleBottomSheetClose}
      height='min(640px, 86dvh)'
    >
      <TagsFilterModalContent
        tags={tags}
        onClose={onClose}
        onSave={onSave}
        categories={categories}
        allTags={allTags}
        extraCategories={extraCategories}
        maxSelected={maxSelected}
        selectionGroups={selectionGroups}
        selectionGuide={selectionGuide}
        recommendation={recommendation}
        onCloseRef={onCloseRef}
      />
    </BottomSheetModal>
  );
};

type TagsFilterModalContentProps = Omit<TagsFilterModalProps, 'isOpen'> & {
  onCloseRef: MutableRefObject<() => void>;
};

const TagsFilterModalContent = ({
  tags,
  onClose,
  onSave,
  categories,
  extraCategories = [],
  maxSelected = 5,
  selectionGroups = [],
  selectionGuide,
  recommendation,
  onCloseRef,
}: TagsFilterModalContentProps) => {
  const [selectedTags, setSelectedTags] = useState<string[]>(tags);
  const [searchQuery, setSearchQuery] = useState('');
  const selectedTagsRef = useRef<string[]>(selectedTags);
  const [isRecommending, setIsRecommending] = useState(false);
  const [recommendationMessage, setRecommendationMessage] = useState('');
  const pendingRecommendationRef = useRef<AbortController | null>(null);

  useEffect(() => {
    selectedTagsRef.current = selectedTags;
  }, [selectedTags]);

  useEffect(() => {
    onCloseRef.current = () => {
      if (pendingRecommendationRef.current) {
        pendingRecommendationRef.current.abort();
        pendingRecommendationRef.current = null;
        setIsRecommending(false);
      }
      onSave(selectedTagsRef.current);
      onClose();
    };
  }, [onClose, onSave, onCloseRef]);

  useEffect(() => () => pendingRecommendationRef.current?.abort(), []);

  const recommendTags = async () => {
    if (!recommendation?.enabled || selectedTagsRef.current.length || pendingRecommendationRef.current) return;

    const controller = new AbortController();
    pendingRecommendationRef.current = controller;
    setRecommendationMessage('');
    setIsRecommending(true);

    // 인증 갱신을 기다리는 경우에도 제한 시간이 지나면 수동 선택을 바로 다시 열어준다.
    const timeoutId = window.setTimeout(() => {
      if (pendingRecommendationRef.current !== controller) return;
      pendingRecommendationRef.current = null;
      controller.abort();
      setRecommendationMessage('추천 응답이 지연되고 있어요. 태그를 직접 선택해 주세요.');
      setIsRecommending(false);
    }, recommendation.timeoutMs ?? TAG_RECOMMENDATION_TIMEOUT_MS);
    controller.signal.addEventListener('abort', () => window.clearTimeout(timeoutId), { once: true });

    try {
      const suggestions = await recommendation.request(controller.signal);
      if (controller.signal.aborted) return;

      const nextTags = [...new Set(suggestions)].slice(0, maxSelected);
      if (nextTags.length === 0) {
        setRecommendationMessage('추천할 태그를 찾지 못했어요. 태그를 직접 선택해 주세요.');
        return;
      }
      selectedTagsRef.current = nextTags;
      setSelectedTags(nextTags);
    } catch {
      if (!controller.signal.aborted) {
        setRecommendationMessage('추천 태그를 불러오지 못했어요. 태그를 직접 선택해 주세요.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (!controller.signal.aborted) {
        pendingRecommendationRef.current = null;
        setIsRecommending(false);
      }
    }
  };

  const toggleTag = (tagName: string) => {
    if (pendingRecommendationRef.current) return;
    if (selectedTags.includes(tagName)) {
      setSelectedTags(selectedTags.filter((tag) => tag !== tagName));
      return;
    }
    const selectionGroup = selectionGroups.find((group) =>
      group.tagNames.includes(tagName),
    );
    if (selectionGroup) {
      const tagsInGroup = selectedTags.filter((tag) =>
        selectionGroup.tagNames.includes(tag),
      );
      if (tagsInGroup.length >= selectionGroup.maxSelected) {
        // 단일 선택 그룹은 새 항목을 누르면 기존 항목을 교체해 다시 해제할 필요가 없도록 한다.
        if (selectionGroup.maxSelected === 1) {
          setSelectedTags([
            tagName,
            ...selectedTags.filter((tag) => !selectionGroup.tagNames.includes(tag)),
          ]);
        }
        return;
      }
    }
    if (selectedTags.length >= maxSelected) return;
    setRecommendationMessage('');
    setSelectedTags([tagName, ...selectedTags]);
  };

  const removeSelectedTag = (tagName: string) => {
    setSelectedTags(selectedTags.filter((tag) => tag !== tagName));
  };

  const canSelectTag = (tagName: string) => {
    if (isRecommending) return false;
    if (selectedTags.includes(tagName)) return true;

    const selectionGroup = selectionGroups.find((group) =>
      group.tagNames.includes(tagName),
    );
    if (selectionGroup) {
      const selectedInGroup = selectedTags.filter((tag) =>
        selectionGroup.tagNames.includes(tag),
      );
      if (selectedInGroup.length >= selectionGroup.maxSelected) {
        return selectionGroup.maxSelected === 1;
      }
    }

    return selectedTags.length < maxSelected;
  };

  const dedupedCategories = useMemo(() => {
    const seenTagNames = new Set<string>();
    return categories.map(category => ({
      ...category,
      tags: category.tags.filter(tag => {
        if (seenTagNames.has(tag.name)) {
          return false; // 중복이면 제거
        }
        seenTagNames.add(tag.name);
        return true;
      })
    }));
  }, [categories]);

  // 표시할 카테고리 자체를 기준으로 검색하므로 전체 태그 배열을 별도 의존하지 않는다.
  const filteredCategories = useMemo(() => {
    if (!searchQuery) return dedupedCategories;
    return dedupedCategories
      .map((category) => ({
        ...category,
        tags: category.tags.filter((tag) =>
          tag.name.toLowerCase().includes(searchQuery.toLowerCase()),
        ),
      }))
      .filter((category) => category.tags.length > 0);
  }, [dedupedCategories, searchQuery]);

  const filteredExtraCategories = useMemo(() => {
    if (extraCategories.length === 0) return [];
    if (!searchQuery) return extraCategories;
    return extraCategories
      .map((category) => ({
        ...category,
        tags: category.tags.filter((tag) =>
          tag.name.toLowerCase().includes(searchQuery.toLowerCase()),
        ),
      }))
      .filter((category) => category.tags.length > 0);
  }, [extraCategories, searchQuery]);

  return (
    <div className='flex h-full w-full min-h-0 flex-col overflow-hidden'>


        <section className={`flex w-full shrink-0 flex-col gap-[16px] border-b px-[25px] pt-[25px] ${selectedTags.length ? 'border-transparent pb-[5px]' : 'border-gray-150 pb-[20px]'}`}>
          <div className='flex items-center gap-[5px]'>
            <span className='text-sb-18 tracking-[-0.72px] text-gray-900'>태그</span>
            <span className='text-r-12-hn text-gray-750'>
              ({selectionGuide ?? `최대 ${maxSelected}개`})
            </span>
          </div>
          <div className='flex h-[30px] gap-[7px] overflow-x-auto whitespace-nowrap pl-[3px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
            {selectedTags.length !== 0 &&
              selectedTags.map((tag) => (
                <button
                  key={tag}
                  type='button'
                  aria-label={`${tag} 태그 해제`}
                  onClick={() => removeSelectedTag(tag)}
                  className='flex h-[30px] shrink-0 items-center justify-center gap-[3px] rounded-[5px] border border-primary bg-green-50 px-[15px] py-[5px] text-m-14-hn text-primary'
                >
                  {tag}
                  <Icon name='x' size={16} color='var(--color-primary)' />
                </button>
              ))}
          </div>
        </section>

        <section
          className={`flex min-h-0 w-full flex-1 flex-col px-[25px] pt-[20px] ${
            selectedTags.length >= maxSelected ? 'gap-[8px]' : 'gap-[15px]'
          }`}
        >
          <section className='w-full'>
            <div className='relative'>
              <Icon name='search' size={18} color='var(--color-gray-750)' className='absolute left-[19px] top-[11px]' />
              <input
                type='text'
                name='searchTags'
                placeholder='태그 검색'
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className='h-[40px] w-full rounded-[30px] bg-gray-150 py-[8px] pl-[52px] pr-[19px] text-r-16 text-gray-750 placeholder:text-gray-650 focus:outline-none'
              />
            </div>
            {selectedTags.length >= maxSelected && (
              <p className='pt-[8px] pl-[5px] text-r-12-hn text-gray-650'>
                최대 {maxSelected}개까지만 선택 가능합니다.
              </p>
            )}
          </section>

          <section className='min-h-0 flex-1 overflow-y-auto pb-[40px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
              <div className='flex w-full flex-col'>
                {filteredExtraCategories.map((category) => (
                  <div
                    key={category.id}
                    className='flex w-full flex-col gap-[15px] border-b border-gray-250 pb-[15px] pt-[20px] first:pt-0 last:border-none'
                  >
                    <span className='text-sb-16-hn text-gray-900'>
                      {category.name}
                    </span>
                    <div className='flex flex-wrap gap-[7px]'>
                      {category.tags.map((tag) => {
                        const isSelected = selectedTags.includes(tag.name);
                        const isDisabled = !canSelectTag(tag.name);

                        return (
                          <button
                            key={tag.id}
                            disabled={isDisabled}
                            onClick={() => toggleTag(tag.name)}
                            className={`h-[30px] rounded-[5px] border px-[15px] py-[5px] ${isSelected
                                ? 'border-primary bg-green-50 text-m-14-hn text-primary'
                                : isDisabled
                                  ? 'cursor-not-allowed border-gray-250 bg-gray-100 text-r-14-hn text-gray-350'
                                  : 'border-gray-650 bg-white text-r-14-hn text-gray-650'
                              }`}
                          >
                            {tag.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {filteredCategories.map((category) => (
                  <div
                    key={category.id}
                    className='flex w-full flex-col gap-[15px] border-b border-gray-250 pb-[15px] pt-[20px] first:pt-0 last:border-none'
                  >
                    <span className='text-sb-16-hn text-gray-900'>
                      {category.name}
                    </span>
                    <div className='flex flex-wrap gap-[7px]'>
                      {category.tags.map((tag) => {
                        const isSelected = selectedTags.includes(tag.name);
                        const isDisabled = !canSelectTag(tag.name);

                        return (
                          <button
                            key={tag.id}
                            disabled={isDisabled}
                            onClick={() => toggleTag(tag.name)}
                            className={`h-[30px] rounded-[5px] border px-[15px] py-[5px] ${isSelected
                                ? 'border-primary bg-green-50 text-m-14-hn text-primary'
                                : isDisabled
                                  ? 'cursor-not-allowed border-gray-250 bg-gray-100 text-r-14-hn text-gray-350'
                                  : 'border-gray-650 bg-white text-r-14-hn text-gray-650'
                              }`}
                          >
                            {tag.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
          </section>
        </section>
        {recommendation && selectedTags.length === 0 && (
          <footer className='flex shrink-0 flex-col items-center gap-[6px] bg-white px-[25px] pb-[max(env(safe-area-inset-bottom,0px),min(50px,8dvh))] pt-[10px]'>
            <p role='status' className='w-full text-center text-r-12-hn text-gray-750 empty:hidden'>
              {!isRecommending && (recommendationMessage || recommendation.disabledMessage)}
            </p>
            <span role='status' className='sr-only'>
              {isRecommending && '태그를 자동으로 선택 중입니다...'}
            </span>
            <Button
              type='button'
              label={isRecommending ? '태그를 자동으로 선택 중입니다...' : '태그 자동으로 선택하기'}
              font='m-16'
              className='max-w-none rounded-[27px] disabled:text-gray-650'
              disabled={!recommendation.enabled}
              loading={isRecommending}
              onClick={recommendTags}
            />
          </footer>
        )}
    </div>
  );
};

export default TagsFilterModal;
