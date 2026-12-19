#!/bin/bash
# 9.11.2026, Itzik: "תיתן הודעה למנהל שהוא צריך לבדוק את זה כל יום ולעדכן אותי". Daily report on the paid campaign and the site chat.
# 19.12.2026: computed by camp-numbers.js on the server. Before that a model on the PC counted it and doubled the leads.
[ "$(date +%Y)" = "2026" ] || exit 0
cd /home/monitor/abaitzik-monitor || exit 1
exec node camp-numbers.js "$@"
