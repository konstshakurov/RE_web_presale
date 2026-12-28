## Машинный автодифф «эталон variant_a.html (Pre.UX-26) ↔ реализация QA-стенд :18080»

- Реализация: ветка pre-dev-96, HEAD 07ca6eb (замечания Pre.QA-18 закрыты); сборка стенда: бандл на HEAD + фиксы, web+api контейнеры пересобраны 28.12.2026.
- Сверка: computed-стили по спеке каждого состояния, темы light/dark, ширина 1280. Допуск чисел <0.51px.
- Прямоугольники data-зависимых элементов не сравниваются (тексты стенда иные): полностью - card, pick_row, pick_row_first, pick_row_off, pick_row_off_name, pick_name, pick_role, pick_status, pick_ro, pick_empty, pick_tools, chip_nav, modal_h2, modal_meta, gaps_li, menu, kebab; только высота - modal, modal_head, modal_body, pick_list, runstatus, runstatus_busy, runstatus_err, runstatus_muted, pager, gaps, stamp, block_head, cand_prev, cand_skills.

## Тема light
### menu (eth_menu_light_1280.png | stand_menu_light_1280.png)
- **kebab** (eth: `.kebab` · stand: `.kebab`)
  - `background-color`: эталон = `rgba(0, 0, 0, 0)`, стенд = `rgb(238, 241, 245)`
  - `border-color`: эталон = `rgb(90, 106, 127)`, стенд = `rgb(30, 41, 59)`
- **menu** (eth: `.acts-menu` · stand: `.acts-menu`)
  - `height`: эталон = `116.672px`, стенд = `104.672px`
- **menu_item** (eth: `.acts-menu button[role="menuitem"]` · stand: `.acts-menu .menu__item`)
  - `width`: эталон = `148px`, стенд = `160px`
  - `ширина,px`: эталон = `148`, стенд = `160`
- **menu_item_manual** (eth: `.acts-menu button[role="menuitem"]:nth-child(3)` · stand: `.acts-menu .menu__item:nth-child(3)`)
  - `ширина,px`: эталон = `148`, стенд = `160`

### picker (eth_picker_light_1280.png | stand_picker_light_1280.png)
- **pick_row** (eth: `.pick-row` · stand: `.pick-row`)
  - `cursor`: эталон = `pointer`, стенд = `default`
- **pick_status** (eth: `.pick-row .status` · stand: `.pick-row .status`)
  - `color`: эталон = `rgb(18, 99, 63)`, стенд = `rgb(118, 74, 0)`
  - `background-color`: эталон = `rgb(220, 244, 231)`, стенд = `rgb(253, 239, 207)`
- **pick_cv** (eth: `.pick-cv` · stand: `.pick-cv`)
  - `ширина,px`: эталон = `120`, стенд = `110.5`
- **pick_nocv** (eth: `.pick-nocv` · stand: `.pick-nocv`)
  - `color`: эталон = `rgb(30, 41, 59)`, стенд = `rgb(143, 92, 16)`
- **pick_submit** (eth: `.modal__foot button.primary` · stand: `.modal__foot button.primary`)
  - `opacity`: эталон = `1`, стенд = `0.5`

### picker_empty (eth_picker_empty_light_1280.png | stand_picker_empty_light_1280.png)
- **pick_list** — не найден/невидим на стенде (eth sel: .pick-list)
- **pick_row** — не найден/невидим на стенде (eth sel: .pick-row)
- **pick_row_first** — не найден/невидим на стенде (eth sel: .pick-row:first-child)
- **pick_row_off** — не найден/невидим на стенде (eth sel: .pick-row.off)
- **pick_row_off_name** — не найден/невидим на стенде (eth sel: .pick-row.off .pick-name)
- **pick_name** — не найден/невидим на стенде (eth sel: .pick-name)
- **pick_role** — не найден/невидим на стенде (eth sel: .pick-role)
- **pick_status** — не найден/невидим на стенде (eth sel: .pick-row .status)
- **pick_ro** — не найден/невидим на стенде (eth sel: .pick-ro)
- **pick_cv** — не найден/невидим на стенде (eth sel: .pick-cv)
- **pick_nocv** — не найден/невидим на стенде (eth sel: .pick-nocv)
- **pick_note** — не найден/невидим на стенде (eth sel: .pick-note)
- **pick_submit** (eth: `.modal__foot button.primary` · stand: `.modal__foot button.primary`)
  - `opacity`: эталон = `1`, стенд = `0.5`
