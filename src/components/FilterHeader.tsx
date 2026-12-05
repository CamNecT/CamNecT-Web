import FilterIcon from './FilterIcon';
import Icon from './Icon';

type FilterHeaderProps = {
  activeFilters: string[];
  onOpenFilter: () => void;
  onRemoveFilter: (filter: string) => void;
  largeTouchTarget?: boolean;
};

const FilterHeader = ({ activeFilters, onOpenFilter, onRemoveFilter, largeTouchTarget }: FilterHeaderProps) => {
  return (
    <div className='flex w-full min-w-0 items-center gap-[15px]'>
      <FilterIcon
        onClick={onOpenFilter}
        largeTouchTarget={largeTouchTarget}
        className={largeTouchTarget ? '-mx-[11.5px] shrink-0' : 'shrink-0'}
      />

      {/* 선택된 필터는 줄바꿈 없이 한 줄로 두고, 넘치면 가로 스크롤한다.
          w-0 + flex-1로 칩 길이가 부모 폭 계산에 들어가지 않게 해서, 사용처의 flex-1 래퍼에 min-w-0이 없어도 넘치지 않는다. */}
      <div className='flex w-0 min-w-0 flex-1 items-center gap-[10px] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
        {activeFilters.map((filter) => (
          // 선택된 필터가 추가되어도 헤더 행 높이가 커지지 않도록 칩 높이를 고정한다.
          <button
            key={filter}
            type='button'
            onClick={() => onRemoveFilter(filter)}
            className='flex h-[25px] shrink-0 items-center gap-[5px] whitespace-nowrap rounded-[5px] border border-[var(--ColorGray2,#A1A1A1)] bg-[var(--ColorGray1,#ECECEC)] px-[8px] py-0'
          >
            <span className='text-m-12 text-gray-750'>{filter}</span>
            <Icon name='x' size={12} color='#A1A1A1' />
          </button>
        ))}
      </div>
    </div>
  );
};

export default FilterHeader;
