"""Read-only resource check. Success here does not diagnose a user's network."""
import argparse
import concurrent.futures
import datetime
import hashlib
import json
import time
import urllib.request
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('url', nargs='?', default='https://snazzy-squirrel-ee885d.netlify.app/')
parser.add_argument('--output', default='reports/p62/network.json')
args = parser.parse_args()
base = args.url.rstrip('/') + '/'
if not base.startswith(('https://', 'http://127.0.0.1:')):
    parser.error('Use an HTTPS site or an explicit local preview port.')
with urllib.request.urlopen(base + 'build-info.json', timeout=25) as response:
    manifest = json.load(response)
items = [{'path': 'index.html', 'sha256': None}] + manifest['files']

def fetch(item):
    path, started = item['path'], time.monotonic()
    try:
        with urllib.request.urlopen(base + ('' if path == 'index.html' else path), timeout=25) as response:
            data = response.read()
            digest = hashlib.sha256(data).hexdigest()
            return dict(path=path, status=response.status, bytes=len(data), sha256=digest,
                        expected=item['sha256'], matches=digest == item['sha256'] if item['sha256'] else None,
                        headers=dict(response.headers), seconds=round(time.monotonic() - started, 3))
    except Exception as error:
        return dict(path=path, error=str(error))

with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    resources = list(pool.map(fetch, items))
critical = [item for item in items if item['path'] == 'index.html' or item['path'].endswith(('.js', '.css'))]
repeat = [fetch(item) for _ in range(2) for item in critical]
report = dict(checkedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(), origin=base,
              sourceCommit=manifest.get('sourceCommit'), resources=resources, criticalRepeat=repeat,
              limitations='One cloud network route, not the owner desktop. No proof against intermittent resets there.')
output = Path(args.output)
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(report, ensure_ascii=False, indent=2))
failures = [item for item in resources + repeat if item.get('error') or item.get('matches') is False]
print(json.dumps(dict(resources=len(resources), failures=failures, repeatRequests=len(repeat))))
raise SystemExit(1 if failures else 0)
