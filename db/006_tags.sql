-- A message's files hang on its tag, so no two messages may share one, whoever wrote them.
create unique index chat_msg_tag on chat_msg(tag);