- **pick_empty** (eth: `.pick-empty` · stand: `.pick-empty`)
  - `height`: эталон = `143.781px`, стенд = `87.7812px`

### progress (eth_progress_light_1280.png | stand_progress_light_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **card** — нет на СТЕНДЕ (eth sel: .cand-card)
- **cand_name** — нет на СТЕНДЕ (eth sel: .cand-name)
- **cand_chip** — нет на СТЕНДЕ (eth sel: .cand-chip)
- **pct** — нет на СТЕНДЕ (eth sel: .cand-card .pct)
- **cand_skills** — нет на СТЕНДЕ (eth sel: .cand-skills)
- **cand_prev** — нет на СТЕНДЕ (eth sel: .cand-prev)
- **cand_prev_b** — нет на СТЕНДЕ (eth sel: .cand-prev b)
- **rationale** — нет на СТЕНДЕ (eth sel: .rationale)
- **gaps** — нет на СТЕНДЕ (eth sel: .gaps)
- **btn_assign** — нет на СТЕНДЕ (eth sel: .btn-assign)
- **btn_resume** — нет на СТЕНДЕ (eth sel: .btn-sec)
- **pager** (eth: `.pager` · stand: `.pager`)
  - `ширина,px`: эталон = `1232`, стенд = `1194`
- **pager_btn** (eth: `.pager button` · stand: `.pager button`)
  - `padding`: эталон = `6px 12px`, стенд = `0px 14px`
  - `высота,px`: эталон = `31.5`, стенд = `34`
  - `ширина,px`: эталон = `61.4`, стенд = `112.1`

### result (eth_result_light_1280.png | stand_result_light_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **cand_name** (eth: `.cand-name` · stand: `.cand-name`)
  - `высота,px`: эталон = `35.1`, стенд = `17.5`
- **cand_chip** (eth: `.cand-chip` · stand: `.cand-chip`)
  - `color`: эталон = `rgb(18, 99, 63)`, стенд = `rgb(79, 61, 143)`
  - `background-color`: эталон = `rgb(220, 244, 231)`, стенд = `rgb(236, 233, 251)`
  - `ширина,px`: эталон = `164.8`, стенд = `100.1`
- **pct** (eth: `.cand-card .pct` · stand: `.cand-card .pct`)
  - `background-color`: эталон = `rgb(201, 239, 220)`, стенд = `rgb(244, 199, 195)`
  - `color`: эталон = `rgb(11, 92, 62)`, стенд = `rgb(143, 29, 20)`
  - `ширина,px`: эталон = `43.4`, стенд = `41.8`
- **rationale** (eth: `.rationale` · stand: `.rationale`)
  - `white-space`: эталон = `normal`, стенд = `pre-wrap`
  - `высота,px`: эталон = `35.1`, стенд = `17.5`
  - `ширина,px`: эталон = `635.6`, стенд = `651.1`
- **gaps** (eth: `.gaps` · stand: `.gaps`)
  - `margin`: эталон = `0px`, стенд = `6px 0px 0px`
  - `ширина,px`: эталон = `635.6`, стенд = `651.1`
- **gaps_title** — не найден/невидим на стенде (eth sel: .gaps__title)
- **gaps_li** — не найден/невидим на стенде (eth sel: .gaps li)
- **btn_resume** (eth: `.btn-sec` · stand: `.cand-card .act`)
  - `white-space`: эталон = `nowrap`, стенд = `normal`
  - `ширина,px`: эталон = `86.4`, стенд = `70.9`
- **pager** (eth: `.pager` · stand: `.pager`)
  - `ширина,px`: эталон = `1232`, стенд = `1194`
- **pager_btn** (eth: `.pager button` · stand: `.pager button`)
  - `padding`: эталон = `6px 12px`, стенд = `0px 14px`
  - `высота,px`: эталон = `31.5`, стенд = `34`
  - `ширина,px`: эталон = `61.4`, стенд = `112.1`

