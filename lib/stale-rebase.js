'use strict';
/*
  Stuck rebase folders (1.1.2027, 17:40 UTC, the server): a pull --rebase --autostash was killed right
  after it created .git/rebase-merge, so pullRebase never reached its abort. Every later pull then failed
  with "rm -fr .git/rebase-merge" and push stopped for 20 minutes. A folder older than two minutes is stale:
  no normal rebase lasts that long.
*/
const fs = require('fs');
const path = require('path');

const STALE_MS = 2 * 60 * 1000;

function staleRebaseDirs(gitDir, now = Date.now()) {
  return ['rebase-merge', 'rebase-apply'].filter((d) => {
    try { return now - fs.statSync(path.join(gitDir, d)).mtimeMs > STALE_MS; } catch (e) { return false; }
  });
}

module.exports = { staleRebaseDirs, STALE_MS };
