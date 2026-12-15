# Tiles, icons, screens and windows. A later date wins over an earlier one

- **Every new home tile gets the red waving hand (Itzik, 10.10.2026).** Write the tile button with `data-new="1"`
  and the `newTiles` boot gives it `taskblink` (the hand) on each device until he first opens it. He asked for this
  for anything new he opens; do not ship a new tile without it.

- **Every update blinks, in every monitor (Itzik, 13.10.2026).** A new tile gets `data-new="1"` (the hand, fast blink).
  Something new placed inside an existing tile gets a bumped `data-upd="<date-slug>"` on that tile button; the `updTiles`
  boot gives it `updblink`, a slow soft pulse (2.6s), until he opens it once. "Not a strong blink. An update is a slow,
  gentle blink." No deliverable goes into an existing tile without bumping its `data-upd`. Applies to every tenant.
  When a site's address (or anything a tile links to) changes, update the tile's link in the same step (Itzik, 15.10.2026).

- **10.11.2026, Itzik: no blinking and no waving hand by default. This replaces the two rules above ("new tile gets the hand", "every update blinks").** A new tile still gets `data-new="1"` and an update still bumps `data-upd`, but nothing waves and nothing blinks until there is a real alert (an update inside the tile, a task or reminder due, an unread lead). A tile or round icon with an alert gets ONE soft amber ring, `alertsoft` (2.6s), the same on every tile and icon; the CSS block sits right after the hand rules in build.js. The long-press sheet no longer offers the hand. The candle icon (candletimes) lives only in Itzik's own monitor: new-tenant.sh no longer adds it, and it was removed from alon, ilay and rinat.

- **10.11.2026, same day, correction:** the alert is not a ring. A tile or round icon with an alert slowly changes colour, teal to amber and back (`alertfade`, 3.4s, an overlay on `::before` of a tile and `::after` of an icon), the same everywhere. The long-press sheet offers only colour and delete: no blink row and no hand row.

## כל חלון חדש: כפתור ✕ וחזרה (איציק, 2.12.2026)
"תמיד צריך להיות כפתור X, לסגור אותו ולחזור חזרה". כל מסך או חלון מלא חדש במוניטור:
- בכותרת למעלה, דבוקה, כפתור ✕ עגול וברור (`data-act="close"`, aria-label "סגירה וחזרה למוניטור"). לא מילה אפורה כמו "סגור".
- במסך פנימי (רשימה ← פריט) גם "→ חזרה" לרשימה.
- החלון מסומן `data-xsheet`, וככה החלקה אחורה בטלפון סוגרת אותו (dlgClose ב build.js). אם יש בו שלבים, מגדירים `el.xBack()`.
- לפני "מוכן": פותחים במוניטור החי ברוחב טלפון ובודקים ש ✕ סוגר ושהחזרה של הטלפון חוזרת צעד אחד.
