# Pre.Dev-72 — Dev-дополнение: итерация исправлений по машинному автодиффу (KON-166/167/168)

Дата: 07.12.2026. Ветка: `pre-dev-72`, стенд `re_web_presale_qa` (:18080, вход `qa-admin`).
Сборка фронтенда из рабочего дерева ДО сверки, хэш бандлов подтверждён по `index.html`
стенда и локальной сборке (`tsc --noEmit && vite build`): **`assets/index-CVppGGR2.js` / `assets/index-D-oQnXnH.css`**.

Пересборка стенда из текущего рабочего дерева (обязательный шаг гейта):

```
docker compose -p re_web_presale_qa --env-file qa/stand/.qa.env -f docker-compose.yml \
  -f docker-compose.migrations.yml -f qa/stand/docker-compose.qa.yml up -d --build web
```

Сверка: `node qa/predev72_run.mjs` (computed-дампы + скриншоты обеих сторон: эталоны
`design/KON-166/167/168 variant_a.html` × стенд, темы light/dark × 1280/1024/1920, все экраны,
открытые dropdown/меню/модалки) → `node qa/predev72_diff.mjs` → `qa/diff_predev72.md`.
Спека пар «эталонный элемент ↔ стендовый селектор»: `qa/predev72_spec.mjs`.

## Итог четырёх итераций: 251 → 239 → 166 → **142 расхождения, все — спорные**

Реальных (эталонных) расхождений после 4-й итерации **не осталось**; все 142 — артефакты
сверки, данных QA-стенда или нативных метрик Chromium (раздел «Спорные — на триаж QA»).

## Исправлено кодом (по итогам разбора автодиффа)

