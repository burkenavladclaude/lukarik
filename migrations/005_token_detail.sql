-- Из чего сложилась цена: сколько входа пришло из кэша и сколько выхода ушло на размышления.
alter table calls add column tokens_cached int;
alter table calls add column tokens_thought int;
