-- Email history and delivery: what each message was, what Brevo says happened to it, and HR's instructions for an interview.
alter table mail add column if not exists kind text;
alter table mail add column if not exists letter_id uuid;
alter table mail add column if not exists school_id uuid;
alter table mail add column if not exists attachment_name text;
alter table mail add column if not exists message_id text;
alter table mail add column if not exists sent_at timestamptz;
-- delivery: deferred, soft_bounce, delivered, opened, clicked, hard_bounce, blocked, invalid, spam or error, as Brevo reports it
alter table mail add column if not exists delivery text;
alter table mail add column if not exists delivery_at timestamptz;
alter table mail add column if not exists delivery_note text;
alter table mail add column if not exists retry_of uuid;
alter table mail add column if not exists retried_at timestamptz;
create index if not exists mail_message on mail(message_id) where message_id is not null;
create index if not exists mail_invoice on mail(invoice_id);
create index if not exists mail_candidate on mail(candidate_id);
alter table hire_interview add column if not exists instructions text not null default '';