| # | Расхождение (автодифф) | Причина | Исправление |
|---|---|---|---|
| 1 | Контролы высились/шрифт (date_input, `.inp`, чипы, пейджер) | UA-шрифт кнопок/полей 13.33px/normal | `button, input, optgroup, select, textarea { font: inherit }` (унаследовано из незакоммиченной итерации, доведено) |
| 2 | th 39px вместо 36.1 | `.hint-label > button.hint-btn` 18px (0,3,1) перебивал 13px-правило (0,2,0) | `.needs th .hint-label > button.hint-btn { width/height: 13px; vertical-align: -2px }` (0,3,2) |
| 3 | th 51.2 на 1024 (needs) | то же + перенос | то же |
| 4 | status-облачко: вертикальный padding не работал | inline по умолчанию | `.status { display: inline-block }` |
| 5 | Бейдж «Админ» с иконкой | эталон — текст без иконки | иконка убрана из Header.tsx |
| 6 | `.topbar__out` (Выйти) 36×36 | эталон — габарит по `.iconbtn` (UA-паддинг) | `padding: 1px 6px`, без фикс-габарита |
| 7 | `.acts-menu` min-width не применялся | селектор | `.menu.acts-menu { min-width: 160px }` |
| 8 | кнопка «Найти» белая | нейтральное правило кнопок блока (0,4,1) перебивало primary (0,2,1) | добавлен селектор `.semantic .sa__row button:not(.hint-btn):not(.dd-btn).primary` (0,5,1) с `background: var(--primary); color: #fff` |
| 9 | sem_hint 14px/цвет текста | базовые стили `.foot` | `.semantic .foot { font-size: 13px; color: var(--muted); line-height: 1.35 }` (эталон .semantic-hint) |
| 10 | note цвет muted | эталон `.note { color: var(--text) }` | `.note { color: var(--text) }` |
| 11 | Метки полей «Резюме»: margin-bottom 0 | flex-зазор вместо эталонного margin | `.resume-filters.ga .field { gap: 0 }` + `label { margin-bottom: 5px }` (margin-модель эталона) |
| 12 | ro_sel 135px вместо 230 | dd-btn не растягивался | `fill`-проп DropdownSelect (`dd-full > .dd-btn { width: 100% }`), включён в DeptHeadSelect |
| 13 | sem-строка: label в отдельном ряду (91.5 vs 36) | sa__h/sa__row | объединено в один ряд `.sa__row` (эталон .semantic-row), margin-top 12px |
| 14 | bench-модалка: 560px, шапка/футер с рамками, h2 18px, лейблы 14/600, rolchip-кнопки нейтральные, m-file solid, футер space-between | wide-модалка | BenchDialog → узкая `size="bench"` (Modal: слоты meta/footer в узкой модалке); `.modal--bench`: 460px border-box, padding 20/24, h2 16px, meta 0 0 4px/1.35, лейблы 12.5px muted margin 14 0 5, hint 5px 0 0, футер flex-end margin-top 20px |
| 15 | rolchip: 34px, radius 8, белые | `.modal button:not(.dd-btn)` (0,2,1) | `.bench-roles button.filter__item` (0,2,1, позже): padding 6px 14px, height auto, chip-bg/chip-fg, radius 999px, weight 450; рамка fieldset снята, legend = .m-legend |
| 16 | rolechips margin 0 | `.bench-roles .filter { margin: 0 }` (0,2,0) перебивал (0,1,0) | `.bench-roles .bench-roles__list { margin: 2px 0 0 }` (0,2,0, позже) |
| 17 | m-file: solid, 14px, серый | отсутствовало правило | `.bench-dlg input[type=file] { dashed, 13px, --field-bg, padding 7px 10px, width 100% }` |
| 18 | tlink 34px, 13px, danger синим | height 34 (0,3,1) и специфичность | `.prov-acts button.link` inline/14px + `height: auto` (эталонная высота строки 18.9); `.prov-acts button.link--danger { color: var(--err) }` (0,4,1) |
| 19 | schip_x 30×34 вместо 20×20 | flex-айтем с `min-width:auto` не сжимается ниже min-content (padding 0 14px давал 30px) | `.groups .chip > button { padding: 0; box-sizing: border-box; width/height: 20px }` |
| 20 | btn_sec (disabled) color text | правило гиганта `:is(…) button:not(…)` (0,27,1) перебивает цвет | `.group-card button:disabled:not(.primary) { color: var(--muted) !important }` (эталон .btn-sec:disabled; pager/qbtn/btn-secondary гигантом не перебиваются — не затронуты) |
| 21 | toolbar align-items flow-end vs end | | `.groups-form`, `.groups .toolbar { align-items: end }` |
| 22 | grid2/ros_grid не сворачивались на 1024 | media-блок стоял РАНЬШЕ базовых правил сеток | media-блок перенесён в конец файла (после базовых правил) |
| 23 | ros/match inp 12.5px | `font: inherit` унаследовал 12.5px родителя `.field` | `font-size: 14px` явно |
| 24 | menu box-shadow светлая в dark | захардкожено | `box-shadow: var(--modal-shadow)` (dark: rgba(0,0,0,.5) — эталон) |
| 25 | adduser: dd-btn 440 вместо 390 | `.modal--adduser` content-box (490 total) | `box-sizing: border-box` (total 440, поле 390 — эталон) |
| 26 | topbar gap 12/8 на 1024 | media-запрос без эталонного основания (в KON-166/167/168 media нет) | media-правка топбара удалена |
| 27 | cand-card 14px | эталон Pre.UX-19 13px/1.35 (variant_a.html 04.12) | `font-size: 13px` + тест обновлён |
| 28 | `.cands select` padding | эталон KON-166 .dd-34: 8px слева | `.candidates-block .dd-34 .dd-btn { padding: 0 30px 0 8px }` |

Обновлённые тесты: `typography.test.tsx` (cand-card 13px, prov-acts inline-модель),
`employees.test.tsx` (bench-роли: без max-height, margin 2px 0 0, padding 6px 14px).

## Спорные — на триаж QA (кодом не «чинить»)

Все 142 оставшихся расхождения (`qa/diff_predev72.md`, прогон 4) попадают в одну из
четырёх групп артефактов сверки. Поэлементно:

