# Uploads and the subscribers' files

- **Big file uploads (11.10.2026):** a file over 15MB from the phone goes straight to our server, not ntfy.
  `upload.js` (unit `monitor-upload.service`, 127.0.0.1:8791, user monitor) behind `https://ilay.abaitzik.com/up/*`
  (Caddy, see setup/monitor-upload-caddy.txt); protocol and limits in lib/upload-server.js. Needs the personal code
  (data/owner-code.txt) in every call; up to 3GB a file, refuses under 4GB free, 3GB quota per monitor, videos up to
  10 minutes (19.11.2026: every video is converted to 1080p in the upload service, nice 19, one at a time on the whole
  server via /var/lib/monitor-encode/encode.lock, before the listener sees it; a failed conversion delivers the original),
  48h partials and 7 day finished files are deleted (Itzik, 21.10.2026: keep room on the server) (staging /var/lib/monitor-upload, finished files land in data/inbox). The service leaves
  data/uploads/ready/<id>.json; the listener turns it into the chat line in pollUploads (from itzik, status working,
  files [name]). The page enables it through `uploadUrl` in instance.json; an instance without it keeps the ntfy path.
  Log /var/log/monitor-upload.log; keepalive and watchdog watch the unit. A customer instance needs its own unit
  as its own user, this one can only write Itzik's folder.
  Customers (11.10.2026): `bash setup/enable-upload.sh <id>` as root gives one its own unit
  monitor-upload-<id> (its own user, port 8792 up), an 8 digit upKey in its keys.json that its page signs with,
  uploadUrl, and a /up/v1/<name>/* route in its Caddy block. new-tenant.sh runs it for every new customer.

- **The subscribers' Drive folder (13.10.2026):** `drive.js` (rclone at ~/bin/rclone, remote `subs`) works in a separate
  Google account, never itcohen2: folder "מנויים", one subfolder per subscriber shared only with them
  (`node drive.js share <name> <email>`, then `put`/`get`/`ls`). Nothing private of Itzik's goes there. Dropped 13.10: Itzik prefers no Google; subscribers get files through the "📁 הקבצים שלי" tile on our server instead. Earlier: Itzik asked
  "do we need this?" and the answer was not yet, only when a subscriber who works in Google asks; then he opens the Gmail account, a PC task runs `rclone authorize "drive"` signed in as it and the server runs
  `node drive.js setup '<token>'`. `node drive.js status` says whether it is connected.
