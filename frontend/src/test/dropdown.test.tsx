import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import DropdownSelect from "../components/DropdownSelect";

// Кастомный dropdown (Pre.UX-21, REW-89 — решение владельца, вариант А): вид и поведение
// по эталонам. aria: кнопка aria-haspopup="listbox"/aria-expanded; список role="listbox",
// опции role="option"/aria-selected. Клавиатура: ↑/↓ — фокус по опциям, Enter — выбор,
// Esc — закрыть (фокус на кнопке), Tab — закрыть; клик мимо — закрытие.
const OPTIONS = [
  { value: "a", label: "Первый" },
  { value: "b", label: "Второй" },
  { value: "c", label: "Третий" },
];

function setup(over: Partial<Parameters<typeof DropdownSelect>[0]> = {}) {
  const onChange = vi.fn();
  const { rerender } = render(
    <DropdownSelect
      value={over.value ?? "a"}
      onChange={(v) => {
        onChange(v);
        rerender(<DropdownSelect value={v} onChange={onChange} options={OPTIONS} ariaLabel="Тест" />);
      }}
      options={OPTIONS}
      ariaLabel="Тест"
      {...over}
    />,
  );
  return { onChange, trigger: screen.getByRole("button", { name: "Тест" }) };
}

describe("DropdownSelect (Pre.UX-21): aria и клавиатура", () => {
  it("закрыт по умолчанию; кнопка содержит значение и шеврон; aria-haspopup/expanded", () => {
    const { trigger } = setup();
    expect(trigger).toHaveAttribute("aria-haspopup", "listbox");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger.querySelector(".dd-val")?.textContent).toBe("Первый");
    expect(trigger.querySelector(".chev svg")).toBeInTheDocument();
  });

  it("клик открывает список страницей: role=listbox, опции role=option, выбранная aria-selected", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger);
    const list = screen.getByRole("listbox");
    expect(list).toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const opts = Array.from(list.querySelectorAll('[role="option"]'));
    expect(opts.map((o) => o.textContent)).toEqual(["Первый", "Второй", "Третий"]);
    expect(opts[0]).toHaveAttribute("aria-selected", "true");
    expect(opts[1]).toHaveAttribute("aria-selected", "false");
  });

  it("клик по опции выбирает значение, список закрывается, aria-expanded=false", async () => {
    const user = userEvent.setup();
    const { onChange, trigger } = setup({ value: "a" });
    await user.click(trigger);
    await user.click(screen.getByRole("option", { name: "Третий" }));
    expect(onChange).toHaveBeenCalledWith("c");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger.querySelector(".dd-val")?.textContent).toBe("Третий");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("Enter открывает список, ↑/↓ двигают фокус по опциям, Enter выбирает", async () => {
    const user = userEvent.setup();
    const { onChange, trigger } = setup({ value: "a" });
    trigger.focus();
    await user.keyboard("{Enter}");
    const opts = () => Array.from(screen.getByRole("listbox").querySelectorAll('[role="option"]'));
    expect(document.activeElement).toBe(opts()[0]); // фокус на выбранной опции
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(opts()[1]);
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(document.activeElement).toBe(opts()[0]); // циклически
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(opts()[2]);
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("c");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("Esc закрывает список и возвращает фокус на кнопку; Tab закрывает без выбора", async () => {
    const user = userEvent.setup();
    const { onChange, trigger } = setup({ value: "a" });
    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();

    await user.click(trigger);
    await user.keyboard("{ArrowDown}");
    await user.keyboard("{Tab}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("клик мимо закрывает список (как у кебаб-меню)", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("плейсхолдер: пустое значение — data-empty на кнопке, приглушённый текст; значение не опция списка", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <DropdownSelect value="" placeholder="Выберите статус" onChange={onChange} options={OPTIONS} ariaLabel="Тест" />,
    );
    const trigger = screen.getByRole("button", { name: "Тест" });
    expect(trigger).toHaveAttribute("data-empty", "true");
    expect(trigger.querySelector(".dd-val")?.textContent).toBe("Выберите статус");
    await user.click(trigger);
    const names = Array.from(screen.getByRole("listbox").querySelectorAll('[role="option"]')).map((o) => o.textContent);
    expect(names).not.toContain("Выберите статус");
    expect(names).toEqual(["Первый", "Второй", "Третий"]);
  });

  it("disabled: кнопка недоступна, список не открывается", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DropdownSelect value="a" onChange={onChange} options={OPTIONS} disabled ariaLabel="Тест" />);
    const trigger = screen.getByRole("button", { name: "Тест" });
    expect(trigger).toBeDisabled();
    await user.click(trigger);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
