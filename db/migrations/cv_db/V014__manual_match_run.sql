-- cv_db V014: второй (выборочный) прогон сопоставления на потребность (BF-14, FR-048-FR-050).
-- Выборочный прогон по явному списку сотрудников хранится отдельно от общего: на потребность
-- один общий и один последний выборочный прогон (история не ведётся - новый выборочный
-- ЗАМЕНЯЕТ прежний, общий не трогается никогда).
-- 1) cv.match_run.run_type ('common' | 'manual') и уникальность по паре (need_key, run_type)
--    вместо одного need_key: два параллельных прогона на потребность.
-- 2) cv.match_batch.run_type: FK перецеплен на пару (need_key, run_type), иначе FK по одному
--    need_key не survived бы пару (нет уникальности по одному need_key). Пакеты фильтруются
--    по типу вместе с прогоном.
-- Существующие строки - общие прогоны: до V014 прогон на потребность был один (backfill 'common').
ALTER TABLE cv.match_batch DROP CONSTRAINT match_batch_need_key_fkey;

ALTER TABLE cv.match_run ADD COLUMN run_type text NOT NULL DEFAULT 'common';
-- backfill: у всех прежних прогонов один тип - общий
UPDATE cv.match_run SET run_type = 'common';
ALTER TABLE cv.match_run ADD CONSTRAINT match_run_type_chk CHECK (run_type IN ('common', 'manual'));
ALTER TABLE cv.match_run DROP CONSTRAINT match_run_pkey;
ALTER TABLE cv.match_run ADD CONSTRAINT match_run_need_type_pk PRIMARY KEY (need_key, run_type);

ALTER TABLE cv.match_batch ADD COLUMN run_type text NOT NULL DEFAULT 'common';
UPDATE cv.match_batch SET run_type = 'common';
ALTER TABLE cv.match_batch ADD CONSTRAINT match_batch_type_chk CHECK (run_type IN ('common', 'manual'));
ALTER TABLE cv.match_batch ADD CONSTRAINT match_batch_run_fk FOREIGN KEY (need_key, run_type)
    REFERENCES cv.match_run (need_key, run_type) ON DELETE CASCADE;

INSERT INTO meta.schema_migration (version) VALUES ('V014');
