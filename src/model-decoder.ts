import { meshoptInitialize } from 'playcanvas'
import { MeshoptDecoder } from 'meshoptimizer/decoder'

// The room models are packed by scripts/compress-models.mjs to make them a smaller download. This gives the engine what it needs to
// unpack them, and has to run before the first one loads: import this file wherever a room model is loaded. A model that was not packed
// still loads as before.
meshoptInitialize({ decoder: MeshoptDecoder })
