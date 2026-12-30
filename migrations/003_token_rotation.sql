-- Личную ссылку можно отозвать: смена users.token тянет за собой ролки и лимиты.
alter table stories drop constraint stories_user_token_fkey,
  add constraint stories_user_token_fkey foreign key (user_token) references users(token) on delete cascade on update cascade;
alter table limits drop constraint limits_user_token_fkey,
  add constraint limits_user_token_fkey foreign key (user_token) references users(token) on delete cascade on update cascade;
