import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
script=(root/'scripts/install-push-owner.sh').read_text()
start=script.index('def apply_push_patches(')
end=script.index('\ns=apply_push_patches(',start)
ns={}
exec(script[start:end],ns)
apply=ns['apply_push_patches']
patches=json.loads((root/'scripts/push-gas-patches.json').read_text())
original=(root/'gas/gcs-live-candidate/Code.gs').read_text()
installed=apply(original,patches)
assert installed!=original
assert apply(installed,patches)==installed
for x in patches:
    for bad in (installed+'\n'+x['from'],installed+'\n'+x['to'],installed.replace(x['to'],'',1)):
        try: apply(bad,patches)
        except AssertionError: pass
        else: raise AssertionError('unsafe patch accepted')
print('PASS: first installation, repeat installation, ambiguous or missing anchors rejected')
