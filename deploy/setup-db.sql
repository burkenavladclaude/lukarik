-- Запуск от суперпользователя: sudo -u postgres psql -v password='СЛОЖНЫЙ_ПАРОЛЬ' -f deploy/setup-db.sql
-- Отдельная роль и отдельная база: к другим базам сервера у lukarik доступа нет.
create role lukarik login password :'password';
create database lukarik owner lukarik encoding 'UTF8' template template0;
revoke all on database lukarik from public;
