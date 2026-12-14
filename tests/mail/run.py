#!/usr/bin/env python3
"""Checks the feedback e-mail and the SMTP sender without a phone.

  * builds sample e-mails with the app's own Java code (FeedbackEmail) and checks headers, MIME structure, text
    encoding, escaping and the HTML;
  * sends e-mails with the app's own SMTP client (SmtpClient) to a real SMTP server library (aiosmtpd) over TLS and
    checks what arrives, and what happens with a wrong password, a certificate for another name, an untrusted
    certificate, a refused recipient, a server without login, a server that hangs and a port nobody listens on.

Needs: JDK 17+ (javac, keytool), openssl, Python 3 with aiosmtpd (pip install aiosmtpd).
  python3 tests/mail/run.py            (previews of the pages are written to $SHOTS_DIR when it is set)
"""
import email
import email.policy
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
JAVA = os.path.join(ROOT, 'app/src/main/java/app/novaplay/modern')
BANNER = os.path.join(ROOT, 'app/src/main/assets/mail/banner.png')
PW = 'secret-app-pass'
FROM, TO = 'sender@gmail.example', 'dev@gmail.example'

passed = failed = 0
failures = []


def check(name, ok, info=None):
    global passed, failed
    if ok:
        passed += 1
        print('  ok   ' + name)
    else:
        failed += 1
        failures.append(name)
        print('  FAIL ' + name + ('   -> ' + str(info)[:300] if info is not None else ''))


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def free_port():
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


class Balance(HTMLParser):
    """Counts open and close tags of the structural elements, so a forgotten </td> is found."""
    TAGS = {'html', 'head', 'body', 'table', 'tr', 'td', 'div', 'span', 'a', 'style', 'title', 'i'}

    def __init__(self):
        super().__init__()
        self.stack, self.errors = [], []

    def handle_starttag(self, tag, attrs):
        if tag in self.TAGS:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag not in self.TAGS:
            return
        if not self.stack or self.stack[-1] != tag:
            self.errors.append('unexpected </%s> after %s' % (tag, self.stack[-3:]))
        else:
            self.stack.pop()


def make_cert(d, name, san):
    key, cert, p12 = (os.path.join(d, name + x) for x in ('.key', '.pem', '.p12'))
    r = run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2',
             '-subj', '/CN=test', '-addext', 'subjectAltName=' + san])
    assert r.returncode == 0, r.stderr
    r = run(['keytool', '-importcert', '-noprompt', '-alias', 't', '-file', cert, '-keystore', p12, '-storetype', 'PKCS12', '-storepass', 'changeit'])
    assert r.returncode == 0, r.stdout + r.stderr
    return key, cert, p12


