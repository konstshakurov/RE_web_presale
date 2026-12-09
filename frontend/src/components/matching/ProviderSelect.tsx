import DropdownSelect from "../DropdownSelect";
import type { ProviderPublic } from "../../api/types";

interface Props {
  providers: ProviderPublic[];
  value: number | null;
  onChange: (id: number | null) => void;
  disabled?: boolean;
  /** Высота кнопки dropdown: 36px — семпоиск «Резюме» (эталон KON-167 Б-3), 34px — блок кандидатов (KON-166) */
  size?: "34" | "36";
}

// Выбор провайдера/модели для расчёта; одного провайдера выбирать не из чего - список не показываем.
// Селект переведён на кастомный dropdown (Pre.UX-21); ширина — по содержимому (эталон KON-167 Б-3).
export default function ProviderSelect({ providers, value, onChange, disabled, size = "34" }: Props) {
  if (providers.length < 2) return null;
  return (
    <div className="provider-select">
      <DropdownSelect
        ariaLabel="Модель"
        value={value === null ? "" : String(value)}
        disabled={disabled}
        size={size}
        options={[
          { value: "", label: "LLM по умолчанию" },
          ...providers.map((p) => ({
            value: String(p.id),
            label: `${p.name}${p.is_external ? " (внешняя, с обезличиванием)" : ""}`,
          })),
        ]}
        onChange={(v) => onChange(v === "" ? null : Number(v))}
      />
    </div>
  );
}
