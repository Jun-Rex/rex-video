"""Export Jun-Rex/rex-vfx pc-to-rocket geometry and static transforms, no rendering.
blender -b -t 2 --factory-startup --python-exit-code 1 -P export_rex.py
Required suffix: -- /path/to/rex-vfx /path/to/rex.json
Needs SciPy inside Blender or in python3 on PATH (for one copper pipe).
"""
from pathlib import Path
import json
import os
import subprocess
import sys
from types import ModuleType

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if len(args) != 2: raise SystemExit('export_rex.py -- REX_VFX NEW_REX_JSON')
repo, out = map(Path, args)
if out.exists(): raise FileExistsError(out)
sys.dont_write_bytecode = True
sys.path.insert(0, str(repo.resolve() / 'skills' / 'pc-to-rocket' / 'source'))

import geo
import motion
import parts

# Blender doesn't normally bundle SciPy. Preserve the source pipe() function
# and use host Python only for its one CubicSpline call.
try:
    from scipy.interpolate import CubicSpline
except ModuleNotFoundError:
    def host_spline(x, y):
        def evaluate(t):
            command = ('import json,sys;from scipy.interpolate import CubicSpline;'
                       'x,y,t=json.load(sys.stdin);print(json.dumps(CubicSpline(x,y)(t).tolist()))')
            result = subprocess.check_output(
                [os.environ.get('REX_PYTHON', 'python3'), '-EBP', '-c', command],
                text=True, input=json.dumps([v.tolist() for v in (x, y, t)]))
            return np.asarray(json.loads(result))
        return evaluate
    interp = ModuleType('scipy.interpolate')
    interp.CubicSpline = host_spline
    sys.modules['scipy.interpolate'] = interp

# Geometry, UVs and shader constants can be exported without generating PNGs.
def placeholder(name, raw=False):
    return bpy.data.images.get(name) or bpy.data.images.new(name, width=1, height=1)

geo._img = placeholder


def material(m):
    shader = next((node for node in m.node_tree.nodes if node.type == 'BSDF_PRINCIPLED'), None)
    if shader is None:
        assert m.name == 'glass'
        return dict(color=[.93, .96, .97], metalness=0, roughness=.04, opacity=.08)
    s = shader.inputs
    data = dict(color=[round(v, 4) for v in s['Base Color'].default_value[:3]],
                metalness=round(s['Metallic'].default_value, 4),
                roughness=round(s['Roughness'].default_value, 4))
    if m.name in ('screen', 'keys', 'pcb', 'chip'):
        data['texture'] = {'screen': 'wall'}.get(m.name, m.name)
    return data


def rounded(vec, places):
    return tuple(round(v, places) for v in vec)


def mesh_data(name):
    mesh = geo.get(name)
    mesh.calc_loop_triangles()
    prepared = {}
    uv = mesh.uv_layers.active
    data = dict(p=[], n=[], i=[], mats=[m.name for m in mesh.materials], groups=[])
    if uv:
        data['uv'] = []
    # Split a vertex only at a normal or UV seam. Keep Blender's triangulation
    # and map material ranges directly to Three.js BufferGeometry.addGroup.
    normals = mesh.corner_normals
    for tri in mesh.loop_triangles:
        slot = tri.material_index
        if not data['groups'] or slot != data['groups'][-1][2]:
            data['groups'].append([len(data['i']), 0, slot])
        data['groups'][-1][1] += 3
        for loop in tri.loops:
            v = mesh.loops[loop].vertex_index
            normal = rounded(normals[loop].vector, 5)
            texture = rounded(uv.data[loop].uv, 7) if uv else ()
            key = v, normal, texture
            if key not in prepared:
                prepared[key] = len(prepared)
                data['p'].extend(rounded(mesh.vertices[v].co, 6))
                data['n'].extend(normal)
                if uv:
                    data['uv'].extend(texture)
            data['i'].append(prepared[key])
    if name.startswith('key'):
        k = geo.KEYS[int(name[3:])]
        data['key'] = {field: k[field] for field in ('label', 'tone', 'w', 'h')}
    return data


def export():
    source = parts.build_parts()
    assert len(source) == 2082 and [p['id'] for p in source] == list(range(2082))
    meshes = {name: mesh_data(name) for name in sorted(set(p['mesh'] for p in source))}
    poses = ('home', 'hover', 'rocket')
    records = []
    for p in source:
        record = {k: p[k] for k in ('id', 'mesh', 'kind')}
        record['order'] = round(p['order'], 7)
        record['mass'] = motion.MASS.get(p['kind'], .08)
        for pose in poses:
            record[pose] = p[pose].round(8).ravel().tolist()
        records.append(record)
    data = dict(meshes=meshes, parts=records,
                materials={name: material(m) for name, m in geo._mat.items()},
                burst=motion.burst(np.arange(45)).round(8).tolist())
    text = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(text, encoding='utf-8')
    print(f'{out}: {out.stat().st_size} bytes, {len(records)} parts, {len(meshes)} meshes')
    print('Triangles per pose:', sum(len(meshes[p['mesh']]['i']) // 3 for p in source))
    for pose in poses:
        points = []
        for p in source:
            vertices = np.reshape(meshes[p['mesh']]['p'], (-1, 3))
            M = p[pose]
            points.append(vertices @ M[:3, :3].T + M[:3, 3])
        xyz = np.concatenate(points)
        print(pose, xyz.min(0).round(3), xyz.max(0).round(3))


if __name__ == '__main__':
    export()
