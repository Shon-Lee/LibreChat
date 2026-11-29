#!/usr/bin/env python3
"""Configure the installed CEO OS advisor. Run via sudo from an interactive terminal."""
import fcntl
import hashlib
import ipaddress
import json
import os
from pathlib import Path
import re
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import termios
from urllib.parse import urlsplit


STACK = Path("/srv/ceo-os")
MODELS = ("gpt-6-sol", "gpt-6-luna")
BOOTSTRAP = ["node", "config/ceo-os/bootstrap.js"]
RECREATE = ["up", "-d", "--no-deps", "--no-build", "--pull", "never",
            "--force-recreate", "--wait", "--wait-timeout", "180", "api"]


class Stop(Exception):
    """Only fixed, operator-safe messages may be printed."""


def gateway(url, approved_host, resolve=socket.getaddrinfo):
    parsed = urlsplit(url)
    label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
    if not (len(approved_host) <= 253 and re.fullmatch(rf"(?:{label}\.)+[a-z]{{2,63}}", approved_host)
            and parsed.scheme == "https" and parsed.netloc == approved_host
            and not parsed.query and not parsed.fragment
            and re.fullmatch(r"(?:/[A-Za-z0-9_-]+)*/v1/?", parsed.path)):
        raise Stop("Use the independently verified HTTPS gateway host and its /v1 API path.")
    addresses = resolve(approved_host, 443, type=socket.SOCK_STREAM)
    if not addresses or not all(ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise Stop("Gateway DNS did not resolve exclusively to public addresses.")
    return "https://" + approved_host + parsed.path.rstrip("/")


def rewrite(original, fields):
    # Refuse ambiguous/multiline dotenv instead of treating the continuation of a
    # password as a provider assignment. Preserve all unrelated bytes and ordering.
    values = {k.encode("ascii"): v.encode("ascii") for k, v in fields.items()}
    seen, out = set(), []
    newline = b"\r\n" if b"\r\n" in original else b"\n"
    for line in original.splitlines(keepends=True):
        if line.lstrip().startswith(b"#") or not line.strip():
            out.append(line)
            continue
        m = re.fullmatch(rb"([ \t]*(?:export[ \t]+)?)([A-Za-z_][A-Za-z0-9_]*)([ \t]*=[ \t]*)([^\r\n]*)(\r?\n)?", line)
        if not m:
            raise Stop("Unrecognized .env syntax; no changes made.")
        prefix, key, eq, rest, end = m.groups()
        if rest.startswith((b"'", b'"')):
            match = re.fullmatch(rb"""('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")([ \t]*(?:#.*)?)""", rest)
            if not match:
                raise Stop("Multiline or malformed quoted .env value; no changes made.")
            suffix = match[2]
        else:
            if rest.endswith(b"\\"):
                raise Stop("Multiline .env values are not supported; no changes made.")
            comment = re.search(rb"[ \t]+#.*$", rest)
            suffix = comment[0] if comment else b""
        if key not in values:
            out.append(line)
            continue
        if key in seen:
            raise Stop("Duplicate provider assignment; no changes made.")
        seen.add(key)
        out.append(prefix + key + eq + b"'" + values[key] + b"'" + suffix + (end or b""))
    for key in values:
        if key not in seen:
            if out and not out[-1].endswith(b"\n"):
                out.append(newline)
            out.append(key + b"='" + values[key] + b"'" + newline)
    return b"".join(out)


def private_copy(path, data):
    fd, name = tempfile.mkstemp(dir=path.parent, prefix=".ceo-provider-")
    with os.fdopen(fd, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    return Path(name)


# No gateway call. Check the mounted config and existing author before collecting a key;
# after recreating the API, confirm it received the intended value without printing it.
CHECK = r"""
const fs=require('node:fs'), crypto=require('node:crypto'), yaml=require('js-yaml');
const p=JSON.parse(fs.readFileSync(0,'utf8')), e=process.env;
(async()=>{
  if(e.CONFIG_PATH!=='/app/librechat.yaml') throw Error();
  const c=yaml.load(fs.readFileSync(e.CONFIG_PATH,'utf8'));
  const ep=c.endpoints?.custom?.filter(x=>x.name==='aixing')??[];
  if(ep.length!==1 || ep[0].apiKey!=='${AIXING_API_KEY}' || ep[0].baseURL!=='${AIXING_BASE_URL}'
    || ep[0].models?.fetch!==false || !ep[0].models?.default?.includes(p.model)
    || ep[0].addParams?.useResponsesApi!==true || c.modelSpecs?.enforce!==true
    || !c.modelSpecs?.list?.some(s=>s.default && s.name==='quan-su' &&
      s.preset?.endpoint==='agents' && s.preset?.agent_id==='agent_ceo_os_quan_su')) throw Error();
  if(p.digest) {
    if(e.CEO_OS_AGENT_AUTHOR_EMAIL!==p.email || e.CEO_OS_AGENT_PROVIDER!=='aixing'
      || e.CEO_OS_AGENT_MODEL!==p.model || e.AIXING_BASE_URL!==p.url
      || crypto.createHash('sha256').update(e.AIXING_API_KEY??'').digest('hex')!==p.digest) throw Error();
  } else {
    const m=require('mongoose'), d=require('@librechat/data-schemas');
    m.set('autoIndex',false); m.set('autoCreate',false); d.createModels(m);
    await m.connect(e.MONGO_URI,{serverSelectionTimeoutMS:8000});
    try {
      await d.tenantStorage.run({tenantId:e.CEO_OS_AGENT_TENANT_ID||undefined},async()=>{
        const db=d.createMethods(m), u=await db.findUser({email:p.email});
        const a=await db.getAgent({id:'agent_ceo_os_quan_su'});
        if(!u || (e.CEO_OS_DEMO_EMAIL||'').toLowerCase()===p.email ||
          (a && String(a.author)!==String(u._id))) throw Error();
      });
    } finally { await m.disconnect(); }
  }
})().then(()=>process.exit(0),()=>process.exit(1));
"""


def apply(envfile, candidate, dc, params):
    backup = private_copy(envfile, envfile.read_bytes())
    replacement = private_copy(envfile, candidate)
    bootstrap_started = False
    try:
        os.replace(replacement, envfile)
        dc(["config", "--quiet"])
        dc(RECREATE)
        dc(["exec", "-T", "api", "node", "-e", CHECK], params)
        bootstrap_started = True
        dc(["exec", "-T", "api", *BOOTSTRAP])
    except BaseException:
        os.replace(backup, envfile)
        try:
            if bootstrap_started:
                # Bootstrap can write before detecting a grant error. Stop serving
                # requests while trying the supported bootstrap under the old config.
                dc(["stop", "api"])
                dc(["run", "--rm", "--no-deps", "-T", "--entrypoint", "node",
                    "api", "config/ceo-os/bootstrap.js"])
            dc(RECREATE)
        except BaseException:
            try:
                dc(["stop", "api"])
            except BaseException:
                raise Stop("Prior .env restored; could not confirm API stopped. Inspect CEO OS locally.")
            raise Stop("Prior .env restored; API stopped. Review managed agent/grants and previous provider before resuming.")
        raise Stop("Setup failed; prior .env and API service configuration restored.")
    else:
        backup.unlink()
    finally:
        replacement.unlink(missing_ok=True)


def prompt(reader, writer, label, hidden=False):
    if not hidden:
        writer.write(label + ": "); writer.flush()
        return reader.readline().strip()
    old = termios.tcgetattr(reader.fileno())
    quiet = list(old); quiet[3] &= ~(termios.ECHO | termios.ECHONL)
    termios.tcsetattr(reader.fileno(), termios.TCSAFLUSH, quiet)
    try:
        writer.write(label + ": "); writer.flush()
        return reader.readline().rstrip("\r\n")
    finally:
        termios.tcsetattr(reader.fileno(), termios.TCSADRAIN, old)
        writer.write("\n"); writer.flush()


def main():
    if os.geteuid() != 0 or len(sys.argv) != 1:
        raise Stop("Use sudo with no arguments from an interactive terminal.")
    os.umask(0o077)
    envfile = STACK / ".env"
    with (STACK / "deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        tag = (STACK / "current-tag").read_text().strip()
        here = Path(__file__).resolve().parent
        if (not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}", tag) or tag == "latest"
                or here != STACK / "releases" / tag / "deploy/ceo-os"
                or (STACK / "current/deploy/ceo-os").resolve() != here):
            raise Stop("Run the helper from the active CEO OS release.")
        meta = envfile.lstat()
        if not stat.S_ISREG(meta.st_mode) or meta.st_uid != 0 or stat.S_IMODE(meta.st_mode) != 0o600:
            raise Stop("The CEO OS .env must be a regular root-owned mode-600 file.")
        cmd = ["docker", "compose", "--project-name", "ceo-os", "--project-directory", str(STACK),
               "--env-file", str(envfile), "-f", str(here / "docker-compose.yml")]
        def dc(args, data=None):
            subprocess.run(cmd+args, check=True, timeout=240, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           input=json.dumps(data).encode() if data else b"",
                           env={"PATH":"/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
                                "HOME":"/root","CEO_OS_TAG":tag})
        with open("/dev/tty") as r, open("/dev/tty", "w") as w:
            host = prompt(r,w,"Approved Aixing hostname from your provider contract").lower()
            url = gateway(prompt(r,w,"Vendor HTTPS base URL ending in /v1"), host)
            model = prompt(r,w,"Model (gpt-6-sol or gpt-6-luna)")
            email = prompt(r,w,"Existing non-demo service/admin author email").lower()
            if model not in MODELS or not re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,63}", email):
                raise Stop("Invalid author email or unsupported model.")
            params = dict(email=email, model=model, url=url)
            dc(["exec","-T","api","node","-e",CHECK],params)
            secret = prompt(r,w,"Aixing API key (hidden)",True)
            if not re.fullmatch(r"[A-Za-z0-9._~+/=:-]{12,1024}",secret) or secret.startswith("REPLACE"):
                raise Stop("Unsupported or placeholder key; no changes made.")
            fields = dict(AIXING_API_KEY=secret,AIXING_BASE_URL=url,CEO_OS_AGENT_MODEL=model,
                          CEO_OS_AGENT_PROVIDER="aixing",CEO_OS_AGENT_AUTHOR_EMAIL=email)
            params["digest"] = hashlib.sha256(secret.encode()).hexdigest()
            apply(envfile,rewrite(envfile.read_bytes(),fields),dc,params)
    print("API recreated and managed advisor bootstrapped. No provider request was made.")


if __name__ == "__main__":
    def interrupted(*_):
        raise KeyboardInterrupt()
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, interrupted)
    try:
        main()
    except Stop as exc:
        sys.exit(str(exc))
    except (OSError, ValueError, subprocess.SubprocessError, KeyboardInterrupt):
        sys.exit("Setup stopped; verify the active release, mounted YAML, chosen author, gateway and stack health privately.")
