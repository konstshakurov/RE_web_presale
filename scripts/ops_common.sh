# Общие функции скриптов бэкапа и мониторинга (KON-49). Подключается через `source`.
# Секреты в скрипты не передаются: БД-команды идут через docker exec внутри контейнера db
# (локальный сокет), вебхук алертов и SMTP-пароль - из env (ALERT_WEBHOOK_URL, SMTP_PASSWORD[_FILE]), в логи не пишется.

OPS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Команда выполнения внутри контейнера db: строка, режется по пробелам.
DB_EXEC="${DB_EXEC:-docker exec -i ${DB_CONTAINER:-re_web_presale-db-1}}"
read -ra EXEC <<<"$DB_EXEC"

json_escape() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr '\n\r\t' '   '; }

# --- Статус бэкапов для вкладки «Бэкап» (BF-15, FR-055, ADR-013, Pre.DevOps-3) ---
# Каталог приложения, смонтированный в контейнер api (api читает backup_status.json).
APP_DIR="${APP_DIR:-/opt/re_web_presale/app}"

# write_backup_status KIND DATE TIME SIZE_BYTES STATUS: атомарно (tmp + rename) обновляет
# backup_status.json - {"daily":{date,time,size_bytes,status}, "monthly":{...}}. Обновляются
# ТОЛЬКО переданные поля: "-" или пустое - сохранить прежнее значение (offsite меняет только
# статус ночной цепочки, время/размер дампа остаются). KIND = daily | monthly; STATUS = ok |
# error. Ошибка записи - только журнал, бэкап это не останавливает. Нет каталога $APP_DIR -
# нет файла (допустимо: приложение покажет «нет данных», FR-055 AC 4).
write_backup_status() {
  local kind="$1" date_s="$2" time_s="$3" size="$4" status="$5"
  local dir="$APP_DIR" file="$APP_DIR/backup_status.json" tmp="$APP_DIR/.backup_status.tmp"
  if [ ! -d "$dir" ]; then log warn status_skipped "нет каталога $APP_DIR, статус не пишется"; return 0; fi
  if ! python3 -I - "$file" "$tmp" "$kind" "$date_s" "$time_s" "$size" "$status" <<'PY'
import json, os, sys
file, tmp, kind, date, time_s, size, status = sys.argv[1:8]
doc = {}
try:
    with open(file, encoding="utf-8") as fh:
        doc = json.load(fh)
except Exception:
    doc = {}
if not isinstance(doc, dict):
    doc = {}
row = doc[kind] if isinstance(doc.get(kind), dict) else {}
if date and date != "-":
    row["date"] = date
if time_s and time_s != "-":
    row["time"] = time_s
try:
    size_int = int(size)
except ValueError:
    size_int = None
if size_int is not None and size_int >= 0:
    row["size_bytes"] = size_int
if status in ("ok", "error"):
    row["status"] = status
if not row:
    sys.exit(0)
doc[kind] = row
with open(tmp, "w", encoding="utf-8") as fh:
    json.dump(doc, fh, ensure_ascii=False)
os.replace(tmp, file)
PY
  then log warn status_write_failed "backup_status.json не записан"; return 0; fi
  log info status_written "$kind=$status"
}

# log LEVEL EVENT [message] -> одна JSON-строка в stdout (NFR-006: без секретов)
log() {
  printf '{"ts":"%s","level":"%s","component":"%s","event":"%s","msg":"%s"}\n' \
    "$(date +%Y-%m-%dT%H:%M:%S%z)" "$1" "${COMPONENT:-ops}" "$2" "$(json_escape "${3:-}")"
}

# send_mail SUBJECT [ATTACH_FILE]: тело - stdin. Почта идёт через scripts/send_mail.py (SMTP_*,
# ALERT_EMAIL_TO из ops.env). Без SMTP_HOST ничего не отправляет. Возвращает 0 при успехе/не настроено.
send_mail() {
  [ -n "${SMTP_HOST:-}" ] || { cat >/dev/null; return 0; }
  local args=(--subject "$1")
  [ -n "${2:-}" ] && args+=(--attach "$2")
  python3 -I "$OPS_DIR/send_mail.py" "${args[@]}"
}

# alert MESSAGE: в лог + почта (SMTP_HOST) + вебхук/команда, если заданы. Сбой доставки не роняет скрипт.
alert() {
  local one
  one="$(printf '%s' "$1" | tr '\n\r' '  ')"
  log error alert "$1"
  if [ -n "${SMTP_HOST:-}" ]; then
    printf '%s\n\nХост: %s\nВремя: %s\nКомпонент: %s\n' "$1" "$(hostname)" "$(date +%Y-%m-%dT%H:%M:%S%z)" "${COMPONENT:-ops}" \
      | send_mail "[re_web_presale] ALERT: $one" >/dev/null \
      || log warn alert_delivery_failed "email"
  fi
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    curl -fsS -m 10 -X POST -H 'Content-Type: application/json' \
      -d "{\"text\":\"[re_web_presale] $(json_escape "$1")\"}" "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 \
      || log warn alert_delivery_failed "webhook"
  fi
  if [ -n "${ALERT_CMD:-}" ]; then
    printf '%s\n' "[re_web_presale] $1" | bash -c "$ALERT_CMD" >/dev/null 2>&1 \
      || log warn alert_delivery_failed "cmd"
  fi
  return 0
}
