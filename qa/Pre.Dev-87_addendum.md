# Pre.Dev-87 — фиксы по замечаниям владельца с Гейта 3.5 от 07.12 (BF-12)

Дата: 07.12.2026. Ветка `pre-dev-72`. Эталоны `design/KON-166/167/168 variant_a.html`
не менялись (Pre.UX-22 — параллельно; во время работы сессию внешне переключали на
`pre-ux-22` с обновлёнными эталонами 64px — переключение отменено, автодифф снят на
эталонах ветки `pre-dev-72`, 56px-версия).

## Что изменено (frontend/src/styles.css)

1. **Шапка↔заголовок страницы (все экраны)**: `.content { padding: 0 24px 32px }` — эталон
   `main { padding: 0 24px 32px }` (верхний отступ 0). На всех страницах в `.content` есть
   `page-head`/`h1` (Потребности/Резюме/Сотрудники/Настройки — проверено), страницы без
   заголовка (вход/«Нет доступа») `.content` не используют.
2. **Резюме: единая карточка панели** (эталон KON-167 `.panel`): рамка/фон/тень/паддинг 14px
   перенесены на `.resume-panel { background, border 1px solid --border, border-radius 12px,
   box-shadow --contour, padding 14px }`; у `.resume-filters` и `.resume-panel > .semantic`
   собственные рамки/паддинги сняты (`border: 0 solid var(--border)`, `padding: 0`) —
   разделительная линия между фильтрами и сем-блоком устранена (зазор сем-строки 12px —
   эталон). `container-type: inline-size` сохранён (контейнерные запросы не тронуты).
3. **Настройки/LLM** (эталон KON-168, `panel padding 14px 16px`, `tablewrap margin-top 10px`,
   `grid2 margin-top 10px`, `h3 margin 0 / 15px`):
   - `.llm-settings .group-card > h3 { margin: 0; font-size: 15px; line-height: 1.16 }` —
     заголовки карточек вне `.group-card__head` («Словарь обезличивания», «Технологии…»,
     «Сопоставление кандидатов») — до этого дефолтный h3 16.38px с margin 16.38px давал
     зазоры 41.4px (карточка↔заголовок, эталон 25px от рамки до текста) и 33.9px
     (заголовок↔колонки);
   - `.lll… .needs-scroll { margin-top: 10px }` — зазор описание↔таблица провайдеров
     0px → **10px** (эталон `tablewrap margin-top 10px`);
   - `.llm-settings .dictionary / .match-settings { margin-top: 10px }` — описание↔колонки
     10px (эталон `grid2 margin-top 10px`).

## Проверка

- Эталонные замеры: `qa/predev87_proto_measure.mjs` (KON-168 llm: note→таблица 10px,
  панели 10px, h3 0px/15px, grid2 margin-top 10px, panel padding 14px 16px; KON-167:
  panel padding 14px, тень, зазор сем-строки 12px), `qa/predev87_struct.mjs`.
- Стенд пересобран (`docker compose … up -d --build web` для `:18080` и `:8080`),
  контрольные стендовые замеры: `qa/predev87_stand_measure.mjs` — note→таблица **10px**,
  карточка↔заголовок 25px (= эталонные 10 margin + 1 border + 14 padding), h3 15px/0,
  note→колонки **10px**.
- Машинный автодифф (эталоны KON-166/167/168 ↔ стенд, обе темы, 1280/1024/1920; спека
  `qa/preqa72_spec.mjs` дополнена ключами `main_pad` (main↔.content), `gcard_h3`
  (`[data-panel="llm"] .panel > h3` ↔ `.llm-settings .group-card > h3`), `llm_table`
  (`tablewrap` ↔ `.needs-scroll`, margin-top), `grid2`/panel — margin/полн. карточка;
  SKIP_RECT дополнен данными-зависимыми rect'ами) — **121 расхождение, все из ранее
  подтверждённых групп** (данные fake-стенда, нативные контролы, маппинг):
  `panel` (единая карточка) — **сошёлся полностью** (padding 14/radius/border/bg/shadow);
  `main_pad` — padding совпал; `gcard_h3`, `llm_table`, `grid2` — совпали.
  Реальных расхождений по затронутым областям — **0**.
- Линтер/тесты/сборка: `npm run lint` чисто; `npm test` **316/316**; `npm run build`
  → бандл стенда.
- Сборка стенда, зафиксированная для финального автодиффа: **`index-DY-G0QQU.js` /
  `index-CZpBfvsm.css`** (md5 = локальной сборке, отдаётся обоими стендами).

## Оставшиеся расхождения автодиффа (все — подтверждённые артефакты, не Pre.Dev-87)

- Данные fake-стенда: тон первого статуса/`pct`, ширина кнопки LLM (auto), высота списка
  LLM (число провайдеров), отсутствие ставок/кандидатов/тезисов/tone-классов, высота
  панели «Резюме» (подсказка недоступности РО, +34px), высота таблицы провайдеров
  (`llm_table` rect), перенос «Таймаут, с» на 1024 (короткие URL), 2-строчное имя файла.
- Нативные контролы: `date_input` (нативный date по решению Pre.Dev-68), `modal_file`
  (intrinsic file-input Chromium).
- Маппинг спеки: `ro_dd_*` (РО disabled → «Условие»), `menu_item` (состав меню не-bench
  строки), первый `rolchip` (эталонный чип `on`).
- Скриншоты: `qa/shots_predev87/` (пары эталон/стенд 1280, light/dark; полный набор —
  `qa/shots_qa_predev72/`).
