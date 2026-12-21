-- cv_db V014 down: возврат к одному прогону на потребность. Выборочные прогоны и их пакеты
-- в схему без run_type не переносятся (история не ведётся, BF-14) - удаляются.
ALTER TABLE cv.match_batch DROP CONSTRAINT match_batch_run_fk;
DELETE FROM cv.match_batch WHERE run_type = 'manual';
DELETE FROM cv.match_run WHERE run_type = 'manual';
ALTER TABLE cv.match_batch DROP COLUMN run_type;
ALTER TABLE cv.match_run DROP CONSTRAINT match_run_need_type_pk;
ALTER TABLE cv.match_run DROP COLUMN run_type;
ALTER TABLE cv.match_run ADD CONSTRAINT match_run_pkey PRIMARY KEY (need_key);
ALTER TABLE cv.match_batch ADD FOREIGN KEY (need_key) REFERENCES cv.match_run (need_key)
    ON DELETE CASCADE;
DELETE FROM meta.schema_migration WHERE version = 'V014';