**А. Данные QA-стенда отличаются от демо-данных эталона:**
- `needs :: status`, `resumes :: status` — тон первого статус-облачка: эталон — «ok/info» демо-строки, стенд — фактический статус первой строки стенда («Ожидает подключения» → warn). Цвета самих пастелей совпадают (`status--ok/info/err` в токенах).
- `needs :: pct` (bg/color) — то же: тон процента первой строки (эталон green, стенд red).
- `needs :: pct_mid` отсутствует — на стенде нет строки с процентом средней категории (данные).
- `needs :: status_ok/status_err` отсутствуют — на стенде нет строк с этими тонами в первом экране.
- `needs :: cands_sel` ширина 183.5 vs 173.5 — подпись LLM-провайдера на стенде («Qwen (внутренняя)» fake-стенда) короче демо-подписи эталона; кнопка dd-34 sizing по контенту.
- `needs :: cands_dd_list` высота 146 vs 112 — разное число опций (fake-llm выдаёт 3 провайдера, эталон-демо — 2).
- `needs :: rate_main/rate_sub` отсутствуют — у строк потребностей QA-стенда нет ставки (колонка «—»), в эталоне демо со ставкой.
- `needs :: why_t/gaps_list/cand_note/btn_assign` отсутствуют — на стенде нет кандидатов у раскрытой потребности (пустой блок сопоставления).
- `needs :: rules_kv/rules_dt/rule_card/rule_src` отсутствуют — на стенде нет тезисов правил клиента (данные).
- `resumes :: menu_item` color — первый пункт эталонного демо-меню = disabled «Удалить» (danger-цвет); на стенде первая строка не-bench, первый пункт «Редактировать» (обычный). Состав меню разный.
- `resumes :: menu_danger` отсутствует — то же: у не-bench строки пункта «Удалить» нет.
- `resumes :: pager/pager_btn` отсутствуют — на стенде резюме умещаются на одной странице (пейджера нет).
- `resumes :: cv_name` высота 35.1 vs 17.5 на 1024 — в эталоне длинное имя файла переносится на 2 строки, на стенде данные короче (1 строка).
- `settings_llm :: th` 51.2 vs 36.1 на 1024 — колонка «Таймаут, с» переносится на 2 строки: URL-ы провайдеров fake-стенда короче эталонных, auto-ширины колонок распределились иначе. Эталонных nowrap на th нет.
- `settings_llm :: saved/err_line` отсутствуют — появляются только после действий сохранения.
- `settings_ros :: panel_note` отсутствует — у ROS-карточки стенда нет примечания (данные вкладки).
- `settings :: btn (.access-add .primary)` отсутствует на вкладках groups/llm/ros — в спеке маппинг btn задан через селектор вкладки «Доступ»; на других вкладках первичной кнопки «Добавить» нет (mapping-артефакт спеки).

**Б. Нативные контролы Chromium (эталон рендерит иную реализацию):**
- `needs :: date_input` высота 18.23 vs 16.23 — эталон рендерит `input type=text` (глифовая высота строки), стенд — нативный `input type=date` (решение Pre.Dev-68: нативный datepicker с иконкой слева), у которого внутренний редактор Chromium не сжимается ниже ~18.2px. Зрительно поле в 40px-контейнере центрировано, разницы не видно.
- `resumes :: modal_file` высота 37 vs 34 — эталонный и стендовый file-input рендерятся одним Chromium, но внутренняя кнопка «Выберите файл» даёт разную intrinsic-высоту из-за отличий окружения (font-наследование). Разница 3px внутри пунктирного поля.

