# Lukarik

Веб-приложение для текстовых ролёвок один на один с ИИ. Вы создаёте мир и двух персонажей и пишете посты, модель отвечает за своего персонажа и за мир. Ответ приходит черновиком: его можно поправить или переписать, и только после «Сохранить» он становится каноном. Память сюжета хранится отдельно от переписки.

Next.js 16 (App Router), Postgres, обычный CSS. Без ORM и UI-библиотек. Вход по личной ссылке, без паролей.

## Запуск на своём компьютере

Нужен Node.js 20.9 или новее. Postgres и ключи моделей не обязательны.

```bash
npm ci
cp .env.example .env.local
```

В `.env.local` заполните `SESSION_SECRET` (любая строка от 16 символов) и `DATABASE_URL`. Если своего Postgres нет, поднимите встроенный. Он держит данные в `.pgdata` и сам напечатает нужный `DATABASE_URL`:

```bash
npm run dev:db
```

Дальше в другом терминале:

```bash
npm run migrate
npm run create-user -- Имя
npm run dev
```

`create-user` печатает личную ссылку. Всего пользователей может быть пять.

Ключ Gemini берётся в Google AI Studio и пишется в `GEMINI_API_KEY`. Второй провайдер можно оставить пустым. Чтобы попробовать интерфейс без ключа, запустите заглушку `npm run dev:model`, раскомментируйте `GEMINI_BASE_URL` и впишите в `GEMINI_API_KEY` любое слово. На Windows держите папку проекта недалеко от корня диска: встроенный Postgres не запускается, если путь почти достиг 260 символов.

## Проверки

```bash
npm run typecheck
npm test
npm run build && npm run test:e2e
```

Сквозные тесты сами поднимают приложение на порту 3101 с заглушкой моделей и отдельной базой `lukarik_test` рядом с вашей локальной. Настоящие ключи и рабочую базу они не трогают.

## Деплой на сервер

Сервис работает под systemd на `127.0.0.1:3100`, наружу его отдаёт Caddy с HTTPS.

1. Роль и база, отдельные от остальных на этом сервере:

   ```bash
   sudo -u postgres psql -v password='СЛОЖНЫЙ_ПАРОЛЬ' -f deploy/setup-db.sql
   ```

2. Пользователь и код:

   ```bash
   sudo useradd --system --create-home --home-dir /var/lib/lukarik --shell /usr/sbin/nologin lukarik
   sudo git clone https://github.com/burkenavladclaude/lukarik.git /opt/lukarik
   sudo cp /opt/lukarik/.env.example /opt/lukarik/.env.production
   sudo chown -R lukarik:lukarik /opt/lukarik
   sudo chmod 600 /opt/lukarik/.env.production
   ```

3. Заполните `/opt/lukarik/.env.production`. `SESSION_SECRET` создаёт `openssl rand -base64 32`, `ADMIN_TOKEN` создаёт `openssl rand -hex 24`, `APP_URL` это полный адрес с `https://`. Спецсимволы пароля в `DATABASE_URL` нужно кодировать как в URL.

4. Сборка и база. `NODE_ENV` при `npm ci` не задавайте, иначе не поставится TypeScript:

   ```bash
   cd /opt/lukarik
   sudo -u lukarik npm ci
   sudo -u lukarik npm run build
   sudo -u lukarik env NODE_ENV=production npm run migrate
   sudo -u lukarik env NODE_ENV=production npm run create-user -- Имя
   ```

5. Сервис и ежедневная копия базы:

   ```bash
   sudo cp deploy/lukarik.service deploy/lukarik-backup.service deploy/lukarik-backup.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now lukarik.service lukarik-backup.timer
   sudo systemctl start lukarik-backup.service && sudo ls -l /var/lib/lukarik-backup
   ```

6. Добавьте блок из `deploy/Caddyfile` в `/etc/caddy/Caddyfile`, замените домен и выполните `sudo systemctl reload caddy`. DNS должен указывать на сервер, порты 80 и 443 должны быть открыты и в системе, и в настройках сети облака.

Обновление: `sudo -u lukarik git pull`, затем шаг 4 без `create-user` и `sudo systemctl restart lukarik`.

Восстановление: `pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" файл.dump`.

Личная ссылка заменяет пароль: кто её знает, тот и вошёл. Чтобы отозвать ссылку и сохранить ролки, задайте пользователю новый токен. Команда напечатает его, новая ссылка будет `APP_URL/s/токен`:

```bash
sudo -u postgres psql lukarik -c "update users set token = replace(gen_random_uuid()::text, '-', '') where name = 'Имя' returning token"
```

## Как это устроено

| Где | Что |
| --- | --- |
| `lib/prompt.ts` | системный промпт, правила стиля и порядок блоков контекста |
| `lib/models.ts` | Gemini и OpenRouter, повтор, переход при отказе, журнал `calls` |
| `lib/generate.ts` | ответ в черновик, поворот, защита от двойной генерации |
| `lib/memory.ts`, `lib/state.ts` | память истории, резюме сцен и арок |
| `lib/limits.ts`, `lib/spend.ts` | лимиты, бюджет и экран расхода |
| `migrations/` | схема базы |

Решения, которые стоит знать:

- **Лимиты.** Дневные считаются на человека: `DAILY_POST_LIMIT`, `DAILY_TURN_LIMIT`, `DAILY_SUMMARY_LIMIT`. «Переписать» тоже расходует лимит. Если модель не ответила, попытка возвращается.
- **Бюджет.** `MONTHLY_BUDGET_USD` один на всех и считается с первого числа по таблице `calls`. Когда он исчерпан, новые ответы и резюме останавливаются. Начатый ответ дописывается, поэтому сумма может выйти чуть больше.
- **Расход.** Экран `APP_URL/spend/ADMIN_TOKEN`. Стоимость Gemini считается по токенам и ценам `GEMINI_PRICE_IN` и `GEMINI_PRICE_OUT`, OpenRouter сообщает её сам. По умолчанию стоит цена Gemini Flash с 1 января 2027: $1.50 и $7.50 за миллион токенов. Сменили модель, проверьте [цены](https://ai.google.dev/gemini-api/docs/pricing). Точный счёт всегда в кабинете Google. Память обновляется с уровнем размышлений LOW, остальное с обычным. Ответы можно удешевить через `GEMINI_REPLY_THINKING=LOW`. Скидку за кэш Gemini применяет сам, если начало запроса от 4096 токенов совпало с недавним, но не гарантирует её.
- **Обрыв связи.** Ответ дописывается на сервере, даже если телефон погас. Экран подхватит его сам.
- **Второй провайдер** включается, когда основной отказал по содержанию, и вручную в настройках ролки. Полный запрет Gemini (`PROHIBITED_CONTENT`) другим провайдером не обходится.
- **Тайные мотивы** своего персонажа видит только игрок, в модель они не уходят.
- **Память.** После каждого сохранённого ответа модель добавляет 1-3 записи, уточняет или закрывает старые. Резюме сцены пишется каждые 10 постов и при смене сцены. Когда закрытых сцен набирается 11, восемь старших сворачиваются в арку.
- **Приватность.** Тексты ролок уходят выбранному провайдеру модели. Ключ Gemini нужен с платным тарифом: на бесплатном запросы могут идти на улучшение продуктов Google, и их могут читать люди. По [условиям Gemini API](https://ai.google.dev/gemini-api/terms) и владельцу ключа, и пользователям приложения должно быть не меньше 18 лет, а приложению для людей из ЕЭЗ, Швейцарии и Великобритании нужен платный тариф.