### common (eth_common_light_1280.png | stand_common_light_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **cand_chip** (eth: `.cand-chip` · stand: `.cand-chip`)
  - `color`: эталон = `rgb(18, 99, 63)`, стенд = `rgb(79, 61, 143)`
  - `background-color`: эталон = `rgb(220, 244, 231)`, стенд = `rgb(236, 233, 251)`
  - `ширина,px`: эталон = `83.7`, стенд = `100.1`
- **pct** (eth: `.cand-card .pct` · stand: `.cand-card .pct`)
  - `background-color`: эталон = `rgb(201, 239, 220)`, стенд = `rgb(244, 199, 195)`
  - `color`: эталон = `rgb(11, 92, 62)`, стенд = `rgb(143, 29, 20)`
  - `ширина,px`: эталон = `43.5`, стенд = `41.8`
- **cand_prev** — нет на СТЕНДЕ (eth sel: .cand-prev)
- **cand_prev_b** — нет на СТЕНДЕ (eth sel: .cand-prev b)
- **rationale** — нет на СТЕНДЕ (eth sel: .rationale)
- **gaps** — нет на СТЕНДЕ (eth sel: .gaps)
- **btn_resume** (eth: `.btn-sec` · stand: `.cand-card .act`)
  - `white-space`: эталон = `nowrap`, стенд = `normal`
  - `ширина,px`: эталон = `86.4`, стенд = `70.9`
- **pager** (eth: `.pager` · stand: `.pager`)
  - `ширина,px`: эталон = `1232`, стенд = `1194`
- **pager_btn** (eth: `.pager button` · stand: `.pager button`)
  - `padding`: эталон = `6px 12px`, стенд = `0px 14px`
  - `высота,px`: эталон = `31.5`, стенд = `34`
  - `ширина,px`: эталон = `61.4`, стенд = `112.1`

### error (eth_error_light_1280.png | stand_error_light_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **runstatus_err** (eth: `.runstatus .error` · stand: `.runstatus .error`)
  - `color`: эталон = `rgb(30, 41, 59)`, стенд = `rgb(180, 35, 24)`
  - `ширина,px`: эталон = `586.7`, стенд = `947.4`
- **runstatus_btn_primary** (eth: `.runstatus .acts button.primary` · stand: `.runstatus .acts button.primary`)
  - `ширина,px`: эталон = `98.7`, стенд = `100.7`


## Тема dark
### menu (eth_menu_dark_1280.png | stand_menu_dark_1280.png)
- **kebab** (eth: `.kebab` · stand: `.kebab`)
  - `background-color`: эталон = `rgba(0, 0, 0, 0)`, стенд = `rgb(35, 44, 55)`
  - `border-color`: эталон = `rgb(154, 165, 177)`, стенд = `rgb(228, 231, 235)`
- **menu** (eth: `.acts-menu` · stand: `.acts-menu`)
  - `height`: эталон = `116.672px`, стенд = `104.672px`
- **menu_item** (eth: `.acts-menu button[role="menuitem"]` · stand: `.acts-menu .menu__item`)
  - `width`: эталон = `148px`, стенд = `160px`
  - `ширина,px`: эталон = `148`, стенд = `160`
- **menu_item_manual** (eth: `.acts-menu button[role="menuitem"]:nth-child(3)` · stand: `.acts-menu .menu__item:nth-child(3)`)
  - `ширина,px`: эталон = `148`, стенд = `160`

### picker (eth_picker_dark_1280.png | stand_picker_dark_1280.png)
- **pick_row** (eth: `.pick-row` · stand: `.pick-row`)
  - `cursor`: эталон = `pointer`, стенд = `default`
- **pick_cv** (eth: `.pick-cv` · stand: `.pick-cv`)
  - `ширина,px`: эталон = `120`, стенд = `110.5`
- **pick_nocv** (eth: `.pick-nocv` · stand: `.pick-nocv`)
  - `color`: эталон = `rgb(228, 231, 235)`, стенд = `rgb(245, 176, 65)`
- **pick_submit** (eth: `.modal__foot button.primary` · stand: `.modal__foot button.primary`)
  - `opacity`: эталон = `1`, стенд = `0.5`

