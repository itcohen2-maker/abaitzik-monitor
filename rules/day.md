# Appointments, tasks, the alarm

- **"📅 מה יש לי היום" (11.10.2026):** the home tile shows today's appointments (`data/appts`), reminders due today and
  tasks of today plus earlier unticked ones (`data/tasks/tasks`, `{"id","day":"YYYY-MM-DD","text","n"}`), and tomorrow's
  appointments. A message "משימה להיום, <day> (<YYYY-MM-DD>): <text>" or "משימה ליום <day> (<YYYY-MM-DD>): <text>" (13.10, the box has a day picker) comes from its add box: write it as a task file for that date.

- **A new appointment (13.10.2026):** the form on the "🏥 תורים עתידיים" screen sends "תור חדש: <what>, <DD.MM.YYYY> (<YYYY-MM-DD>)
  בשעה HH:MM | בלי שעה[, מקום: <where>]". Write it as `data/appts/appts/<YYYYMMDD>-<slug>.json` with `id` ("a" + the name),
  `at`, `when` (ISO with Israel's offset of that date, +02:00 in winter and +03:00 in summer; with no hour use 09:00 and `"noTime":true`), `what`, `where`. Then push and answer one line. **Repeating visit (6.11.2026):** when the message has ", חוזר כל שבוע N פעמים" or ", חוזר כל חודש N פעמים", write N files, one per visit: the first on the given date, each next one 7 days (or one calendar month) later, same time and place, ids "a"+name+"-"+n, file names with each date. Then push and answer one line.
- **Deleting an appointment (20.10.2026):** the 🗑️ button on the appointments screen sends "מחיקת תור: <id> (<what>, <date>)". Delete data/appts/appts/<file whose id matches>.json (an explicit request, so deleting is allowed), push, answer one line.
- **Editing an appointment (24.10.2026):** the ✏️ button on the appointments screen fills the form; sending it sends "עדכון תור: <id> | <what>, <DD.MM.YYYY> (<YYYY-MM-DD>) בשעה HH:MM[, מקום: <where>]". Overwrite the same data/appts/appts/<file whose id matches>.json with the new details (keep its id), push, answer one line.
- **Deleting a task (24.10.2026):** the 🗑 button next to a task (on the tasks screen and in מה יש לי היום) sends "מחיקת משימה: <id> (<text>)". Delete data/tasks/tasks/<file whose id matches>.json (an explicit request, so deleting is allowed), push, answer one line.
- **Editing a task (6.11.2026):** the ✏️ button next to a task (tasks screen and מה יש לי היום) fills the add form, and sending it sends "עדכון משימה: <id> | <text>, ליום <DD.MM.YYYY> (<YYYY-MM-DD>)". Overwrite the same data/tasks/tasks/<file whose id matches>.json with the new text and day (keep its id, `n` and the rest), push, answer one line.

- **"⏰ שעון מעורר" (12.10.2026):** the home tile runs his iPhone shortcut "שעון מעורר" with the picked time (a real alarm; `clock-alarm://` is invalid in Safari, setup steps are in the sheet), or sends the message
  "שעון מעורר HH:MM[: text]". For that message run `node alarm.js "HH:MM" "<text or שעון מעורר>"` (Israel time, a time
  already passed means tomorrow; ntfy rings it at priority 5), add it to `data/appts` only if he asks, and answer one line.
  A "שעון מעורר HH:MM" message sent from the PC (not from the tile's iPhone shortcut) never rang on the phone by itself: always run `node alarm.js` for it, and never answer that an alarm "rang" (צלצל) without checking /var/log or the ntfy send result; answer only "קבעתי, יצלצל בטלפון ב HH:MM" (Itzik, 24.10.2026).
