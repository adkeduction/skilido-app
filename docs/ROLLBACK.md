# Rolling back a release

The server and website roll back without touching data: check out the earlier commit, `node hosting/build.mjs`, then deploy the function and the worker as in GO-LIVE.md.
Database changes only add, so the earlier code runs on the newer database. Back up first: `node hosting/backup.mts data/backups/<name>`.

To remove a change from the database as well (only when nothing uses it yet):

| Migration | Undo |
|---|---|
| 029_content_files | keep: it holds uploaded versions |
| 030_visit_proof | `alter table hq.visit drop column needs_proof;` |
| 031_signature | `update hq.letter set state='draft' where state='rejected'; alter table hq.letter drop column signature_id, drop column approved_stamp; drop table hq.signature;` then restore the old `letter_state_check` without `rejected` |

Each undo also removes its row from `hq.migration`.
