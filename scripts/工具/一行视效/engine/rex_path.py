"""Bake original poses up to frame 333 (before smoke), in original part order."""
import sys, types
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(sys.argv[1]).resolve()/'skills/pc-to-rocket/source'))
sys.modules['bpy']=types.ModuleType('bpy')
import motion
with open(sys.argv[2],'xb') as out:
    for t in np.linspace(0,333,270):
        m=motion.pose(float(t))
        assert m.shape==(2082,4,4) and np.isfinite(m).all()
        out.write(m[:,:3,:].astype('<f4').tobytes())
