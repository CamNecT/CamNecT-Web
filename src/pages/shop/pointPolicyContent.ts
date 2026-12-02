type PointPolicyItem = {
  title: string;
  description: string;
  pointLabel: string;
  unit?: 'Point';
};

// 안내 화면에 표시하는 정책이며 실제 적립·차감 계산에는 사용하지 않는다.
export const earningItems: PointPolicyItem[] = [
  {
    title: '회원 가입 승인',
    description: '회원가입 서류 승인 완료 시 최초 1회',
    pointLabel: '+300',
    unit: 'Point',
  },
  {
    title: '커피챗 수락',
    description: '받은 커피챗 요청을 수락했을 때',
    pointLabel: '+500',
    unit: 'Point',
  },
  {
    title: '팀원 모집 수락',
    description: '지원한 팀원 모집에서 수락받았을 때',
    pointLabel: '+500',
    unit: 'Point',
  },
  {
    title: '정보글 좋아요',
    description: '작성한 정보글에 적립 조건을 충족하는 좋아요 3개 이상을 받았을 때',
    pointLabel: '+100',
    unit: 'Point',
  },
  {
    title: '질문 답변 채택',
    description: '내가 작성한 답변이 채택되었을 때',
    pointLabel: '+200',
    unit: 'Point',
  },
];

export const spendingItems: PointPolicyItem[] = [
  {
    title: '질문 열람권 구매',
    description: '답변이 채택된 유료 열람 대상 질문의 열람권 구매 시',
    pointLabel: '-100',
    unit: 'Point',
  },
  {
    title: '기프티콘 교환',
    description: '상품별 필요 포인트와 교환 수량에 따라 차감',
    pointLabel: '상품별 상이',
  },
];

export const earningNotes = [
  '커피챗 및 팀원 모집 보상은 동일한 상대에 대해 유형별•수령자별 1회만 지급됩니다.',
  '정보글 좋아요는 게시글당 1회, 하루 최대 1회 적립됩니다.',
  '질문 답변 채택은 질문당 1회, 하루 최대 2회 적립됩니다.',
  '좋아요와 답변 채택 보상은 합산하여 하루 최대 500P까지 적립됩니다. (매일 자정 기준 초기화)',
  '좋아요와 답변 채택 보상은 동일한 두 회원 사이에서 유형별로 30일간 재적립이 제한됩니다. 서로의 역할이 바뀌어도 동일하게 적용됩니다.',
  '정보글 좋아요 보상은 최근 30일간 해당 작성자와의 좋아요 보상에 사용되지 않은 회원 3명의 좋아요가 필요합니다.',
  '적립 조건을 충족하지 않거나 서비스 이용이 제한된 경우 포인트가 지급되지 않을 수 있습니다',
];

export const spendingNotes = [
  '유료 열람 대상 질문도 답변이 채택되기 전에는 로그인한 회원이라면 무료로 열람할 수 있습니다.',
  '질문 작성자, 채택된 답변 작성자 및 열람권을 이미 구매한 회원은 추가 포인트 차감 없이 열람할 수 있습니다.',
  '기프티콘 교환 시 휴대전화 번호 인증이 필요할 수 있습니다.',
  '기프티콘 교환 신청 접수 시 포인트가 차감되며, 처리 결과는 주문 내역에서 확인할 수 있습니다.',
  '포인트 정책은 운영 상황에 따라 언제든지 변경될 수 있습니다.',
];
