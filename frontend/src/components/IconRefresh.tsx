// Иконка обновления для иконка-кнопок 71x34 (KON-166 раунд 7): «Обновить», «Сопоставить», «Пересчитать»
export default function IconRefresh({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13.6 8A5.6 5.6 0 1 1 11.9 4" />
      <path d="M13.6 2.6v3h-3" />
    </svg>
  );
}
