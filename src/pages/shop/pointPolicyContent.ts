type PolicyEntry = {
  title: string;
  description: string;
  points?: string;
};

type PolicyDetail = {
  slug: string;
  summary?: PolicyEntry;
  groups: PolicyEntry[][];
  notes?: PolicyEntry[];
};

type PolicySection = {
  title: string;
  detail?: PolicyDetail;
};

// 정책 초안의 금액은 안내 문구에만 사용한다. 실제 적립·차감은 서버가 처리한다.
export const pointPolicySections: PolicySection[] = [
  {
    title: '포인트 적립 및 사용',
    detail: {
      slug: 'earn-and-use',
      summary: {
        title: '적립 5가지 · 사용 2가지',
        description: '가입 보상은 서류 승인 시 지급됩니다.\n커뮤니티 보상 한도는 좋아요·댓글 채택에만 적용됩니다.',
      },
      groups: [
        [
          {
            title: '가입 승인',
            points: '+300',
            description: '관리자가 서류를 승인해 계정이 ACTIVE로 전환될 때 본인에게 1회',
          },
          {
            title: '커피챗 수락',
            points: '+500',
            description: '수락한 요청 수신자에게 지급. 같은 수령자와 상대 조합에서 1회',
          },
          {
            title: '팀원 모집 수락',
            points: '+500',
            description: '모집자가 수락하면 지원자에게 지급\n같은 지원자와 모집자 조합에서 1회',
          },
          {
            title: '정보글 좋아요',
            points: '+100',
            description: '공개 정보글에 현재 좋아요가 3개 이상이고 지급 요건을 충족하면 작성자에게 게시글당 1회',
          },
          {
            title: '질문 답변 채택',
            points: '+200',
            description: '질문 작성자가 다른 사용자의 공개 답변을 채택하면 답변 작성자에게 질문당 1회',
          },
        ],
        [
          {
            title: '채택된 질문 열람',
            points: '-100',
            description: '유료 열람 대상 질문의 열람권을 구매한 사용자에게 질문당 1회 차감',
          },
          {
            title: '기프티콘 교환',
            points: '-단가 X 수량',
            description: '구매 확정 시 구매자 지갑에서 총액 차감\n주문별로 기록',
          },
        ],
      ],
      notes: [
        {
          title: '금액 기준',
          description: '표의 금액은 저장소 설정값입니다. 보상·열람 가격은 서버 설정으로 바뀔 수 있으며 운영 환경의 실제 설정값은 별도로 확인해야 합니다.',
        },
      ],
    },
  },
  {
    title: '보상 한도와 재지급 제한',
    detail: {
      slug: 'reward-limits',
      groups: [
        [
          {
            title: '일일 공통 한도',
            description: '좋아요 보상과 답변 채택 보상만 합산해 사용자당 500P 이하\n서울 시간 00:00부터 다음 날 00:00 전까지 지급된 원장 기준',
          },
          {
            title: '종류별 일일 한도',
            description: '좋아요 보상 1회, 답변 채택 보상 2회\n기본 금액이면 좋아요 100P + 채택 200P X 2= 500P',
          },
          {
            title: '30일 재지급 제한',
            description: '보상 종류별로 두 사용자의 조합을 기록\n양쪽 역할이 바뀌어도 같은 조합으로 봄\n답변은 질문 작성자↔채택 답변 작성자, 좋아요는 글 작성자↔보상에 사용된 좋아요 사용자에 적용.',
          },
          {
            title: '정보글 좋아요 요건',
            description: '작성자 본인의 좋아요는 금지.\n동일 조합으로 최근 30일 안에 보상에 쓰이지 않은 현재 좋아요 사용자 3명이 필요함\n조건 미충족 시 이후 좋아요가 추가될 때 재평가',
          },
          {
            title: '질문 채택 요건',
            description: '질문 작성자만 해당 질문의 공개 댓글을 채택할 수 있음\n자기 댓글 및 중복 채택은 금지\n보상 한도나 조합 제한에 걸려도 채택은 성립하며, 자동 적립은 없음',
          },
        ],
      ],
      notes: [
        {
          title: '가입 · 수락의 지급 제한',
          description: '가입은 사용자당 1회입니다. 가입 승인 · 팀원 모집 · 커뮤니티는 보상 시점에 수령자가 ACTIVE이고 유효한 이용제재가 없어야 합니다.\n커피챗은 수락자의 접근 권한과 요청 수신자 여부를 확인하며, 이 경로에는 별도 ACTIVE 보상 검사가 없습니다.',
        },
        {
          title: '수락 보상을 구분하는 기준',
          description: '이전 지급 내역과 이벤트 키를 함께 확인합니다. 같은 상대와 다시 요청해도 같은 수령자 기준으로 중복 지급하지 않습니다.\n커피챗과 팀원 모집은 요청 유형이 달라 각각 판정합니다.',
        },
      ],
    },
  },
  {
    title: '열람권 구매와 기프티콘 교환',
    detail: {
      slug: 'purchases-and-exchanges',
      summary: {
        title: '교환 접수와 처리 결과',
        description: '포인트는 주문 접수 시 차감됩니다.\n이후 발송 처리 상태는 주문 내역에서 확인합니다.\n발송 실패나 주문 처리 실패를 포인트 자동 환불로 연결하는 경로는 확인되지 않았습니다.',
      },
      groups: [
        [
          {
            title: '질문 열람권',
            points: '-100',
            description: '질문 게시판의 POINT_REQUIRED 글은 답변이 채택된 뒤 유료가 됩니다.\n채택 전에는 로그인 사용자가 포인트 없이 볼 수 있고 정보글에는 이 유료 정책이 적용되지 않습니다.\n유료 글은 질문 작성자, 채택된 답변 작성자, 이미 구매한 사용자에게 추가 차감 없이 열립니다.',
          },
          {
            title: '열람과 구매의 차이',
            description: '조회 API는 관리자에게 열람을 허용합니다. 별도 구매 API의 무차감 조건은 무료 글 · 작성자 · 채택 답변 작성자 · 기구매자이며 관리자 역할 자체를 검사하지 않습니다.\n클라이언트는 열람 상태가 GRANTED이면 구매 없이 보여주고, NEED_PURCHASE일 때 구매를 요청할 수 있습니다.',
          },
          {
            title: '기프티콘 · 상품 단가 X 수량',
            description: '판매 중인 상품과 수량 1~99개를 확인하고, 서버가 계산한 총액과 요청의 spendPoints가 일치해야 합니다\n주문에 수량 · 구매 당시 단가 · 총 차감 포인트를 저장합니다. 주문 저장과 포인트 차감은 한 트랜잭션에서 처리됩니다.',
          },
          {
            title: '기프티콘 수신 조건과 재시도',
            description: '수신 이메일을 생략하면 가입 이메일을 사용합니다. VERIFIED_PHONE 모드에서는 계정의 인증된 전화번호가 필요합니다. 같은 사용자와 clientRequestId로 동일 주문을 재시도하면 기존 주문을 반환합니다. 같은 키에 주문 내용이 달라지면 409 / 47901입니다.',
          },
        ],
      ],
    },
  },
  // Figma 초안에 제목만 있는 항목은 상세 화면이 추가될 때까지 목록에만 표시한다.
  { title: '포인트 내역과 주문 내역' },
  { title: '잔액 보호와 운영 기준' },
];
