"""Offline only. Read the user's REFPROP installation, print SI check points to stdout."""
import ctypes as c
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
rp = c.WinDLL(str(root / 'REFPRP64.DLL'))
I, F, vec = c.c_int, c.c_double, c.c_double * 20
ref = c.byref
err, msg = I(), c.create_string_buffer(255)

def call(name, *args):
    fn = getattr(rp, name + 'dll')
    fn.restype = None
    fn(*(ref(a) for a in args), ref(err), msg, 255)
    if err.value:
        raise RuntimeError((name, err.value, msg.value))

def setup(files, fractions):
    names = '|'.join(str(root / 'fluids' / (i+'.FLD')) for i in files)
    mix = str(root / 'fluids' / 'HMX.BNC')
    rp.SETUPdll(ref(I(len(files))), names.encode().ljust(10000), mix.encode().ljust(255),
                b'ASH', ref(err), msg, 10000, 255, 3, 255)
    if err.value:
        raise RuntimeError((files, err.value, msg.value))
    z, mw = vec(), F()
    rp.XMOLEdll(vec(*fractions), z, ref(mw))
    return z, mw.value

def point(fluid, z, mw, p_kpa, temperature=None, kph=None):
    p, t = F(p_kpa), F(temperature or 0)
    x, y = vec(), vec()
    d, dl, dv, q, e, h, s, cv, cp, w, eta, tcx = (F() for _ in range(12))
    if kph:
        call('SATP', p, z, I(kph), t, dl, dv, x, y)
        d = dl if kph == 1 else dv
        rp.THERMdll(ref(t), ref(d), z, ref(F()), ref(e), ref(h), ref(s), ref(cv), ref(cp), ref(w), ref(F()))
    else:
        call('TPFLSH', t,p,z,d,dl,dv,x,y,q,e,h,s,cv,cp,w)
        if 0 <= q.value <= 1:
            raise ValueError('TP check point must be single phase')
    call('TRNPRP', t,d,z,eta,tcx)
    return dict(fluid=fluid, P=p.value*1000, kph=kph, T=t.value, H=h.value*1000/mw,
                S=s.value*1000/mw, D=d.value*mw, C=cp.value*1000/mw,
                V=eta.value*1e-6, L=tcx.value)

rp.SETUPdll(ref(I(-1)),b' '*10000,b' '*255,b'ASH',ref(err),msg,10000,255,3,255)
result = dict(version=err.value, states=[])
for fluid, files, fractions in [('R32',['R32'],[1]),('R134a',['R134A'],[1]),
                                ('R410A',['R32','R125'],[.5,.5])]:
    z,mw = setup(files,fractions)
    for kph in [1,2]:
        result['states'].append(point(fluid,z,mw,1000,kph=kph))
    for t in [270,330]:
        result['states'].append(point(fluid,z,mw,1000,temperature=t))
print(json.dumps(result))
