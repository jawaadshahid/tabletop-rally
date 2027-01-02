import * as pc from 'playcanvas'

// A bank of roof lights, projected in world space so light travels over cars
// and vertical faces too. This device belongs to the standalone Loft page.
// No screen quad, texture fetches, shadow maps or additional lights.
export function daylight(app:pc.Application) {
  const chunks=pc.ShaderChunks.get(app.graphicsDevice,'glsl')
  const end=chunks.get('endPS')
  const emission='gl_FragColor.rgb += litArgs_emission;'
  if(end?.includes(emission)) chunks.set('endPS',end.replace(emission,`
    vec2 loftFloor = vPositionW.xz - vec2(.38,.61) * vPositionW.y;
    float along = loftFloor.x - loftFloor.y * .55;
    float pane = abs(fract(along / 945.0 + .02) - .5) * 945.0;
    float glow = 1.0 - smoothstep(116.0, 450.0, pane);
    float bar = 1.0 - smoothstep(3.0, 33.0, abs(pane - 99.0));
    float beam = (1.0 - smoothstep(160.0, 230.0, pane)) * (1.0 - .76 * bar);
    float edge = smoothstep(140.0, 490.0, abs(loftFloor.y));
    gl_FragColor.rgb *= mix(vec3(.66,.76,.96), vec3(1.28,1.28,1.24), glow)
                      + beam * vec3(.67,.60,.43) - edge * .19;
    ${emission}`))
  const sun=new pc.Entity()
  sun.addComponent('light',{ type:'directional',color:new pc.Color(1,.97,.92),intensity:1.36 })
  sun.setEulerAngles(-55,30,0)
  app.root.addChild(sun)
  app.scene.ambientLight.set(.52,.56,.63)
  return sun
}
