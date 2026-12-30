#!/usr/bin/env bash
# Ежедневный дамп базы lukarik. Хранит 30 последних дней.
set -euo pipefail
umask 077

dir="${BACKUP_DIR:-/var/lib/lukarik-backup}"
file="$dir/lukarik-$(date +%F).dump"

# Сначала во временный файл: оборванный дамп не займёт место хорошего.
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" --file="$file.part"
pg_restore --list "$file.part" > /dev/null
mv "$file.part" "$file"
find "$dir" -maxdepth 1 -name 'lukarik-*.dump' -mtime +30 -delete
echo "Готово: $file"
