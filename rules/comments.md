# Comments, notes and menus

- **Checkboxes and a note in every menu (1.11.2026, Itzik).** Every sheet (`.ysheet`) gets, through `sheetTidy` in
  build.js, a checkbox on each item and a yellow note box on top. Two kinds of message come from it:
  - `🗑 ניקוי בתפריט "<title>": להוריד מהמוניטור לגמרי את` followed by `• <item text>` lines. The items are already hidden
    on his phone. Take each one out of the code for good: find the list behind that menu (usually a `*_ITEMS` array in
    build.js, the item text is `n · t`), delete the entries, and for files also the file in data/files-private and the
    Drive copy only if he said so. Build, push, and answer in one short line what was removed and where. Never remove
    anything that is not named in the message.
  - `📝 הערה לתפריט "<title>": <text>` is his wish for that menu. Do it as a normal task (build.js, build, push), and
    answer what changed and where to see it; if it needs his decision, ask one short question.

- **Help inside a note (18.10.2026):** a message that starts "🤖 עזרה בפתק [note:<id>]" (earlier "✍️ פתק לתסריט")
  comes from the button "🤖 אני המוניטור, כאן כדי לעזור לך בפתק" in a note, in every monitor. It carries the request
  ("הבקשה:") and the whole note ("הפתק:"). Do what was asked (write a script with him, finish an idea, fix the
  wording; for a reel use the hebrew-reel-script skill, his voice, no dashes), write the result to a file, then
  `node note-write.js <id> <text.txt> <note.txt>` (note.txt = the note text from the message, used only if the note
  has not synced yet) and `node push.js "note: help"`. It goes under "🤖 מהמוניטור" in that same note, replacing
  an earlier answer there. For "תסדר לי את הפתק" use `--whole`: the text replaces the whole note, so keep every
  idea of his, only in order. The open note on the phone shows it on the next refresh. Answer in the chat in one
  line and say where: "כתבתי בפתק <first line>". Questions go in that line, not in the note. A follow up from the
  same note works on what is already there. The person's notes are theirs: never send them anywhere else.

## שיחה על כרטיס אישור, "💬 תגיד לי מה לשנות" (7.11.2026)
- הודעה שמתחילה ב `💬 שיחה על אישור [<id>]: <שאלה>` באה מהכפתור בתוך הכרטיס ב 🔔 לאישורך. היא נושאת "הנוסח הנוכחי:" ו "מה לשנות:".
- מה עושים: מוצאים את `data/choices/choices/*.json` שה `id` שבתוכו שווה ל `<id>`, ומתקנים בו **רק** את `preview` לפי מה שביקש (ואם צריך גם `question`). לא שולחים כלום החוצה, לא מעלים, לא משלמים ולא מוחקים: הפעולה עצמה קורית רק אחרי השורה "אישור:" כמו תמיד.
- אם הבקשה היא שאלה ולא שינוי ("למה כתבת ככה?"), עונים בשורה בצ׳אט ולא נוגעים בקובץ. אם חסר פרט, שואלים שאלה קצרה אחת.
- אחרי תיקון: `node push.js "approval draft revised"` ועונים שורה אחת: "תיקנתי, הנוסח החדש בכרטיס 🔔 לאישורך". הכרטיס מתעדכן ברענון.
- אם כבר נקבע שהוא אישר ("אישור:" הגיע), לא משנים טיוטה.

## תגובה על סרטון או תמונה (9.11.2026)
- מתחת לכל סרטון, תמונה ו PDF בתצוגת הקבצים (`fileView`, גם של לקוחות) ומתחת לכל סרטון בעמוד `docs/ai/ai.html` יש תיבה "💬 שלח לי את ההערה". איציק: "שים מתחת לכל סרטון, של לקוח או תמונה לפרסם עם מוקאפ, שאני יכול להגיב ולתת הוראות". **כל סרטון או תמונה חדשים שמוצגים לו, כולל מוקאפים, חייבים לעבור דרך תצוגה כזו.** אסור להוסיף תצוגה חדשה בלי התיבה.
- ההודעה מגיעה כהערה רגילה: `💬 הערה על הקובץ "<שם>" [file:<name>]: <הוראה>` (מהתצוגה) או `💬 הערה על הסרטון "<שם>" [video:<id>]: <הוראה>` (מעמוד ערוץ ה AI, id מ `docs/ai/queue.json`).
- עושים מה שביקש על אותו קובץ או סרטון (תיקון, גרסה חדשה, כיתוב), מחליפים את הגרסה הישנה במוניטור (אותו id) ועונים שורה אחת בצ׳אט על מה שונה ואיפה לראות. שאלה ולא הוראה: עונים בשורה. לא מעלים לאינסטגרם ולא משנים `hold` בלי הוראה מפורשת.
