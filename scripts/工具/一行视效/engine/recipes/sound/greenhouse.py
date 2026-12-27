"""Foley for flower/scene.mjs. Usage: python3 -B greenhouse.py plan.json track.wav"""
import sys,json
from pathlib import Path
cfg=json.loads(Path(sys.argv[1]).read_text())['controls']
import numpy as np
from field import Field, pi, sr, smooth, t

s = Field(104)
x = t(9)
for side in (-.81,.81):
    # Low air pressure, high moisture and tiny nocturnal insects behind glass.
    s.add(0, .009*s.noise(x,70,260)+.004*s.noise(x,730,3820),side)
    for _ in range(17):
        a = s.u(0,8.5)
        z = t(s.u(.11,.32))
        env = np.sin(pi*z/z[-1])**2 * (.5+.5*np.sin(2*pi*s.u(17,31)*z))**4
        f = s.u(4300,6150)
        s.add(a, .012*env*s.noise(z,f,f+410),side)
    s.puff(.12,1.3,1.48,.031,137,1360,side)
    s.puff(3.43,2.4,2.71,.039,134,1620,side)

# Arc from left to right, turn back over the bud. 51 rad/s follows both hinge rotations.
x = t(3.1)
p = np.interp(x,[0,.39,.69,1.15,1.6,2.05,2.35,2.79,3.09],
                 [-.65,-.22,.28,.66,.51,.39,.19,0,0])
phase = 51*x
flap = (.5+.5*np.sin(phase))**3 + .45*(.5-.5*np.sin(phase))**5
near = (.65+.26*np.cos(4*x)+.12*np.sin(x*8)) * smooth(3.09,2.82,x)
pressure = np.cumsum(2*pi*(319+48*np.sin(4.4*x)+16*np.sin(phase)+6*s.noise(x,26,75))/sr)
v = .035*np.sin(pressure)+.012*np.sin(2.1*pressure)+.059*s.noise(x,980,2330)
s.add(0,near*((.46+.67*flap)*v + .028*flap*s.noise(x,2100,6460)),p)
s.puff(.05,.54,.45,.043,660,2010,.02,.61)
s.puff(1.97,.67,.32,.042,840,2680,.34,-.35)

# Tail sparkles are sub-50 ms scintillations, not pitched notes.
for _ in range(50):
    at = s.u(.15,2.9)
    z = t(.052)
    f = s.u(3350,9180)
    s.add(at,.047*s.noise(z,f,f+450)*np.exp(-92*z)*smooth(0,.002,z),p[int(at*sr)])

# Arrival, core exposure, light travelling through the petals.
z = t(.81)
s.add(2.79, .102*(np.sin(2*pi*(74*z + 1.83*(1-np.exp(-48*z)))) + .44*s.noise(z,70,270))
      *np.exp(-5.35*z)*smooth(0,.035,z))
# Distinct reflections in thin glass, dispersed in the distant roof.
for _ in range(84):
    at = s.u(2.89,6.42)
    w=t(.47)
    center=s.u(2620,7720)
    sheen = np.sin(2*pi*w*(center+9*np.sin(18*w))) * np.exp(-w*14)*smooth(0,.022,w)
    s.add(at,s.u(.003,.024)*sheen,s.u(-.8,.8))
s.puff(2.79,.132,.58,.056,1320,4100)
s.puff(2.79,.42,1.68,.068,170,490)
s.puff(2.82,.57,1.3,.054,1210,3540,.02,.3)
s.puff(2.91,1.31,1.10,.021,3550,9710)
# The three whorls overlap. Paper-thin creasing much closer than the room.
for layer, count in enumerate((6,6,5)):
    for i in range(count):
        pan = .8*np.cos(i*2*pi/count+layer*.55)
        start = cfg["openStart"]+layer*.29+s.u(.02,.19)
        s.puff(start,1.68,1.67,.012,420,1530,pan)
        s.puff(start+.15,1.45,1.54,.010,1550,5560,pan)
        for _ in range(11):
            at = start+s.u(.1,2.82)
            s.puff(at,.003,s.u(.026,.097),s.u(.014,.058),s.u(400,1500),s.u(2010,6290),pan)
s.puff(4.32,.92,1.3,.058,96,239)
s.puff(5.43,.39,.62,.026,343,822)

# Grain release seconds supplied by the rendered rig.
for i,release in enumerate(cfg['releaseTimes']):
    side=(-.605,.596,.01,-.42,.38,0)[i]
    z=t(.24)
    s.add(release,.046*(.61*s.noise(z,1210,5850)+s.noise(z,465,1160))*
          smooth(0,.002,z)*np.exp(-44*z),side*.5)
    s.puff(release,.064,.27,.039,460,1830,side*.47)
    s.puff(release+.28,1.50+.12*i,1.05,.036,570,2720,side*.67,.22*side)
    s.puff(release,2.06+.037*i,.64,.063,96,660,side*.85,.13*side)
    s.puff(release+.57,1.53,.56,.023,1690,6350,side*.88)
s.export(Path(sys.argv[2]),.45,.77,5700)
