import { within } from "@testing-library/react";

/**
 * Помощник для кастомного dropdown (Pre.UX-21): все нативные селекты заменены
 * компонентом DropdownSelect (кнопка + список role="listbox" страницей).
 * Список раскрывается кликом по триггеру, опция выбирается кликом по role="option".
 */

/** userEvent.setup() ИЛИ сам модуль userEvent (статический API) — helper использует только click. */
type User = { click: (element: Element) => Promise<unknown> };

/** Раскрыть dropdown: клик по триггеру, вернуть элемент списка (role="listbox"). */
export async function openDropdown(user: User, trigger: HTMLElement): Promise<HTMLElement> {
  await user.click(trigger);
  const dd = trigger.closest(".dd");
  if (!dd) throw new Error("Элемент не внутри .dd (trigger передан не из DropdownSelect)");
  return within(dd as HTMLElement).getByRole("listbox");
}

/** Выбрать опцию dropdown: раскрыть и кликнуть по опции с заданным именем. */
export async function pickDropdown(user: User, trigger: HTMLElement, name: string | RegExp): Promise<void> {
  const list = await openDropdown(user, trigger);
  await user.click(within(list).getByRole("option", { name }));
}

/** Текущее значение dropdown — текст триггера (бывший select.value / displayValue). */
export function dropdownValue(trigger: HTMLElement): string {
  return trigger.querySelector(".dd-val")?.textContent ?? "";
}