### picker_empty (eth_picker_empty_dark_1280.png | stand_picker_empty_dark_1280.png)
- **pick_list** — не найден/невидим на стенде (eth sel: .pick-list)
- **pick_row** — не найден/невидим на стенде (eth sel: .pick-row)
- **pick_row_first** — не найден/невидим на стенде (eth sel: .pick-row:first-child)
- **pick_row_off** — не найден/невидим на стенде (eth sel: .pick-row.off)
- **pick_row_off_name** — не найден/невидим на стенде (eth sel: .pick-row.off .pick-name)
- **pick_name** — не найден/невидим на стенде (eth sel: .pick-name)
- **pick_role** — не найден/невидим на стенде (eth sel: .pick-role)
- **pick_status** — не найден/невидим на стенде (eth sel: .pick-row .status)
- **pick_ro** — не найден/невидим на стенде (eth sel: .pick-ro)
- **pick_cv** — не найден/невидим на стенде (eth sel: .pick-cv)
- **pick_nocv** — не найден/невидим на стенде (eth sel: .pick-nocv)
- **pick_note** — не найден/невидим на стенде (eth sel: .pick-note)
- **pick_submit** (eth: `.modal__foot button.primary` · stand: `.modal__foot button.primary`)
  - `opacity`: эталон = `1`, стенд = `0.5`
- **pick_empty** (eth: `.pick-empty` · stand: `.pick-empty`)
  - `height`: эталон = `143.781px`, стенд = `87.7812px`

### progress (eth_progress_dark_1280.png | stand_progress_dark_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **card** — нет на СТЕНДЕ (eth sel: .cand-card)
- **cand_name** — нет на СТЕНДЕ (eth sel: .cand-name)
- **cand_chip** — нет на СТЕНДЕ (eth sel: .cand-chip)
- **pct** — нет на СТЕНДЕ (eth sel: .cand-card .pct)
- **cand_skills** — нет на СТЕНДЕ (eth sel: .cand-skills)
- **cand_prev** — нет на СТЕНДЕ (eth sel: .cand-prev)
- **cand_prev_b** — нет на СТЕНДЕ (eth sel: .cand-prev b)
- **rationale** — нет на СТЕНДЕ (eth sel: .rationale)
- **gaps** — нет на СТЕНДЕ (eth sel: .gaps)
- **btn_assign** — нет на СТЕНДЕ (eth sel: .btn-assign)
- **btn_resume** — нет на СТЕНДЕ (eth sel: .btn-sec)
- **pager** (eth: `.pager` · stand: `.pager`)
  - `ширина,px`: эталон = `1232`, стенд = `1194`
- **pager_btn** (eth: `.pager button` · stand: `.pager button`)
  - `padding`: эталон = `6px 12px`, стенд = `0px 14px`
  - `высота,px`: эталон = `31.5`, стенд = `34`
  - `ширина,px`: эталон = `61.4`, стенд = `112.1`

### result (eth_result_dark_1280.png | stand_result_dark_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **cand_name** (eth: `.cand-name` · stand: `.cand-name`)
  - `высота,px`: эталон = `35.1`, стенд = `17.5`
- **cand_chip** (eth: `.cand-chip` · stand: `.cand-chip`)
  - `color`: эталон = `rgb(52, 195, 143)`, стенд = `rgb(199, 189, 242)`
  - `ширина,px`: эталон = `164.8`, стенд = `100.1`
- **pct** (eth: `.cand-card .pct` · stand: `.cand-card .pct`)
  - `background-color`: эталон = `rgb(201, 239, 220)`, стенд = `rgb(244, 199, 195)`
  - `color`: эталон = `rgb(11, 92, 62)`, стенд = `rgb(143, 29, 20)`
  - `ширина,px`: эталон = `43.4`, стенд = `41.8`
- **rationale** (eth: `.rationale` · stand: `.rationale`)
  - `white-space`: эталон = `normal`, стенд = `pre-wrap`
  - `высота,px`: эталон = `35.1`, стенд = `17.5`
  - `ширина,px`: эталон = `635.6`, стенд = `651.1`
- **gaps** (eth: `.gaps` · stand: `.gaps`)
  - `margin`: эталон = `0px`, стенд = `6px 0px 0px`
  - `ширина,px`: эталон = `635.6`, стенд = `651.1`
