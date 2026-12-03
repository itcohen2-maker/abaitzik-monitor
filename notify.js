'use strict';
/*
  Sends a notification to Itzik, through whichever channel is still standing.

  Usage: node notify.js "title" "message"
         node notify.js --budget          what is left today, and what is queued
         node notify.js --drain           retry whatever could not go out
         node notify.js --urgent "t" "m"  rings even inside quiet hours (lib/quiet.js)
         node notify.js --kind=files "t" "m"  answers|reminders|files|tasks, each can be switched off (lib/alert-kinds.js)

  This used to post straight to ntfy and ignore the answer. On 13.9 that meant
  the daily quota ran out in complete silence and he found out by asking why
  the monitor had died. Everything now goes through lib/notify-channels.js,
  which counts what it spends, believes a service that says no, falls over to
  the next channel, and queues a message it cannot deliver rather than
  dropping it.

  What this cannot do is invent a channel. When the output says every channel
  is blocked, the message is on the queue and Itzik has not been told: say so
  out loud instead of assuming it arrived.
*/
const ch = require('./lib/notify-channels.js');

function line(b) {
  return Object.keys(b).map(function (k) {
    const c = b[k];
    const state = c.blockedUntil
      ? 'חסום עד ' + new Date(c.blockedUntil).toLocaleTimeString('he-IL')
      : (c.left + ' נותרו')
    return c.label + ': ' + c.used + '/' + c.cap + '  ' + state;
  }).join('\n');
}

(async () => {
  const args = process.argv.slice(2);

  if (args.includes('--budget')) {
    console.log(line(ch.budget()));
    console.log('בתור: ' + ch.queueLength());
    return;
  }
  if (args.includes('--drain')) {
    const r = await ch.drain();
    console.log('נשלחו ' + r.sent + ', נשארו ' + r.left);
    return;
  }

  const rest = args.filter(a => !a.startsWith('--'));
  const title = rest[0] || 'עדכון מהמוניטור';
  const body = rest.slice(1).join(' ') || title;

  // A session tells about its answer through here, so a line of no other kind counts as an answer
  // for the switches in Settings (lib/alert-kinds.js). --urgent stays unmuted, --kind=<k> says it outright.
  // 22.11.2026, Itzik: "אם זה ליד שמבקש עזרה, לא שבוע ניסיון, אני חייב לקבל התראה בוואטסאפ". --lead is urgent at priority 5,
  // which is what lib/notify-channels.js waCopy needs to copy the alert to his WhatsApp. 23.11.2026, Itzik: "לעדכן אותי על כל דבר מהלידים של המוניטור בוואטסאפ": a trial signup passes it too
  // (signup-provision.sh, signup-personalize.js, lib/wa-quick-provision.js).
  const lead = args.includes('--lead');
  const urgent = lead || args.includes('--urgent');
  const k = (args.find(a => a.startsWith('--kind=')) || '').slice(7);
  const kind = k || require('./lib/alert-kinds.js').guess(title) || (urgent ? null : 'answers');
  // 3.12.2026: --ref=<ad ref> puts that ad's small picture on the WhatsApp copy (lib/notify-channels.js waCopy).
  const ref = (args.find(a => a.startsWith('--ref=')) || '').slice(6).toLowerCase();
  const opts = lead ? { urgent: true, kind: kind, priority: 5 } : { urgent: urgent, kind: kind, noHold: args.includes('--no-hold') };
  if (ref) opts.ref = ref;
  // 3.12.2026: --lead-id=<biz id> sends the WhatsApp copy in the lead shape (lib/lead-wa.js): picture, date, every detail.
  const leadId = (args.find(a => a.startsWith('--lead-id=')) || '').slice(10);
  if (leadId) opts.leadId = leadId;
  const r = await ch.notify(title, body, opts);
  if (r.faultHold) {
    console.log('תקלה: עברה למנהל לתיקון. לאיציק היא תצא רק אם לא תוקנה תוך 10 דקות (lib/fault-hold.js).');
  } else if (r.muted) {
    console.log('סוג ההתראה הזה כבוי בהגדרות: לא צלצל. התשובה כבר בשיחה.');
  } else if (r.held) {
    console.log('שעות שקטות: ההתראה נשמרה ותצא בבוקר בהתראה אחת. התשובה כבר בשיחה.');
  } else if (r.ok) {
    console.log('נשלח דרך ' + r.channel);
  } else {
    console.log('!! לא נשלח לאף ערוץ. ההודעה בתור ותנוסה שוב.');
    console.log('!! ' + r.tried.join(' | '));
    // The third channel is not reachable from node: it is the Gmail connector,
    // which only exists inside a running Claude session. Proven working on
    // 13.9 while both of these were refusing. When this line prints, a session
    // should send the message itself rather than assume Itzik was told.
    console.log('!! ערוץ שלישי: מחבר Gmail דרך סשן קלוד. עובד, ולא תלוי בשני האלה.');
    process.exitCode = 2;
  }
})();
