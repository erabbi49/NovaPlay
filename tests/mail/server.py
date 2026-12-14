#!/usr/bin/env python3
"""A throw-away SMTP server for the sender tests. TLS from the first byte (like port 465), login with a password,
and it keeps every message it accepts. Usage: server.py PORT CERT KEY OUT_DIR [--password PW] [--login-only]
[--no-auth] [--reject-rcpt] [--silent]. Writes OUT_DIR/ready when it listens, received-N.eml and meta-N.json for
every accepted message, and auth.log with one line per login attempt (mechanism, whether the password was right)."""
import asyncio
import json
import os
import socket
import ssl
import sys
import time

from aiosmtpd.controller import Controller
from aiosmtpd.smtp import AuthResult, LoginPassword


def main():
    port, cert, key, out = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
    flags = sys.argv[5:]
    password = flags[flags.index('--password') + 1] if '--password' in flags else 'secret-app-pass'
    os.makedirs(out, exist_ok=True)

    if '--silent' in flags:
        # accepts the connection and never says anything (a server that hangs)
        s = socket.socket()
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        s.bind(('127.0.0.1', port))
        s.listen(5)
        open(os.path.join(out, 'ready'), 'w').write('ok')
        while True:
            c, _ = s.accept()
            time.sleep(60)
        return

    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(cert, key)

    class Handler:
        def __init__(self):
            self.n = 0

        async def handle_RCPT(self, server, session, envelope, address, rcpt_options):
            if '--reject-rcpt' in flags:
                return '550 5.1.1 no such user'
            envelope.rcpt_tos.append(address)
            return '250 OK'

        async def handle_DATA(self, server, session, envelope):
            self.n += 1
            with open(os.path.join(out, 'received-%d.eml' % self.n), 'wb') as f:
                f.write(envelope.original_content)
            meta = {'mail_from': envelope.mail_from, 'rcpt_tos': envelope.rcpt_tos, 'tls': bool(session.ssl),
                    'login': (session.login_data.decode() if isinstance(session.login_data, bytes) else str(session.login_data))}
            with open(os.path.join(out, 'meta-%d.json' % self.n), 'w') as f:
                json.dump(meta, f)
            return '250 OK queued'

    def authenticator(server, session, envelope, mechanism, auth_data):
        ok = isinstance(auth_data, LoginPassword) and auth_data.password.decode() == password
        with open(os.path.join(out, 'auth.log'), 'a') as f:
            f.write('%s %s\n' % (mechanism, 'ok' if ok else 'bad'))
        return AuthResult(success=ok, handled=False) if not ok else AuthResult(success=True)

    kw = dict(server_hostname='localhost')
    if '--no-auth' not in flags:
        kw.update(authenticator=authenticator, auth_required=True, auth_require_tls=False)
        if '--login-only' in flags:
            kw.update(auth_exclude_mechanism=['PLAIN'])
    ctl = Controller(Handler(), hostname='127.0.0.1', port=port, ssl_context=ctx, **kw)
    ctl.start()
    open(os.path.join(out, 'ready'), 'w').write('ok')
    try:
        while True:
            time.sleep(1)
    finally:
        ctl.stop()


if __name__ == '__main__':
    main()
