-- Undo of real-in.sql, for the first hour only: anything real entered since stays in hq_real, out of sight.
begin;
alter schema hq rename to hq_real;
alter schema hq_trial_20261230 rename to hq;
commit;
