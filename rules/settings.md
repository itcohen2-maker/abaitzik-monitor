# Quiet hours and the monitor's name

- **Quiet hours (13.10.2026):** inside the window (default 22:00 to 07:00 Israel, `data/status/quiet.json`) every
  notification is kept, not sent, and the listener sends one summary push when it ends (lib/quiet.js). Reminders and
  the alarm still ring; anything that must ring at night goes `node notify.js --urgent "t" "m"`. He changes it in
  Settings, box "שעות שקטות"; the listener applies the line "שעות שקטות HH:MM עד HH:MM" / "שעות שקטות כבוי" itself.

- **שם המוניטור (22.11.2026):** בהגדרות, תיבה "שם המוניטור" שולחת "שם המוניטור: <שם>"; המאזין שומר אותו ב data/status/name.json בלי מודל (lib/monitor-name.js), והדף מציג אותו במקום השם שב instance.json. שם ריק מחזיר את המקורי. instance.json לא נוגעים בו.
