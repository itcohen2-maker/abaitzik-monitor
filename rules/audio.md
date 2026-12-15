# Reading aloud and call analysis

- **Hebrew read aloud, Phonikud (11.10.2026):** `node say.js "<text>" [name]` makes an mp3 in the private files and
  prints `files/<name>.mp3`; put that link in the answer and the monitor plays it. A message "תקריא לי: <text>" asks
  for exactly this. Installed in `/home/monitor/tts` (venv, models, `say.py`), about 9 seconds and 900MB RAM per run,
  so one at a time. License is non commercial: Itzik's own use only, never in a paid client deliverable.

## ניתוח שיחה (6.11.2026)
קובץ אודיו של שיחה (הקלטת שיחת מכירה, שירות או גבייה) שהועלה במסך המוניטור, או בקשה "תנתח את השיחה" עם קובץ: מריצים `node lib/call-analysis.js <הקובץ>`, והפלט הוא הבקשה המלאה עם התמליל והפורמט. עונים בדיוק בפורמט הזה. מוואטסאפ זה קורה לבד (wa-bridge.js).