- **gaps_title** — не найден/невидим на стенде (eth sel: .gaps__title)
- **gaps_li** — не найден/невидим на стенде (eth sel: .gaps li)
- **btn_resume** (eth: `.btn-sec` · stand: `.cand-card .act`)
  - `white-space`: эталон = `nowrap`, стенд = `normal`
  - `ширина,px`: эталон = `86.4`, стенд = `70.9`
- **pager** (eth: `.pager` · stand: `.pager`)
  - `ширина,px`: эталон = `1232`, стенд = `1194`
- **pager_btn** (eth: `.pager button` · stand: `.pager button`)
  - `padding`: эталон = `6px 12px`, стенд = `0px 14px`
  - `высота,px`: эталон = `31.5`, стенд = `34`
  - `ширина,px`: эталон = `61.4`, стенд = `112.1`

### common (eth_common_dark_1280.png | stand_common_dark_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **cand_chip** (eth: `.cand-chip` · stand: `.cand-chip`)
  - `color`: эталон = `rgb(52, 195, 143)`, стенд = `rgb(199, 189, 242)`
  - `ширина,px`: эталон = `83.7`, стенд = `100.1`
- **pct** (eth: `.cand-card .pct` · stand: `.cand-card .pct`)
  - `background-color`: эталон = `rgb(201, 239, 220)`, стенд = `rgb(244, 199, 195)`
  - `color`: эталон = `rgb(11, 92, 62)`, стенд = `rgb(143, 29, 20)`
  - `ширина,px`: эталон = `43.5`, стенд = `41.8`
- **cand_prev** — нет на СТЕНДЕ (eth sel: .cand-prev)
- **cand_prev_b** — нет на СТЕНДЕ (eth sel: .cand-prev b)
- **rationale** — нет на СТЕНДЕ (eth sel: .rationale)
- **gaps** — нет на СТЕНДЕ (eth sel: .gaps)
- **btn_resume** (eth: `.btn-sec` · stand: `.cand-card .act`)
  - `white-space`: эталон = `nowrap`, стенд = `normal`
  - `ширина,px`: эталон = `86.4`, стенд = `70.9`
- **pager** (eth: `.pager` · stand: `.pager`)
  - `ширина,px`: эталон = `1232`, стенд = `1194`
- **pager_btn** (eth: `.pager button` · stand: `.pager button`)
  - `padding`: эталон = `6px 12px`, стенд = `0px 14px`
  - `высота,px`: эталон = `31.5`, стенд = `34`
  - `ширина,px`: эталон = `61.4`, стенд = `112.1`

### error (eth_error_dark_1280.png | stand_error_dark_1280.png)
- **block_head** — нет на СТЕНДЕ (eth sel: .candidates-block__head)
- **block_title** — нет на СТЕНДЕ (eth sel: .candidates-block__head .hint-label strong)
- **runseg** (eth: `.runseg` · stand: `.runseg`)
  - `height`: эталон = `34px`, стенд = `32px`
- **stamp** — нет на СТЕНДЕ (eth sel: .candidates-block__calc)
- **ctl_dd** — нет на СТЕНДЕ (eth sel: .candidates-block .dd-btn)
- **ctl_icon** — нет на СТЕНДЕ (eth sel: .candidates-block .btn-icon)
- **runstatus_err** (eth: `.runstatus .error` · stand: `.runstatus .error`)
  - `color`: эталон = `rgb(228, 231, 235)`, стенд = `rgb(255, 138, 128)`
  - `ширина,px`: эталон = `586.7`, стенд = `947.4`
- **runstatus_btn_primary** (eth: `.runstatus .acts button.primary` · stand: `.runstatus .acts button.primary`)
  - `ширина,px`: эталон = `98.7`, стенд = `100.7`


