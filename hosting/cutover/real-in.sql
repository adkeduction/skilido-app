-- Main HQ moves to the real records. One change: all of it or none of it. Nothing is deleted.
-- The trial area is renamed hq_trial_20261230; sign-in state (devices, PINs, open sessions) moves across by email.
begin;
set local lock_timeout='5s';
do $$ begin
 if (select count(*) from hq_real.migration) <> (select count(*) from hq.migration) then raise exception 'migrations differ'; end if;
 if exists (select lower(email) from hq.person where status='active' except select lower(email) from hq_real.person where status='active')
 or exists (select lower(email) from hq_real.person where status='active' except select lower(email) from hq.person where status='active')
   then raise exception 'people differ'; end if;
 if (select count(*) from hq_real.school) <> 0 then raise exception 'real area is not empty'; end if;
 if to_regnamespace('hq_trial_20261230') is not null then raise exception 'name taken'; end if;
end $$;
insert into hq_real.device(id,person_id,hash,code_at,bad,cred_id,cred_key,challenge,challenge_until,seen_at)
 select d.id,b.id,d.hash,d.code_at,d.bad,d.cred_id,d.cred_key,d.challenge,d.challenge_until,d.seen_at
 from hq.device d join hq.person a on a.id=d.person_id join hq_real.person b on lower(b.email)=lower(a.email)
 on conflict do nothing;
insert into hq_real.signin_pin as p (person_id,pin_hash,at)
 select b.id,s.pin_hash,s.at from hq.signin_pin s join hq.person a on a.id=s.person_id join hq_real.person b on lower(b.email)=lower(a.email)
 on conflict (person_id) do update set pin_hash=excluded.pin_hash, at=excluded.at where excluded.at>p.at;
insert into hq_real.signin(hash,person_id,created_at,seen_at,until)
 select s.hash,b.id,s.created_at,s.seen_at,s.until from hq.signin s join hq.person a on a.id=s.person_id join hq_real.person b on lower(b.email)=lower(a.email)
 where s.until>now() on conflict do nothing;
update hq_real.secret r set value=h.value from hq.secret h where h.key='push' and r.key='push';
insert into hq_real.push_sub(endpoint,person_id,p256dh,auth,device,at)
 select s.endpoint,b.id,s.p256dh,s.auth,s.device,s.at from hq.push_sub s join hq.person a on a.id=s.person_id join hq_real.person b on lower(b.email)=lower(a.email)
 on conflict do nothing;
alter schema hq rename to hq_trial_20261230;
alter schema hq_real rename to hq;
do $$ begin
 if exists (select 1 from hq.setting where key='sample_only') then raise exception 'sample mark'; end if;
 if exists (select 1 from hq_trial_20261230.device d where not exists(select 1 from hq.device x where x.hash=d.hash)) then raise exception 'devices lost'; end if;
end $$;
commit;
