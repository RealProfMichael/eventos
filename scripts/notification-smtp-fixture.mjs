import { createServer } from 'node:net';

/** Controlled SMTP peer: tests the actual Nodemailer transport, including SMTP rejection/retry. */
export async function createNotificationSmtp() {
  const sockets = new Set();
  const fixture = { fail: false, messages: [] };
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.write('220 localhost SMTP test\r\n');
    let buffer = '',
      data = null,
      recipients = [];
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let index;
      while ((index = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (data !== null) {
          if (line !== '.') {
            data.push(line.replace(/^\.\./, '.'));
            continue;
          }
          if (fixture.fail) socket.write('451 Temporary SMTP failure\r\n');
          else {
            fixture.messages.push({ recipients: [...recipients], raw: data.join('\r\n') });
            socket.write('250 Message accepted\r\n');
          }
          data = null;
        } else if (/^(EHLO|HELO)/i.test(line)) socket.write('250-localhost\r\n250 PIPELINING\r\n');
        else if (/^MAIL FROM:/i.test(line)) {
          recipients = [];
          socket.write('250 OK\r\n');
        } else if (/^RCPT TO:/i.test(line)) {
          recipients.push(line.slice(8));
          socket.write('250 OK\r\n');
        } else if (/^DATA$/i.test(line)) {
          data = [];
          socket.write('354 End with dot\r\n');
        } else if (/^QUIT$/i.test(line)) socket.end('221 Bye\r\n');
        else socket.write('250 OK\r\n');
      }
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return Object.assign(fixture, {
    port: server.address().port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise((done) => server.close(done));
    },
  });
}
