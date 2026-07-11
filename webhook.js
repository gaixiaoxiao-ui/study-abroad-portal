const http = require('http');
const { exec } = require('child_process');
const crypto = require('crypto');

const PORT = 3098;
const SECRET = '9a17b15785802394241965f9958cdefd3200e8a6';
const REPO_DIR = '/home/ubuntu/.openclaw/workspace/study-abroad-portal';

http.createServer((req, res) => {
  let body = '';
  req.on('data', chunk => body += chunk);
  req.on('end', () => {
    const sig = req.headers['x-hub-signature-256'] || '';
    const expected = 'sha256=' + crypto
      .createHmac('sha256', SECRET)
      .update(body)
      .digest('hex');

    let equal = false;
    try {
      equal = crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    } catch (e) {}

    if (equal) {
      console.log('[Webhook] Deploy triggered at', new Date());
      exec('cd ' + REPO_DIR + ' && git pull && pm2 restart academic-navigator',
        (e, stdout, stderr) => {
          console.log(stdout || stderr || e);
        });
    } else {
      console.log('[Webhook] Invalid signature from', req.socket.remoteAddress);
    }
    res.end('OK');
  });
}).listen(PORT, '0.0.0.0', () => console.log('Webhook listening on', PORT));
