export const EmailDeliveryHint = ({ id }: { id?: string }) => (
    <p id={id} className="break-keep pl-[2px] text-r-12 leading-[150%] tracking-[-0.24px] text-gray-750">
        <span aria-hidden="true">*</span>
        메일이 보이지 않으면 스팸메일함도 확인해 주세요.
    </p>
);
