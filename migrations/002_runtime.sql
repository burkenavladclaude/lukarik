-- Дополнения к схеме из ТЗ: без них не выполняются остальные его разделы.

-- Один персонаж на сторону.
create unique index characters_story_owner on characters (story_id, owner);

-- Порядок постов однозначен, черновик в сцене один.
create unique index posts_scene_position on posts (scene_id, position);
create unique index posts_one_draft on posts (scene_id) where status = 'draft';

create index stories_user on stories (user_token, updated_at desc);
create index scenes_story on scenes (story_id, created_at);
create index arcs_story on arcs (story_id, created_at);

-- Скрытая подсказка «Поворота», чтобы «Переписать» шло с тем же контекстом.
alter table posts add column hint text not null default '';

-- До какой позиции сцена уже пересказана и кто сейчас пишет ответ.
alter table scenes add column summarized_to int not null default 0;
alter table scenes add column gen_id uuid;
alter table scenes add column gen_until timestamptz;

-- Время, вид и стоимость вызова (раздел 14).
alter table calls add column kind text not null default 'reply';
alter table calls add column cost_usd numeric(12,6);
alter table calls add column created_at timestamptz not null default now();
create index calls_created on calls (created_at desc);

-- Лимит резюме считается на пользователя, лимит поворотов на ролку.
alter table limits add column summaries int not null default 0;
create table story_limits (
  story_id uuid not null references stories(id) on delete cascade,
  day date not null,
  turns int not null default 0,
  primary key (story_id, day)
);
