import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { getPhoneStatus } from '../../api/profileApi';
import PopUp from '../../components/Pop-up';
import {
  useGifticonListQuery,
  useGifticonProductQuery,
  useGifticonPurchaseMutation,
} from '../../hooks/useGifticonQuery';
import { HeaderLayout } from '../../layouts/HeaderLayout';
import { MainHeader } from '../../layouts/headers/MainHeader';
import { useAuthStore } from '../../store/useAuthStore';
import { usePointStore } from '../../store/usePointStore';
import { shouldSkipLocalErrorUI } from '../../utils/getGlobalNetworkErrorType';
import { BottomBuy } from './components/BottomBuy';
import { PurchaseBottomSheet } from './components/PurchaseBottomSheet';
import { useGifticonErrorPopup } from './hooks/useGifticonErrorPopup';

const formatPoint = (value: number) => value.toLocaleString('ko-KR');

const PHONE_SETTINGS_PATH = '/me/settings/account/phone';

export const ShopDetailPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { productId } = useParams();

  const { user } = useAuthStore();
  const gifticonListQuery = useGifticonListQuery();
  const gifticonProductQuery = useGifticonProductQuery(productId);
  const { data: gifticonList, isLoading: isGifticonListLoading } = gifticonListQuery;
  const { data: gifticonProduct, isLoading: isProductLoading } = gifticonProductQuery;
  const { mutate: purchaseProduct, isPending: isPurchasePending } = useGifticonPurchaseMutation();
  const { errorPopup, showGifticonError, closeGifticonError } = useGifticonErrorPopup();
  const product = gifticonProduct;

  // 포인트는 ShopPage 진입 시 gifticonList API에서 전역 스토어에 동기화됩니다.
  const point = usePointStore((state) => state.point);
  const getPoint = usePointStore((state) => state.getPoint);
  
  // 구매 수량 및 구매 플로우 상태
  const [quantity, setQuantity] = useState(1);
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const [popUpConfig, setPopUpConfig] = useState<{ title: string; content: string } | null>(null);
  
  const [confirmPopUpConfig, setConfirmPopUpConfig] = useState<{
    title: string;
    content: string;
    rightButtonText: string;
  } | null>(null);
  const [isPhoneRequiredPopUpOpen, setIsPhoneRequiredPopUpOpen] = useState(false);
  const [isCheckingPhone, setIsCheckingPhone] = useState(false);
  const purchasePendingRef = useRef(false);
  const purchaseAttemptRef = useRef<{ key: string; clientRequestId: string } | null>(null);

  useEffect(() => {
    if (gifticonProductQuery.isError) {
      showGifticonError(gifticonProductQuery.error, 'detail');
      return;
    }
    if (gifticonListQuery.isError) {
      showGifticonError(gifticonListQuery.error, 'home');
    }
  }, [
    gifticonListQuery.error,
    gifticonListQuery.isError,
    gifticonProductQuery.error,
    gifticonProductQuery.isError,
    showGifticonError,
  ]);

  const isRetrying = gifticonProductQuery.isFetching || gifticonListQuery.isFetching;
  const retryFailedQueries = () => {
    if (isRetrying) return;
    closeGifticonError();
    // 정상 조회된 상품은 유지하고 실패한 조회만 재시도합니다. 구매 요청은 자동 재전송하지 않습니다.
    if (gifticonProductQuery.isError) void gifticonProductQuery.refetch();
    if (gifticonListQuery.isError) void gifticonListQuery.refetch();
  };

  if (isProductLoading || isGifticonListLoading || (isRetrying && !product && !errorPopup)) {
    return <PopUp isOpen={true} type='loading' />;
  }

  // 네트워크·서버 실패를 상품 부재로 단정하지 않고, 오류 원인은 팝업에서 안내합니다.
  if (!product) {
    return (
      <HeaderLayout headerSlot={<MainHeader title='기프티콘 샵' />}>
        <section className='flex flex-col px-[25px] py-[20px]'>
          <p className='text-m-14 text-[var(--ColorGray3,#646464)]'>{gifticonProductQuery.isError ? '상품 정보를 불러오지 못했습니다.' : '상품을 찾을 수 없습니다.'}</p>
        </section>
        {errorPopup && (
          <PopUp
            isOpen={true}
            type='error'
            title={errorPopup.title}
            content={errorPopup.content}
            buttonText='다시 시도'
            onClick={retryFailedQueries}
          />
        )}
      </HeaderLayout>
    );
  }

  const requiredPoint = product.point * quantity;
  const isInsufficientPoint = point < requiredPoint;

  const openPurchaseSheet = () => {
    setIsPurchasing(true);
    setIsSheetOpen(true);
  };

  const closePurchaseSheet = () => {
    setIsSheetOpen(false);
    // 바텀 시트가 내려가면 기본 상태로 복귀
    setIsPurchasing(false);
  };

  const handleBuyClick = () => {
    if (!product.active) return;
    if (!isPurchasing) {
      openPurchaseSheet();
      return;
    }
    // 구매중 상태에서 재클릭 시 구매 확인 팝업
    setConfirmPopUpConfig({
      title: '구매를 진행하시겠습니까?',
      content: '* 사용 시 포인트가 차감됩니다',
      rightButtonText: '네, 구매하겠습니다',
    });
  };

  // 상품 구매 함수
  const handleConfirmPurchase = async () => {
    if (!user || !product) return;
    // mutation 상태가 렌더링되기 전 같은 tick에서 발생하는 연속 구매 요청도 차단합니다.
    if (purchasePendingRef.current || isPurchasePending) return;

    const totalRequiredPoint = product.point * quantity;
    const currentPoint = getPoint();

    // 포인트가 부족하면 구매 진행 중단 (최신 포인트 기준)
    if (currentPoint < totalRequiredPoint) {
      setConfirmPopUpConfig(null);
      setPopUpConfig({
        title: '포인트가 부족해서 구매할 수 없어요',
        content: '다양한 활동으로 포인트를 채워보세요!',
      });
      return;
    }

    // 전화번호 인증 확인 중에도 구매 버튼 재클릭을 막기 위해 요청 전 단계부터 잠급니다.
    purchasePendingRef.current = true;
    setIsCheckingPhone(true);

    // 기프티콘 교환권은 인증된 전화번호로 문자 발송되므로, 미인증 사용자는 구매 요청 전에 막습니다.
    // 다른 화면에서 인증을 마치고 돌아온 경우를 반영하기 위해 캐시가 아닌 최신 인증 상태를 조회합니다.
    // 쿼리 키·응답 형태는 마이페이지 PhoneSettingsPage와 같게 맞춰 캐시를 공유합니다.
    let isPhoneVerified: boolean;
    try {
      const phoneStatus = await queryClient.fetchQuery({
        queryKey: ['phoneStatus', user.id],
        queryFn: getPhoneStatus,
        staleTime: 0,
        retry: false,
      });
      isPhoneVerified = phoneStatus.data.phoneVerified;
    } catch (error) {
      purchasePendingRef.current = false;
      setIsCheckingPhone(false);
      setConfirmPopUpConfig(null);
      // 오프라인·서버 장애처럼 전역에서 안내하는 오류는 중복 팝업을 띄우지 않습니다.
      if (!shouldSkipLocalErrorUI(error, navigator.onLine)) {
        setPopUpConfig({
          title: '전화번호 인증 정보를 확인하지 못했습니다',
          content: '잠시 후 다시 시도해 주세요.',
        });
      }
      return;
    }
    setIsCheckingPhone(false);

    if (!isPhoneVerified) {
      purchasePendingRef.current = false;
      setConfirmPopUpConfig(null);
      setIsPhoneRequiredPopUpOpen(true);
      return;
    }

    const recipientEmail = gifticonList?.email || undefined;
    const purchaseKey = `${product.id}:${quantity}:${totalRequiredPoint}:${recipientEmail ?? ''}`;
    if (purchaseAttemptRef.current?.key !== purchaseKey) {
      purchaseAttemptRef.current = {
        key: purchaseKey,
        clientRequestId: crypto.randomUUID(),
      };
    }

    // 응답 유실 후 재시도에도 같은 ID를 사용해야 서버가 중복 포인트 차감을 막을 수 있습니다.
    const clientRequestId = purchaseAttemptRef.current.clientRequestId;

    // 서버로 구매 요청 전송
    purchaseProduct({
      productId: product.id,
      quantity: quantity,
      spendPoints: totalRequiredPoint,
      clientRequestId,
      recipientEmail,
      giftMessage: null,
    }, {
      onSuccess: () => {
        purchaseAttemptRef.current = null;
        setConfirmPopUpConfig(null);
        setIsSheetOpen(false);
        setIsPurchasing(false);
        // 성공 시 ShopPage로 이동 (useGifticonPurchaseMutation 내부에서 포인트 차감 및 쿼리 무효화 처리됨)
        navigate('/shop', { state: { purchaseSuccess: true } });
      },
      onError: (error) => {
        setConfirmPopUpConfig(null);
        showGifticonError(error, 'purchase');
        // 서버 검증 실패 시 클라이언트의 포인트가 오래된 값일 수 있어 최신 잔액을 다시 받습니다.
        void gifticonListQuery.refetch();
      },
      onSettled: () => {
        purchasePendingRef.current = false;
      },
    });
  };

  const handleDecrease = () => {
    // 수량은 최소 1 유지
    setQuantity((prev) => Math.max(1, prev - 1));
  };

  const handleIncrease = () => {
    const nextQuantity = quantity + 1;
    const nextRequiredPoint = product.point * nextQuantity;
    // 잔여 포인트가 0 아래로 내려가는 경우 증가 불가
    if (point - nextRequiredPoint < 0) {
      return;
    }
    setQuantity(nextQuantity);
  };

  return (
    <HeaderLayout headerSlot={<MainHeader title='기프티콘 샵' />}>
      {(gifticonProductQuery.isError || gifticonListQuery.isError) && (
        <div role='alert' className='px-[25px] py-[15px] text-m-14'>
          <p>상품 또는 구매 정보를 불러오지 못했습니다.</p>
          <button type='button' disabled={isRetrying} onClick={retryFailedQueries} className='mt-[10px] disabled:opacity-50'>
            {isRetrying ? '불러오는 중' : '다시 시도'}
          </button>
        </div>
      )}
      <section className='flex flex-col flex-1 min-h-0 pb-[80px] bg-[var(--Color_Gray_B,#FCFCFC)]'>
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            className='w-full aspect-square object-cover'
          />
        ) : (
          <div className='w-full aspect-square bg-[var(--ColorGray1,#ECECEC)]' />
        )}

        <div className='flex flex-col gap-[10px] px-[25px] py-[25px]'>
          <div className='flex flex-col'>
            <span className='text-m-12 text-[var(--ColorGray2,#A1A1A1)]'>{product.company}</span>
            <span className='text-m-20 text-[var(--ColorBlack,#202023)]'>{product.name}</span>
          </div>
          <span className='text-[24px] font-bold leading-[normal] text-[var(--ColorMain,#00C56C)]'>
            {formatPoint(product.point)} Point
          </span>
          {!product.active && (
            <span className='text-m-14 text-gray-650'>현재 판매가 종료된 상품입니다.</span>
          )}
        </div>

        <div className='flex flex-col gap-[10px] px-[25px] py-[15px] flex-1'>
          <span className='text-r-12 text-[var(--ColorGray2,#A1A1A1)]'>
            - 구매일로부터 교환권 지급까지 평균 3일 정도 소요될 수 있습니다.
          </span>
          <span className='text-r-12 text-[var(--ColorGray2,#A1A1A1)]'>
            - 교환권은 인증된 전화번호로 문자 발송됩니다.
          </span>
          <span className='text-r-12 text-[var(--ColorGray2,#A1A1A1)]'>
            - 구매 불가 시 포인트가 환불되며 알림으로 안내됩니다.
          </span>
        </div>
      </section>
      <BottomBuy
        onClick={handleBuyClick}
        // 첫 클릭으로 구매 정보를 확인할 수 있게 하고, 바텀시트가 열린 뒤 부족한 경우에만 구매를 막습니다.
        disabled={!product.active || (isPurchasing && isInsufficientPoint)}
      />
      <PurchaseBottomSheet
        isOpen={isSheetOpen}
        onClose={closePurchaseSheet}
        quantity={quantity}
        onDecrease={handleDecrease}
        onIncrease={handleIncrease}
        myPoint={point}
        requiredPoint={product.point}
        bottomOffset='100px'
      />
      {confirmPopUpConfig && (
        <PopUp
          isOpen={true}
          type='info'
          title={confirmPopUpConfig.title}
          content={confirmPopUpConfig.content}
          rightButtonText={confirmPopUpConfig.rightButtonText}
          onLeftClick={() => setConfirmPopUpConfig(null)}
          onRightClick={() => void handleConfirmPurchase()}
          isActionPending={isPurchasePending || isCheckingPhone}
        />
      )}
      {isPhoneRequiredPopUpOpen && (
        <PopUp
          isOpen={true}
          type='info'
          title='전화번호 인증이 필요합니다'
          content={'기프티콘은 인증된 전화번호로 발송됩니다.\n전화번호를 인증한 뒤 다시 구매해 주세요.'}
          leftButtonText='구매취소'
          rightButtonText='인증하기'
          onLeftClick={() => setIsPhoneRequiredPopUpOpen(false)}
          // 인증 화면은 완료 후 이전 화면으로 돌아가므로, 인증을 마치면 이 상품 상세로 복귀합니다.
          onRightClick={() => navigate(PHONE_SETTINGS_PATH)}
        />
      )}
      {popUpConfig && (
        <PopUp
          isOpen={true}
          type='confirm'
          title={popUpConfig.title}
          content={popUpConfig.content}
          onClick={() => setPopUpConfig(null)}
        />
      )}
      {errorPopup && (
        <PopUp
          isOpen={true}
          type='error'
          title={errorPopup.title}
          content={errorPopup.content}
          onClick={closeGifticonError}
        />
      )}
    </HeaderLayout>
  );
};
