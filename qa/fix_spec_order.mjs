// Восстановление наработок Pre.Dev-88/89/91 в спеке (файл был обнулён PowerShell-правкой):
// блок EMPLOYEES (KON-169) + CAL_KEYS после COMMON_STAND. База — HEAD-версия (chev/main_pad есть).
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync("qa/preqa72_spec.mjs", "utf8");
if (src.includes("EMPLOYEES_PROTO")) {
  console.log("EMPLOYEES уже есть");
  process.exit(0);
}
const block = `
// ===== Сотрудники (KON-169 ↔ EmployeesPage, Pre.Dev-89) =====
export const EMPLOYEES_PROTO = [
  ...COMMON_PROTO,
  P("panel", ".panel", ["padding", "borderRadius", "borderColor", "background", "boxShadow", "marginBottom"]),
  P("filters_gap", ".filters", ["gap", "alignItems", "flexWrap"]),
  P("flabel", ".field .flabel", ["fontSize", "color", "marginBottom", "lineHeight"]),
  P("search_input", ".field input[type=search]", ["height", "width", "fontSize", "padding", "borderRadius", "backgroundColor", "borderColor"]),
  P("ro_sel", ".field .dd-btn", ["height", "fontSize", "padding", "borderRadius", "backgroundColor", "borderColor", "justifyContent", "gap"]),
  P("ro_dd_list", ".field .dd-list", ["minWidth", "padding", "borderRadius", "background", "borderColor", "boxShadow"]),
  P("switchbox", ".switchbox", ["height", "alignItems"]),
  P("count_line", ".count-line", ["fontSize", "color", "margin", "gap", "lineHeight"]),
  P("cards", ".cards", ["gap", "gridTemplateColumns"]),
  P("card", ".card", ["padding", "borderRadius", "background", "borderColor", "boxShadow", "fontSize", "lineHeight", "gap"]),
  P("card_title", ".card__title", ["fontSize", "fontWeight", "lineHeight"]),
  P("emp_roles", ".emp-roles", ["fontSize", "color", "lineHeight", "whiteSpace"]),
  P("card_row_strong", ".card__row strong", ["fontWeight"]),
  P("card_desc", ".card__desc", ["color", "webkitLineClamp"]),
  P("card_actions", ".card__actions", ["flexWrap", "gap", "marginLeft"]),
  P("act", ".card__actions .act", ["fontSize", "padding", "color", "gap", "lineHeight"]),
];
export const EMPLOYEES_STAND = [
  ...COMMON_STAND,
  P("panel", ".panel", ["padding", "borderRadius", "borderColor", "background", "boxShadow", "marginBottom"]),
  P("filters_gap", ".filters", ["gap", "alignItems", "flexWrap"]),
  P("flabel", ".field .flabel", ["fontSize", "color", "marginBottom", "lineHeight"]),
  P("search_input", ".field input[type=search]", ["height", "width", "fontSize", "padding", "borderRadius", "backgroundColor", "borderColor"]),
  P("ro_sel", ".field .dd-btn", ["height", "fontSize", "padding", "borderRadius", "backgroundColor", "borderColor", "justifyContent", "gap"]),
  P("ro_dd_list", ".field .dd-list", ["minWidth", "padding", "borderRadius", "background", "borderColor", "boxShadow"]),
  P("switchbox", ".switchbox", ["height", "alignItems"]),
  P("count_line", ".count-line", ["fontSize", "color", "margin", "gap", "lineHeight"]),
  P("cards", ".cards", ["gap", "gridTemplateColumns"]),
  P("card", ".card", ["padding", "borderRadius", "background", "borderColor", "boxShadow", "fontSize", "lineHeight", "gap"]),
  P("card_title", ".card__title", ["fontSize", "fontWeight", "lineHeight"]),
  P("emp_roles", ".emp-roles", ["fontSize", "color", "lineHeight", "whiteSpace"]),
  P("card_row_strong", ".card__row strong", ["fontWeight"]),
  P("card_desc", ".card__desc", ["color", "webkitLineClamp"]),
  P("card_actions", ".card__actions", ["flexWrap", "gap", "marginLeft"]),
  P("act", ".card__actions .act", ["fontSize", "padding", "color", "gap", "lineHeight"]),
];

// ===== Popup-календарь дат Потребностей (Pre.Dev-88 ↔ KON-166 .cal-*) =====
export const CAL_KEYS = [
  P("fdates", ".f-dates", ["height", "padding", "gap", "borderRadius", "backgroundColor", "borderColor", "fontSize"]),
  P("cal_pop", ".cal-pop", ["width", "padding", "borderRadius", "background", "borderColor", "boxShadow"]),
  P("cal_title", ".cal-title", ["fontSize", "fontWeight"]),
  P("cal_nav", ".cal-nav", ["width", "height", "borderRadius", "color"]),
  P("cal_dow", ".cal-dow span", ["fontSize", "color", "height"]),
  P("cal_day", ".cal-grid button:not(.out)", ["height", "fontSize", "fontWeight", "borderRadius"]),
  P("cal_today", ".cal-grid button.today", ["color", "fontWeight"]),
  P("cal_sel", ".cal-grid button.sel", ["backgroundColor", "color", "fontWeight", "borderRadius"]),
];
`;
const anchor = "export const NEEDS_PROTO = [";
if (!src.includes(anchor)) { console.log("ANCHOR NOT FOUND"); process.exit(1); }
writeFileSync("qa/preqa72_spec.mjs", src.replace(anchor, block + "\n" + anchor));
console.log("EMPLOYEES + CAL вставлены");
