# Chords and the lecture text

- **Chords for a song (17.10.2026):** "תוציא לי אקורדים" means one printable PDF page of the song's tab4u page. Do not
  search and answer "not found", do not retype lyrics, do not send him to the site. Server: find the tab4u song URL
  (WebSearch "tab4u <song> <singer>"), then `node pc-task.js add --re <id> "node tools/print-chords.mjs <url> <out.pdf>"
  and upload the PDF to data/files-private on the server`. The script prints the site's own page (its print view, two
  columns); it runs only on the PC. One answer with the `files/<name>.pdf` link, nothing before it but the ack.

- **The lecture text (22.10.2026):** the Google Doc "כנגד כל הסיכויים, המלל המלא לעריכה" is the source of the lecture words. On the PC, lec-watch.js (task AbaItzikLecWatch, every 10 minutes) syncs any edit in it into work/lec14/text.html and practice.html and runs publish.sh, with no Claude. So a change to the words is made in the Doc first; a change made only in practice.html is undone by the next sync. Slides (images, order) are still changed in practice.html by hand.
