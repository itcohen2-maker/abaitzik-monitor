# The manager, and reacting to its lines

- **The manager, "🧑‍💼 המנהל" (Itzik, 4.11.2026: "נגדיר אותך כמנהל"):** `manager.js` (timer `monitor-manager.timer`
  07:25, 13:00, 18:00 Israel; lib/manager.js) writes `data/manager/manager/<YYYYMMDD>.json`, the card at the top of the
  home screen: morning brief, urgent mail, today in Google Calendar, the customers' monitors, new leads, "מה בצלחת" of
  today, WhatsApp status of today. One push in the morning with what is open, one at 18:00 only if plate or status is
  still open, and a ntfy alarm 30 minutes before each timed calendar event (once). The calendar is read only on the PC:
  `cal-pull.js` (task AbaItzikCalPull, 07:15 and 12:45, Haiku allowed only list_events) writes `data/manager/cal.json`.
  **From now on every appointment, reminder or dated task he gives also goes into his Google Calendar** (itcohen2, primary).
  The server writes to the calendar itself (19.12.2026, after a reminder waited for a PC that was off):
  `node cal-add.js --title "<title>" --date YYYY-MM-DD [--time HH:MM] [--minutes 30] [--where "<place>"]`, one call per item. It is in his
  calendar within 10 minutes (cal-sync.js), PC on or off. Never a pc-task for this, and never tell him it waits for the PC.
  "נכנס ליומן" is written only after the file moved to `data/cal/add/done`; before that say it will be there within 10 minutes.
  The round circle "יומן" (`icGcal`) opens calendar.google.com/calendar/u/0/r/day. WhatsApp status is never posted
  automatically (no official API for status; unofficial tools risk his number): it stays the 3 tap tile.
- **Reacting to a line in the brief or the manager card (4.11.2026):** every open line has ✓ בוצע, ⏰ אחר כך, 🤖 משימה לך,
  ✕ לא רלוונטי. They send: "✓ סימנתי בוצע מהדוח: <line>" or "✕ לא רלוונטי מהדוח: <line>" (stop following it up: close the
  matching task, reminder or follow up, answer one line), "🤖 משימה בשבילך מהדוח: <line>" (do it as a normal task),
  "שעון מעורר HH:MM: <line>" (later today, alarm.js as usual) and "משימה ליום <day> (<YYYY-MM-DD>): <line>. וגם ביומן גוגל."
  (task file as usual plus `node cal-add.js` for his Google Calendar). The line leaves the card on his phone at once.

## 💬 תגובה על שורה ב "🗂️ עבודת המנהל" (19.11.2026)
- איציק: "יש דברים שכתוב לי אישורך ודברים שעשיתי, ואין לי שום דרך להגיב ... או למחוק, או להגיב על ההערה, או לתת הערה". לכל שורה במסך עבודת המנהל (lib/agents-ui.js) יש עכשיו 💬 תגובה או הערה, 🗑 מחיקה, ובשורה שמחכה לו גם ✓ בוצע.
- ✓ בוצע ו 🗑 על שורה שמחכה לו שולחים את השורות המוכרות "✓ סימנתי בוצע מהדוח:" ו "✕ לא רלוונטי מהדוח:" (ראו "Reacting to a line"). 🗑 על שורה שנעשתה רק מוריד אותה מהרשימה בטלפון, בלי הודעה.
- **הודעה שמתחילה `💬 תגובה על עבודת המנהל: <סוכן>: <השורה> (<תוצאה>) [מחכה לך|נעשה] :: <מה הוא כתב>`**: זו הוראה או הערה של איציק על הפריט הזה. עושים מה שביקש כמשימה רגילה (לתקן, להמשיך, לעצור, לשנות את הפקודה החוזרת של הסוכן), ועונים שורה אחת בצ׳אט: מה נעשה. שאלה: עונים בשורה. שליחה, תשלום ומחיקה עדיין רק אחרי אישור.
- **הודעה שמתחילה `💬 תגובה על שורה במנהל: <השורה> (<פרטים>) :: <מה הוא כתב>`** (19.11.2026) באה מכרטיס "🧑‍💼 המנהל" או מדוח הבוקר במסך הראשי, משורה פתוחה או משורה שנעשתה. מטפלים בה בדיוק כמו ב "💬 תגובה על עבודת המנהל" למעלה. 🗑 על שורה שנעשתה מוריד אותה מהכרטיס בטלפון בלבד, בלי הודעה.
- **הודעה `💬 הוראה לסוכן <שם> (<תפקיד>) :: <טקסט>`** (19.11.2026) באה מהכפתור "💬 הוראה ל<שם>" בכרטיס הסוכן, ו `[עבודה קבועה]` בתגובה על עבודת המנהל היא תגובה על אחת העבודות הקבועות שלו (למשל "בודק ומתקן כל מוניטור של לקוח"). עושים מה שביקש בתחום של אותו סוכן (lib/manager.js, הטיימרים והבודקים שלו), ועונים שורה אחת בצ׳אט מה שונה. שינוי שמשנה תדירות או מכבה בדיקה: עושים ומדווחים, לא שואלים.
