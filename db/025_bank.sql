-- the salary slip names the bank; only the last four digits of the account are kept, as before
alter table person_private add column bank_name text;
