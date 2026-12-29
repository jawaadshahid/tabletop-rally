"""Runs one of the art scripts where Blender is a Python module and not a program: python3 art/bedroom/run.py art/bedroom/build_bedroom_art.py -- --quick"""
import sys

import bpy  # noqa: F401  (first: it brings bmesh and mathutils with it)
import runpy

script = sys.argv[1]
sys.argv = [script, *sys.argv[2:]]
runpy.run_path(script, run_name="__main__")