## Поведенческие проверки стенда (checks.md, критерии приёмки decision.md)
- [light] кебаб пункты: ROS | Правила | Вручную — третий «Вручную»: PASS
- [light] столбец «Кандидаты»: элементов управления 1 (эталон: 1, без третьей иконки): PASS
- [light] модалка: строк 21, уволенных в списке нет: PASS; чипы: Все 21, Выход новичка 2, Программа обучения 2, Внутренний проект 2, Свободен 4, Коммерческий проект 1, Ожидает подключения 1, Скоро освобождается 1, Недоступен для подключения 1, Декрет 1, Внешн. бэнч 6
- [light] чипа «Уволен» нет: PASS
- [light] без Основного CV: чекбокс disabled: PASS; подпись «Нет Основного CV — оценка невозможна»: PASS
- [light] 0 выбранных: «Сопоставить выбранных» disabled: PASS
- [light] пустой поиск: «По запросу «ззз» никто не найден / Проверьте написание или очистите поиск — полный список вернёт кнопка «Сбросить поиск»»
- [light] кнопка «Сбросить поиск» есть: PASS
- [light] выбрано: 2 — «Выбрано: N» = 2: PASS
- [light] после запуска активна вкладка «Вручную»: PASS
- [light] прогон завершён (status done): PASS (need ANALYTICS-1104)
- [light] штамп: «28.12.2026, 13:16, fake-qwen. Оценено 2 из 2. Результат устарел!» — без «Запустил»: PASS
- [light] строки сравнения: в общем прогоне: 41% / в общем прогоне: 38%
- [light] карточек 2, «Назначить» 1 (< карточек — у недопустимых скрыта): PASS; «Резюме» 2: PASS
- [light] ошибка запуска: «Не удалось запустить расчёт: Нет Основного CV с извлечённым текстом - оценка невозможна (FR-027): ANALYTICS-5006. Выбранные сотрудники не оц» — есть «Выбранные сотрудники не оценены»: PASS
- [light] пометка общего: Общий прогон не затронут: 7 канд. от 28.12.2026, 13:16 доступны на переключателе «Общий».
- [light] при ошибке карточки скрыты: PASS
- [light] кнопки ошибки: Повторить | Выбрать других сотрудников
- [light] Esc закрывает модалку: PASS
- [dark] кебаб пункты: ROS | Правила | Вручную — третий «Вручную»: PASS
- [dark] столбец «Кандидаты»: элементов управления 1 (эталон: 1, без третьей иконки): PASS
- [dark] модалка: строк 21, уволенных в списке нет: PASS; чипы: Все 21, Выход новичка 2, Программа обучения 2, Внутренний проект 2, Свободен 4, Коммерческий проект 1, Ожидает подключения 1, Скоро освобождается 1, Недоступен для подключения 1, Декрет 1, Внешн. бэнч 6
- [dark] чипа «Уволен» нет: PASS
- [dark] без Основного CV: чекбокс disabled: PASS; подпись «Нет Основного CV — оценка невозможна»: PASS
- [dark] 0 выбранных: «Сопоставить выбранных» disabled: PASS
- [dark] пустой поиск: «По запросу «ззз» никто не найден / Проверьте написание или очистите поиск — полный список вернёт кнопка «Сбросить поиск»»
- [dark] кнопка «Сбросить поиск» есть: PASS
- [dark] выбрано: 2 — «Выбрано: N» = 2: PASS
- [dark] после запуска активна вкладка «Вручную»: PASS
- [dark] прогон завершён (status done): PASS (need ANALYTICS-1104)
- [dark] штамп: «28.12.2026, 13:16, fake-qwen. Оценено 2 из 2. Результат устарел!» — без «Запустил»: PASS
- [dark] строки сравнения: в общем прогоне: 41% / в общем прогоне: 38%
- [dark] карточек 2, «Назначить» 1 (< карточек — у недопустимых скрыта): PASS; «Резюме» 2: PASS
- [dark] ошибка запуска: «Не удалось запустить расчёт: Нет Основного CV с извлечённым текстом - оценка невозможна (FR-027): ANALYTICS-5006. Выбранные сотрудники не оц» — есть «Выбранные сотрудники не оценены»: PASS
- [dark] пометка общего: Общий прогон не затронут: 7 канд. от 28.12.2026, 13:16 доступны на переключателе «Общий».
- [dark] при ошибке карточки скрыты: PASS
- [dark] кнопки ошибки: Повторить | Выбрать других сотрудников
- [dark] Esc закрывает модалку: PASS
