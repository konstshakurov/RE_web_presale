-- cv_db V013: кандидаты внешнего бэнча и справочник ролей (BF-13, Pre.Dev-61).
-- Источники: ADR-012 (is_external_bench - признак на общей таблице cv.employee, не значение статуса),
-- FR-042 (кандидат - ручная запись без Jira), FR-043 (роли), FR-044 (фильтр), FR-045 (удаление),
-- FR-046 (редактирование), FR-047 (сопоставление), DD-002; схема - блок «Архитектурное решение» cv_db README.
-- 1) cv.employee.is_external_bench - единственный источник истины; status = 'Внешн. бэнч' - константа
--    отображения (NOT NULL колонки и существующий рендер пилюли сохраняются, логика по статусу не строится).
-- 2) Ключ кандидата - синтетический bench-<uuid4> (нижний регистр): employee_key_chk расширяется вторым
--    паттерном; namespace вне формата Jira-ключей, поэтому синхронизация (FR-028, upsert по ключам из
--    ANALYTICS) bench-строки не трогает - спецобработка в sync не нужна.
-- 3) cv.role - справочник 13 ролей (состав фиксирован владельцем, FR-043/DD-002 v1.1); удаление значений
--    не предусмотрено, только is_active = false. Сид идемпотентный.
-- 4) cv.employee_role - связь сотрудник/кандидат <-> роль (M:N); при удалении кандидата (FR-045) связи
--    уходят каскадом, из справочника роль не удаляется (RESTRICT).
-- Существующие строки не меняются: у всех is_external_bench = false (DEFAULT); статус 'Внешн. бэнч' у
-- сотрудников из Jira не встречается (это не статус workflow БП-8, ADR-012), инварианты им не противоречат.
ALTER TABLE cv.employee ADD COLUMN is_external_bench boolean NOT NULL DEFAULT false;
-- CHECK ключа расширяется, а не заменяется (ADR-012): формат Jira-ключей остаётся без изменений
ALTER TABLE cv.employee DROP CONSTRAINT employee_key_chk;
ALTER TABLE cv.employee ADD CONSTRAINT employee_key_chk CHECK (
    jira_key ~ '^[A-Z][A-Z0-9_]*-[0-9]+$' OR jira_key ~ '^bench-[0-9a-f-]{36}$');
-- инварианты признака (ADR-012): статус - только отображаемое значение, кандидат не назначается на потребность
ALTER TABLE cv.employee ADD CONSTRAINT employee_bench_status_chk
    CHECK (is_external_bench = (status = 'Внешн. бэнч'));
ALTER TABLE cv.employee ADD CONSTRAINT employee_bench_assignable_chk
    CHECK (NOT is_external_bench OR NOT assignable);
-- фасет фильтра «Внешн. бэнч» (FR-044) - отдельный от OR-группы статусов; область сопоставления (FR-047)
CREATE INDEX employee_bench_idx ON cv.employee (is_external_bench) WHERE is_external_bench;

-- Справочник ролей (FR-043, DD-002): 13 утверждённых значений, идемпотентный сид
CREATE TABLE cv.role (
    id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name      text    NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    CONSTRAINT role_name_uq UNIQUE (name)
);

INSERT INTO cv.role (name) VALUES
    ('СА/БА'), ('СА'), ('БА'), ('Data'), ('Product'), ('PM'), ('DWH'),
    ('1C'), ('Bitrix'), ('RPA'), ('Тех пис'), ('Bi'), ('Другая')
ON CONFLICT (name) DO NOTHING;

-- Роли сотрудника и кандидата (FR-043): 0..N ролей, без ролей строка в UI не отображается
CREATE TABLE cv.employee_role (
    employee_key text    NOT NULL REFERENCES cv.employee (jira_key) ON DELETE CASCADE,
    role_id      integer NOT NULL REFERENCES cv.role (id) ON DELETE RESTRICT,
    PRIMARY KEY (employee_key, role_id)
);
CREATE INDEX employee_role_role_idx ON cv.employee_role (role_id);

-- права cv_rw: на таблицы действует V004 (грант целиком + default privileges), последовательность - отдельно
GRANT SELECT, INSERT, UPDATE, DELETE ON cv.role, cv.employee_role TO cv_rw;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA cv TO cv_rw;
INSERT INTO meta.schema_migration (version) VALUES ('V013');