class Server:
    def __init__(self, work, name, cert, key, flags=()):
        self.out = os.path.join(work, name)
        self.port = free_port()
        self.p = subprocess.Popen([sys.executable, os.path.join(HERE, 'server.py'), str(self.port), cert, key, self.out, '--password', PW] + list(flags),
                                  stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        for _ in range(100):
            if os.path.exists(os.path.join(self.out, 'ready')):
                break
            if self.p.poll() is not None:
                raise RuntimeError('server died: ' + self.p.stderr.read().decode())
            time.sleep(0.1)
        else:
            raise RuntimeError('server did not start')

    def messages(self):
        return sorted(f for f in os.listdir(self.out) if f.startswith('received-'))

    def auth_log(self):
        p = os.path.join(self.out, 'auth.log')
        return open(p).read().split('\n')[:-1] if os.path.exists(p) else []

    def stop(self):
        self.p.terminate()
        try:
            self.p.wait(5)
        except subprocess.TimeoutExpired:
            self.p.kill()


def harness(classes, args, timeout=40):
    t0 = time.time()
    r = run(['java', '-cp', classes, 'app.novaplay.modern.MailHarness'] + args, timeout=timeout)
    took = time.time() - t0
    lines = [l for l in r.stdout.strip().split('\n') if l.startswith('{')]
    if not lines:
        return {'ok': False, 'class': 'NO-OUTPUT', 'msg': r.stdout + r.stderr}, took
    return json.loads(lines[-1]), took


class Html(HTMLParser):
    pass


def structure_checks(work, classes):
    out = os.path.join(work, 'out')
    r = run(['java', '-cp', classes, 'app.novaplay.modern.MailHarness', 'build', out, BANNER])
    check('the sample pages are built', r.returncode == 0, r.stderr[-300:])
    banner = open(BANNER, 'rb').read()
    msgs = {}
    for n in ('problem', 'idea', 'other-bn', 'edge', 'empty'):
        for suffix in ('', '-nobanner'):
            raw = open(os.path.join(out, n + suffix + '.eml'), 'rb').read()
            msgs[n + suffix] = raw
            tag = n + suffix
            # the wire format
            check(tag + ': pure ASCII, every line ends in CRLF, no line over 100 characters',
                  raw.isascii() and re.search(rb'(?<!\r)\n', raw) is None and max(len(l) for l in raw.split(b'\r\n')) <= 100,
                  max(len(l) for l in raw.split(b'\r\n')))
            m = email.message_from_bytes(raw, policy=email.policy.default)
            check(tag + ': From / To / Date / Message-ID / MIME-Version', str(m['From']) == 'NovaReel Feedback <%s>' % FROM and m['To'].addresses[0].addr_spec == TO
                  and m['MIME-Version'] == '1.0' and str(m['Message-ID']).endswith('@gmail.example>'), [m['From'], m['To'], m['Message-ID']])
            dt = parsedate_to_datetime(str(m['Date']))
            check(tag + ': Date is 13 Dec 2026 20:14:03 +0600', dt.isoformat() == '2026-12-13T20:14:03+06:00', dt.isoformat())
            check(tag + ': Subject starts with [NovaReel] and is one short line', str(m['Subject']).startswith('[NovaReel] ') and len(str(m['Subject'])) <= 100 and '\n' not in str(m['Subject']), str(m['Subject']))
            # the parts
            check(tag + ': multipart/alternative at the top', m.get_content_type() == 'multipart/alternative', m.get_content_type())
            parts = list(m.iter_parts())
            check(tag + ': text part comes first (plain, UTF-8)', parts[0].get_content_type() == 'text/plain' and parts[0].get_content_charset() == 'utf-8')
            if suffix == '':
                rel = parts[1]
                sub = list(rel.iter_parts())
                check(tag + ': HTML sits in multipart/related with the banner', rel.get_content_type() == 'multipart/related' and [p.get_content_type() for p in sub] == ['text/html', 'image/png'],
                      [p.get_content_type() for p in sub])
                check(tag + ': banner bytes and Content-ID are intact', sub[1].get_payload(decode=True) == banner and str(sub[1]['Content-ID']) == '<nr-banner@novareel>')
                html = sub[0].get_content()
                check(tag + ': HTML points at the banner by cid', 'src="cid:nr-banner@novareel"' in html)
            else:
                check(tag + ': without a banner it is plain alternative (text, html)', [p.get_content_type() for p in parts] == ['text/plain', 'text/html'], [p.get_content_type() for p in parts])
                html = parts[1].get_content()
                check(tag + ': no cid reference without a banner', 'cid:' not in html)
            text = parts[0].get_content()
            b = Balance()
            b.feed(html)
            check(tag + ': HTML tags are balanced', not b.errors and not b.stack, (b.errors[:2], b.stack[:5]))
            check(tag + ': no script, iframe, form or external image in the HTML', not re.search(r'<script|<iframe|<form|src="https?:', html, re.I))
            check(tag + ': HTML stays small enough for Gmail (under 60 KB)', len(html.encode()) < 60000, len(html.encode()))
            msgs[tag + '|html'], msgs[tag + '|text'], msgs[tag + '|msg'] = html, text, m
    # per sample
    m, html, text = msgs['problem|msg'], msgs['problem|html'], msgs['problem|text']
    check('problem: subject is "[NovaReel] Problem report: <first words>"', str(m['Subject']).startswith('[NovaReel] Problem report: The home page shows only 4 videos'), str(m['Subject']))
    check('problem: Reply-To is the address the person left', m['Reply-To'] is not None and m['Reply-To'].addresses[0].addr_spec == 'someone+nr@example.com', m['Reply-To'])
    check('problem: Reply button opens a mail to that address', 'href="mailto:someone%2Bnr@example.com?subject=Re%3A%20NovaReel%20feedback"' in html, re.findall(r'href="[^"]*"', html))
    check('problem: tags in the message are shown as text, not run', '&lt;script&gt;alert(1)&lt;/script&gt;' in html and '<script' not in html)
    check('problem: Technical notes block and the Page report source', 'TECHNICAL NOTES' in html and 'Page report' in html and 'IllegalStateException' in html)
    check('problem: plain text has message, contact, details and notes', all(s in text for s in ('MESSAGE', 'Steps:', 'someone+nr@example.com', 'App: NovaReel 1.1.0 (build 2)', 'TECHNICAL NOTES', 'Samsung SM-A546E')), text[:200])
    check('problem: pill says PROBLEM REPORT and the time is Bangladesh time', 'PROBLEM REPORT' in html and 'Sun, 13 Dec 2026 · 8:14 PM (Bangladesh time)' in html)
    check('problem: the notes carry no raw HTML', 'at android.os.Handler' in html and '<br>' in html)
    m, html, text = msgs['idea|msg'], msgs['idea|html'], msgs['idea|text']
    check('idea: subject and no Reply-To', str(m['Subject']) == '[NovaReel] Idea: Please add a sleep timer.' and m['Reply-To'] is None, [m['Subject'], m['Reply-To']])
    check('idea: says that nobody can be answered, has no mailto and no technical notes', 'No contact was left' in html and 'mailto:' not in html and 'TECHNICAL NOTES' not in html and 'IDEA' in html)
    m, html, text = msgs['other-bn|msg'], msgs['other-bn|html'], msgs['other-bn|text']
    rawsubj = re.search(rb'Subject: (.*?)\r\n(?=[A-Z][A-Za-z-]+: )', msgs['other-bn'], re.S).group(1)
    check('other-bn: Bengali subject is sent as =?UTF-8?B?...?= words of at most 75 characters', b'=?UTF-8?B?' in rawsubj and all(len(w) <= 75 for w in re.findall(rb'=\?UTF-8\?B\?[^?]*\?=', rawsubj)), rawsubj)
    check('other-bn: subject decodes back to the Bengali text', 'অ্যাপটা' in str(m['Subject']), str(m['Subject']))
    check('other-bn: phone number shown, no Reply-To, no mail button', '+8801712345678' in html and m['Reply-To'] is None and 'mailto:' not in html and 'asked to be reached here' in html)
    check('other-bn: Bengali text and emoji survive in HTML and plain text', 'সুন্দর' in html and '\U0001F60D' in html and 'সুন্দর' in text and '\U0001F60D' in text)
    m, html, text = msgs['edge|msg'], msgs['edge|html'], msgs['edge|text']
    check('edge: text-direction overrides and control characters are removed', '‮' not in html and '‮' not in text and '\x01' not in html and '\x07' not in text)
    check('edge: lines that start with dots are kept', '.starts with a dot' in text and '..two dots' in text)
    check('edge: a long word is kept whole (the page wraps it)', 'w' * 300 in text and 'word-break:break-word' in html)
    check('edge: many blank lines shrink to one', 'after many blank lines' in text and '\n\n\n' not in text.split('MESSAGE')[1].split('REPLY CONTACT')[0])
    check('edge: "not an email@" is shown as text and is not used for Reply-To', m['Reply-To'] is None and 'not an email@' in html and 'mailto:' not in html)
    check('edge: a notice that came from the problem screen says so', 'Problem notice' in html)
    m, html, text = msgs['empty|msg'], msgs['empty|html'], msgs['empty|text']
    check('empty: unknown type becomes Other, no text shows (no text)', str(m['Subject']) == '[NovaReel] Other: (no text)' and '(no text)' in html and 'OTHER' in html, str(m['Subject']))
    return out


def smtp_checks(work, classes):
    d = os.path.join(work, 'certs')
    os.makedirs(d)
    key, cert, p12 = make_cert(d, 'good', 'DNS:localhost,IP:127.0.0.1')
    wkey, wcert, wp12 = make_cert(d, 'wrong', 'DNS:mail.other.example')
    ok_args = lambda port, pw=PW, sample='problem', trust=p12: ['send', 'localhost', str(port), 'sender@gmail.example', pw, FROM, TO, sample, BANNER, trust]
    # 1. a normal delivery
    s = Server(work, 'good', cert, key)
    try:
        res, took = harness(classes, ok_args(s.port))
        check('send: a message is delivered over TLS with the right password', res.get('ok') is True, res)
        got = s.messages()
        check('send: the server received exactly one message', len(got) == 1, got)
        if got:
            meta = json.load(open(os.path.join(s.out, 'meta-1.json')))
            check('send: envelope sender and recipient are the given addresses', meta['mail_from'] == FROM and meta['rcpt_tos'] == [TO], meta)
            check('send: it logged in with AUTH PLAIN', s.auth_log() == ['PLAIN ok'], s.auth_log())
            raw = open(os.path.join(s.out, 'received-1.eml'), 'rb').read()
            m = email.message_from_bytes(raw, policy=email.policy.default)
            check('send: what arrived parses as the same feedback mail', str(m['Subject']).startswith('[NovaReel] Problem report:') and m.get_content_type() == 'multipart/alternative' and m['Reply-To'] is not None and m['Reply-To'].addresses[0].addr_spec == 'someone+nr@example.com')
        res, took = harness(classes, ok_args(s.port, sample='other-bn'))
        check('send: a second message (Bengali, no banner file) is delivered too', res.get('ok') is True, res)
        res, took = harness(classes, ok_args(s.port, pw='wrong-password'))
        check('send: a wrong password is refused with 535 and the password is not in the error', res.get('ok') is False and res.get('code') == 535 and 'wrong-password' not in json.dumps(res), res)
        check('send: nothing more was stored after the refused login', len(s.messages()) == 2, s.messages())
        check('send: the server saw one good and one bad login', s.auth_log() == ['PLAIN ok', 'PLAIN ok', 'PLAIN bad'], s.auth_log())
        r = run(['java', '-cp', classes, 'app.novaplay.modern.MailHarness', 'raw', 'localhost', str(s.port), 'sender@gmail.example', PW, FROM, TO, p12])
        res = json.loads([l for l in r.stdout.split('\n') if l.startswith('{')][-1])
        check('send: a raw message with dot lines, lone line feeds and no final line break is delivered', res.get('ok') is True, res)
        raw = open(os.path.join(s.out, 'received-3.eml'), 'rb').read() if len(s.messages()) >= 3 else b''
        check('send: dot lines arrive unchanged and every line ends with CRLF', b'.first dot\r\n..two dots\r\nlone line feed\r\n.\r\nlast line without a line break' in raw, raw)
        # 2. the certificate is for another name: the password must never be sent
        res, took = harness(classes, ok_args(s.port, trust=p12.replace('good', 'good')))
    finally:
        s.stop()
    w = Server(work, 'wrongname', wcert, wkey)
    try:
        res, took = harness(classes, ok_args(w.port, trust=wp12))
        check('tls: a certificate for another name is refused even though it is trusted', res.get('ok') is False and 'SSL' in res.get('class', ''), res)
        check('tls: the password was never sent to it (no login attempt)', w.auth_log() == [] and w.messages() == [], w.auth_log())
    finally:
        w.stop()
    u = Server(work, 'untrusted', cert, key)
    try:
        res, took = harness(classes, ['send', 'localhost', str(u.port), 'sender@gmail.example', PW, FROM, TO, 'idea', BANNER])
        check('tls: a certificate the platform does not trust is refused', res.get('ok') is False and 'SSL' in res.get('class', ''), res)
        check('tls: the password was never sent to it either', u.auth_log() == [] and u.messages() == [], u.auth_log())
    finally:
        u.stop()
    l = Server(work, 'loginonly', cert, key, ['--login-only'])
    try:
        res, took = harness(classes, ok_args(l.port))
        check('auth: a server that only offers AUTH LOGIN works too', res.get('ok') is True and l.auth_log() == ['LOGIN ok'] and len(l.messages()) == 1, [res, l.auth_log()])
    finally:
        l.stop()
    n = Server(work, 'noauth', cert, key, ['--no-auth'])
    try:
        res, took = harness(classes, ok_args(n.port))
        check('auth: a server without password login is refused (nothing is sent)', res.get('ok') is False and 'no password login' in res.get('msg', '') and n.messages() == [], res)
    finally:
        n.stop()
    r = Server(work, 'rejecting', cert, key, ['--reject-rcpt'])
    try:
        res, took = harness(classes, ok_args(r.port))
        check('rcpt: a refused recipient is reported with its code (550)', res.get('ok') is False and res.get('code') == 550 and r.messages() == [], res)
    finally:
        r.stop()
    h = Server(work, 'hang', cert, key, ['--silent'])
    try:
        res, took = harness(classes, ok_args(h.port))
        check('timeout: a server that never answers ends in about the read time-out, not later', res.get('ok') is False and took < 15, [res, took])
    finally:
        h.stop()
    res, took = harness(classes, ok_args(free_port()))
    check('connect: a port nobody listens on fails at once', res.get('ok') is False and took < 8, [res, took])
    res, took = harness(classes, ['send', 'no-such-host.invalid', '465', 'sender@gmail.example', PW, FROM, TO, 'idea', BANNER])
    check('connect: an unknown host name fails as UnknownHostException', res.get('ok') is False and 'UnknownHost' in res.get('class', ''), res)
    res, took = harness(classes, ['send', 'localhost', '1', 'bad address', PW, 'not-an-address', TO, 'idea', BANNER])
    check('input: a bad sender address is refused before anything is sent', res.get('ok') is False and 'IllegalArgument' in res.get('class', ''), res)


def main():
    global passed, failed
    work = tempfile.mkdtemp(prefix='novareel-mail-')
    try:
        classes = os.path.join(work, 'classes')
        os.makedirs(classes)
        r = run(['javac', '--release', '17', '-Xlint:all,-options', '-d', classes, os.path.join(JAVA, 'SmtpClient.java'), os.path.join(JAVA, 'FeedbackEmail.java'), os.path.join(HERE, 'MailHarness.java')])
        out = '\n'.join(l for l in (r.stdout + r.stderr).split('\n') if 'JAVA_TOOL_OPTIONS' not in l).strip()
        check('the Java sources compile without warnings', r.returncode == 0 and not out, out[:400])
        if r.returncode != 0:
            return 1
        built = structure_checks(work, classes)
        smtp_checks(work, classes)
        if os.environ.get('SHOTS_DIR'):
            shutil.copytree(built, os.environ['SHOTS_DIR'], dirs_exist_ok=True)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print('\n%d passed, %d failed%s' % (passed, failed, (': ' + ' | '.join(failures)) if failures else ''))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
