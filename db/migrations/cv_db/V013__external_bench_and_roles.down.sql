-- Откат cv_db V013 (BF-13). Порядок обратный V013.
-- Ограничение: ключи bench-<uuid> снова запрещаются - если есть кандидаты бэнча (is_external_bench = true),
-- откат завершится ошибкой ограничения employee_key_chk. Кандидатов нужно сначала удалить (FR-045);
-- существующие сотрудники (is_external_bench = false) откату не мешают.
DROP INDEX cv.employee_role_role_idx;
DROP TABLE cv.employee_role;
DROP TABLE cv.role; -- identity-последовательность role_id_seq уходит с таблицей
DROP INDEX cv.employee_bench_idx;
ALTER TABLE cv.employee DROP CONSTRAINT employee_bench_status_chk;
ALTER TABLE cv.employee DROP CONSTRAINT employee_bench_assignable_chk;
ALTER TABLE cv.employee DROP CONSTRAINT employee_key_chk;
ALTER TABLE cv.employee ADD CONSTRAINT employee_key_chk CHECK (jira_key ~ '^[A-Z][A-Z0-9_]*-[0-9]+$');
ALTER TABLE cv.employee DROP COLUMN is_external_bench;
DELETE FROM meta.schema_migration WHERE version = 'V013';
