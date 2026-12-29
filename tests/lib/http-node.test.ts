import { ChildProcess, spawn } from 'child_process';

const { Connection } = require('../../src/lib/http-node');

// postMultipart blocks the event loop while curl runs, so the server needs its own process.
const SERVER = `
  require('http').createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => res.end(Buffer.concat(chunks).toString('base64')));
  }).listen(0, '127.0.0.1', function () { console.log(this.address().port); });
`;

describe('http-node postMultipart (real curl)', () => {
  let server: ChildProcess;
  let url: string;

  beforeAll(done => {
    server = spawn(process.execPath, ['-e', SERVER]);
    server.stdout!.once('data', port => {
      url = `http://127.0.0.1:${String(port).trim()}`;
      done();
    });
  });

  afterAll(() => {
    server.kill();
  });

  it.each(['report.pdf', 'Captura, sesión (1); año.png'])('sends the file and its name intact: %s', fileName => {
    const data = 'file body ñ';

    const response = new Connection(url).postMultipart('/x', fileName, 'text/plain', Buffer.from(data).toString('base64'));
    const body = Buffer.from(response.response, 'base64').toString('utf8');

    expect(response.code).toBe(200);
    expect(body).toContain(`filename="${fileName}"`);
    expect(body).toContain('Content-Type: text/plain');
    expect(body).toContain(data);
  });

  it('reports a curl failure without leaking the token', () => {
    const conn = new Connection('http://127.0.0.1:1');
    conn.addHeader('Authorization', 'Bearer secret-token');

    const response = conn.postMultipart('/x', 'a.txt', 'text/plain', 'dGVzdA==');

    expect(response.isSuccess).toBe(false);
    expect(response.response).toContain('curl');
    expect(response.response).not.toContain('secret-token');
  }, 20000);
});
