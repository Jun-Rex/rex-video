"""Foley for the marble chain. Run python3 -B rigid.py events.json track.wav plan.json."""
import json
import sys
from pathlib import Path

import numpy as np
from field import Field, pi, sr, smooth, t

base = Path(__file__).parent
source = Path(sys.argv[1])
opts=json.loads(Path(sys.argv[3]).read_text())['controls']
events = json.loads(source.read_text())['cues']
s = Field(317)
roll_end = events[0]['videoSeconds']-.026
# Stereo room tone, felt more than heard.
for side in (-.83,.83):
    x=t(9)
    s.add(0,.012*s.noise(x,54,240)+.002*s.noise(x,880,2410),side)

# A glass marble gathers speed on a smooth track, soft grit under the wheel.
x = t(roll_end)
v = .045+.955*smooth(-.17,2.47,x)
rough = .68+.21*s.noise(x,16,48)+.087*s.noise(x,61,160)
phase = 2*pi*np.cumsum(96+187*v+6*rough)/sr
roll = .055*s.noise(x,82,247) + .037*s.noise(x,430,875) + .011*np.sin(phase)
roll += .024*v*s.noise(x,1790,2850) + .010*np.sin(phase*2.67)
s.add(0,roll*rough*np.sqrt(v)*smooth(roll_end,roll_end-.027,x),-.4*smooth(0,roll_end,x))
for u in np.sqrt(s.u(0,1,137)):
    z = t(.044)
    s.add(u*(roll_end-.02),s.u(.017,.042)*u*s.noise(z,600,4100)*smooth(0,.0007,z)*np.exp(-176*z),-.2*u)
s.puff(.33,2.11,.37,.092,45,176,-.19)
s.puff(1.18,1.21,.48,.051,163,617,-.31)
# Small camera moves are supported by passing air without adding extra hits.
s.puff(3.19,1.37,1.61,.032,71,276,0,.29)
s.puff(5.89,.656,.20,.044,75,440,-.11,.38)


def click(at, pan, scale, bead=False, underwater=False):
    x=t(.39)
    r=s.u(.958,1.038)
    # Different modes for the block, the thin plate it rests on and the bead.
    modes=[(391,81,.33),(1138,78,.17),(2374,125,.19),(4187,138,.095)]
    if bead:
        modes.extend([(3055,29,.15),(7251,43,.046)])
    if underwater:
        modes=[(172,16,.57),(377,28,.42),(627,55,.16)]
    y=sum(np.sin(2*pi*x*f*r)*np.exp(-k*x)*gain for f,k,gain in modes)
    y += .41*s.noise(x,228,703)*np.exp(-41*x)
    y += .42*s.noise(x,880,1150 if underwater else 5240)*np.exp(-145*x)
    s.add(at,scale*y*smooth(0,.00035,x),pan)
    if not underwater:
        s.add(at+s.u(.021,.035),.22*scale*s.noise(x,325,1310)*np.exp(-76*x)*smooth(0,.0005,x),pan*.94)


def bubble(at,pan,diameter,pressure,air):
    x=t(.18)
    f=51/diameter
    mode=np.sin((2*pi*f)*x*(1+.23*smooth(.0,.026,x)))
    pop = .50*mode*np.exp(-67*x)+.57*s.noise(x,145,2070)*np.exp(-124*x)
    pop += air*s.noise(x,1450,8630)*np.exp(-197*x)
    s.add(at,pressure*pop*smooth(0,.0008,x),pan)


# Wet shader centers and radii in template.mjs, sorted by activation time.
lens = iter([(.32,.012),(.17,.083),(.093,.023),(.358,.023),(.79,.069),(.64,.024),
             (.91,.013),(.47,.033),(.9,.018),(.638,.044)])
for cue in events:
    when=cue['videoSeconds']
    kind=cue['event']
    if kind=='tile':
        tile=cue['b']
        pan=float(np.interp((tile-1)/max(1,opts['count']-1),np.linspace(0,1,11),[-.067,.36,-.045,.002,.036,.07,.105,.115,.142,.156,-.42]))
        level=.31+.115*np.sqrt(cue['firstStepNormalNs']/.00762)
        click(when,pan,level,tile==1)
        s.puff(when,.075,.124,.044,170,695,pan,.12)
    elif kind=='water':
        # Initial displacement, crown break, late spray falling back on the pool.
        z=t(.95)
        body=np.sin(2*pi*(46*z+2.03*(1-np.exp(-51*z))))
        s.add(when,.32*(body+.68*s.noise(z,71,238))*smooth(0,.002,z)*np.exp(-8*z))
        s.add(when,.073*s.noise(z,357,3090)*smooth(0,.004,z)*np.exp(-5*z))
        s.puff(when,.157,.63,.103,148,1215)
        for side in (-.57,.57):
            s.puff(when,.25,.68,.049,1225,6260,side)
            s.puff(when+.81,.62,.79,.036,520,2930,side)
        for i in range(219):
            age=s.u(.027,2.17)
            pressure=s.u(.031,.127)*(.41+.54*np.cos((age-.23)*4.95)**4)*np.exp(-.3*age)
            bubble(when+age,s.u(-.96,.96),s.u(.025,.19),pressure,.46)
    elif kind=='basin':
        click(when,-.09,.47,underwater=True)
    elif kind=='lens':
        pos,size=next(lens)
        bubble(when,(pos-.5)*1.75,size*1.54,.112+.122*size/.083,.47)

if opts.get('direction')=='left': s.stereo=s.stereo[:,::-1].copy()
s.export(Path(sys.argv[2]),.31,.435,3920)
