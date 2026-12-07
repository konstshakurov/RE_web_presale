# Pre.Dev-86 — верификация бэкенд-фикса: «добавление CV внешнего бэнча с РО даёт „Сервис временно недоступен“» (REW-88, BF-13)

Дата: 07.12.2026. QA-верификация коммита `212dc31` (fix(Pre.Dev-86): GROUP BY в
`dept_head_display`, `backend/app/cv/repo.py`). Ветка `pre-dev-72` содержит `212dc31`
(проверено `git branch --contains 212dc31`).

## 1. Свежесть стенда

- **Бэкенд**: оба API-контейнера содержат фикс — `docker exec <api> grep -n "GROUP BY" /srv/app/cv/repo.py` → строка 162 в `re_web_presale_qa-api-1` и `re_web_presale-api-1`. Пересборка API не требовалась.
- **Фронтенд**: `index.html` стендов `:8080`/`:18080` отдают **`index-H300Pt0M.js` / `index-B1MiMA2D.css`** — сборка HEAD `e77a79e` (md5 = локальной сборке, зафиксировано до проверки).

## 2. Регрессионный тест на настоящей БД

`backend/tests/unit/test_cv_dept_head_db.py` требует настоящую cv_db с миграциями
(`TEST_CV_DB_URL`, cv_rw; см. докстринг и backend/README.md). Запуск — отдельным
python-контейнером с монтированием репозитория (конфесту нужен соседний `src/`)
и сетью QA-стенда, БД — cv_db стенда (миграции V001–V013 применены):

```
docker run --rm -v "<repo>:/repo" -w /repo/backend \
  --network re_web_presale_qa_internal \
  -e TEST_CV_DB_URL="postgresql://cv_rw:<CV_RW_PASSWORD из qa/stand/.qa.env>@db:5432/cv_db" \
  python:3.12-slim sh -c "pip install -q -r requirements.txt -r requirements-dev.txt && python -m pytest tests/unit/test_cv_dept_head_db.py -v"
```

Результат:

```
tests/unit/test_cv_dept_head_db.py::test_active_dept_head_found PASSED
tests/unit/test_cv_dept_head_db.py::test_mixed_rows_active_wins PASSED
tests/unit/test_cv_dept_head_db.py::test_all_inactive_is_not_dept_head PASSED
tests/unit/test_cv_dept_head_db.py::test_display_name_falls_back_to_login PASSED
tests/unit/test_cv_dept_head_db.py::test_unknown_login PASSED
5 passed in 1.05s
```

## 3. Живое подтверждение на стенде (UI, :18080, qa-admin)

Данные: на QA-стенде список РО пуст (в cv.employee нет сотрудников с руководителем),
поэтому в cv_db вставлена тестовая строка-источник РО (`QATB86-1`, dept_head_login
`ro.qa86`, «Тестов РО Кью (QA-86)», active=true) — после прогона удалена.

Сценарий (UI, скрипт `qa/predev86_verify.mjs`, перехват ответов на
`POST /api/cv/employees/bench`, минимальный валидный docx `qa/make_predev86_cv.py`):

1. **Бенч С РО**: «Резюме» → «+ Добавить CV» → имя, РО = «Тестов РО Кью (QA-86)»
   (dropdown, скриншот `step2_ro_dropdown_open.png`), роль «1C», файл CV, «Сохранить».
2. **Смоук бенч БЕЗ РО**: та же форма без РО, роль «Bi», файл CV, «Сохранить».

Результаты (дамп `qa/predev86_api_dump.txt`):

| Проверка | С РО | Без РО |
|---|---|---|
| HTTP-статус POST /cv/employees/bench | **201** | **201** |
| Ошибка 500 | нет | нет |
| Текст «Сервис временно недоступен, повторите позже» на странице | **не появился** (0 вхождений) | **не появился** (0 вхождений) |
| Окно закрылось, кандидат появился в списке | да | да |
| РО сохранён | `ro.qa86` / «Тестов РО Кью (QA-86)» (в ответе API и в окне «Редактировать», `step5_edit_ro_shown.png`) | null («Без РО») |
| Основное CV | сохранено, id=11, extraction_status ok | id=12, extraction ok |

Ответ API (с РО): `{"employee_key":"bench-0ce5f779-…","full_name":"Тестовый Кандидат Кью (Pre.Dev-86, с РО)","status":"Внешн. бэнч","is_external_bench":true,"dept_head_login":"ro.qa86","dept_head_display_name":"Тестов РО Кью (QA-86)","roles":["1C"],"main_cv":{"id":11,"file_name":"predev86_cv_test.docx","extraction_status":"ok"}}`.

Скриншоты: `qa/predev86_shots/step2_ro_dropdown_open.png`, `step3_form_filled_with_ro.png`,
`step4_after_save_with_ro.png`, `step5_edit_ro_shown.png` (окно редактирования bench-кандидата:
РО = «Тестов РО Кью (QA-86)»), `step6_form_no_ro.png`, `step7_after_save_no_ro.png`.

## 4. Очистка после прогона

Тестовые bench-кандидаты удалены (файлы архивированы: триггер `cv.forbid_delete_current_main_cv`
запрещает удаление текущего main CV), строка-источник РО `QATB86-1` удалена.
Контроль: `SELECT count(*) … WHERE full_name LIKE 'Тестовый%Кандидат%' OR jira_key='QATB86-1'` → **0**.

## 5. Вердикт

**Pass.** До фикса воспроизведение: POST /cv/employees/bench с РО → SQL `dept_head_display`
без GROUP BY → GroupingError → 500 → «Сервис временно недоступен». После фикса `212dc31`
на живом стенде: 201, кандидат с РО создаётся и отображается (в т.ч. в окне редактирования),
CV сохраняется, смоук без РО не сломался, регрессионный тест 5/5 на настоящей cv_db.

## 6. Не проверено

- Отказ-кейсы формы (невалидный файл/превышение лимита) — вне скоупа верификации
  (покрыты юнит-тестами backend).
- Редактирование РО существующего bench (PUT) — тот же код `dept_head_display` покрыт
  тем же фиксом и регрессионным тестом; отдельный живой прогон не проводился.
- Прод-стенд: проверка выполнена на QA-стенде (fake-данные), как заведено в проекте.

Артефакты: `qa/predev86_verify.mjs`, `qa/predev86_cleanup.mjs`, `qa/make_predev86_cv.py`,
`qa/predev86_api_dump.txt`, `qa/predev86_shots/` (7 PNG), `qa/predev86_cv_test.docx`.