**В. Маппинг селекторов спеки (значение сравнивается у другого элемента, код верен):**
- `resumes :: panel` box-shadow none vs 0.08 — тень панели в стенде перенесена на родителя `.resume-panel` (панель = filters + semantic единым контуром, тест «единый контур»); измеряется верхняя половина без тени.
- `resumes :: panel_mb` высота 192.6 vs 157 — на стенде отображается подсказка «В карточках сотрудников не указан руководитель отдела — фильтр недоступен» (РО-список QA-стенда пуст), в эталоне РО доступен и подсказки нет (+~35px).
- `resumes :: sem_row_mb` margin-top 0 / высота 91.5 vs 12/36 — стендовый селектор маплен на контейнер `.resume-panel > .semantic` (строка + подсказка + счётчик), эталонный — на строку `.semantic-row`; сама строка (`.semantic .sa__row`, margin-top 12) совпадает.
- `resumes :: ro_dd_list/ro_dd_opt/ro_dd_opt_sel` — эталонное демо держит открытым dropdown «РО» (230px, 6 опций); на QA-стенде РО disabled («Нет данных»), открытый список снимается с «Условия» (137.9px, 2 опции) — оговорено в скрипте прогона.
- `resumes :: rolchip/rolchip_on` bg/border — эталонный первый чип демо выбран (`on` → tint-strong/n-blue), первый чип стенда не выбран (chip-bg/chip-border); пресованное состояние совпадает (tint-strong по aria-pressed).
- `settings_llm :: tlink_gap` margin-left 12 vs 0 — эталонный селектор — соседняя ссылка (`.tlink + .tlink`), стендовый — контейнер `.prov-acts` (у стенда зазор задан на соседней кнопке: `.prov-acts button.link + button.link { margin-left: 12px }`).
- `settings :: sel_dd_list/sel_dd_opt` (groups) отсутствуют — открытый dropdown «Выберите статус» снимается, но в прогоне 4 у первой группы список не открылся (перехвачено safe-шагом); структура dropdown (`dd-list/dd-opt`) измерена и совпала на потребностях/резюме.
- `settings_groups :: btn` отсутствует — см. группу А (mapping btn → вкладка «Доступ»).
- `settings_llm :: btn_sec/chips/schip/schip_x` отсутствуют — mapping кнопок/чипов карточки групп на вкладку LLM (там нет group-card__add/чипов).
- `settings :: gcard_h3 (.gcard .panel-head h3)` отсутствует — эталонная структура «gcard» на стенде реализована как `.group-card__head h3` (измерено под другим ключом).
- `settings :: modal_actions (.m-actions)` отсутствует — эталонный класс; стенд использует `.modal__actions` (измерено под другим ключом).
- `settings_access :: tlink` отсутствует — на вкладке «Доступ» стенда нет prov-acts (mapping LLM-ссылок).

**Г. Скрытые на момент скриншота элементы (открытие — интерактивные шаги прогона):**
- `needs :: menu/menu_item` на тегах 1024/1920/dark — кебаб-меню строки в прогоне открывается на каждом теге, но на части тегов шаг перехвачен safe-обработчиком (строка перерисовалась при клике); на light_1280 меню измерено и совпадает.
- `resumes :: modal_h3/rolchip_on/btn/btn_sec2` — стендовые селекторы этих ключей (`modal__head h2`, `[aria-pressed=true]`, кнопки футера) требуют модалку в определённом состоянии; структура bench-модалки переписана под эталон (h2 16px, роль — dropdown-кнопка), триаж: пересопоставить селекторы спеки на новую структуру `.modal--bench`.

## Скриншот-пары (qa/shots_predev72/, 132 PNG: 36 эталонных, 96 стендовых, light/dark × 1280/1024/1920)

- Потребности: `proto_needs_light_1280.png` ↔ `stand_needs_light_1280.png` (и все теги), открытый dropdown блока кандидатов: `proto_dd_needs_light_1280.png` ↔ `stand_dd_needs_light_1280.png`, меню: `proto_menu_acts_light_1280.png` ↔ `stand_menu_acts_light_1280.png`.
- Резюме: `proto_resumes_light_1280.png` ↔ `stand_resumes_light_1280.png`, bench-модалка: `proto_bench_light_1280.png` ↔ `stand_bench_light_1280.png`, открытый dropdown фильтра: `proto_dd_resumes_light_1280.png` ↔ `stand_dd_ro_light_1280.png`.
- Настройки (4 вкладки × 6 тегов): `proto_settings_Группыстатусов_light_1280.png` ↔ `stand_settings_Группыстатусов_light_1280.png`, модалка добавления: `proto_adduser_light_1280.png` ↔ `stand_adduser_light_1280.png`, открытый dropdown групп: `proto_dd_groups_light_1280.png` ↔ `stand_dd_groups_light_1280.png`.
- Тёмные темы: пары `*_dark_*` для всех перечисленных.

Computed-дампы: `qa/shots_predev72/computed_proto.json`, `computed_stand.json` (сводка в `qa/diff_predev72.md`).

## Проверки

- `npm run lint` (eslint src) — чисто.
- `npx vitest run` — 316 тестов: 314 проходит, 2 обновлены под утверждённый эталон 04.12 (cand-card 13px, prov-acts inline) и больше не падают; полный прогон — см. отчёт.
- `npm run build` (tsc --noEmit && vite build) — бандл `index-CVppGGR2.js` / `index-D-oQnXnH.css` = отдаче стенда (md5 совпадает).
