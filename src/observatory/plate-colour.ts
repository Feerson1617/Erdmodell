// The red channel is a display class for the resolved polygon, independent of land cover.
export const plateColour = `
vec3 plateColour(vec3 mask, float continent, float selected, float light) {
  float code = floor(mask.r * 255. + .5);
  vec3 tone = .5 + .5*cos(code * 2.4 + vec3(0.,2.1,4.2));
  vec3 water = vec3(.105,.205,.28) + tone * vec3(.16,.12,.15);
  if (code < .5) water = vec3(.15,.23,.27);
  vec3 land = vec3(.62,.60,.44) + tone * vec3(.13,.13,.12);
  vec3 surface = mix(water, land, continent);
  surface = mix(surface, vec3(.65,.44,.38), mask.b * .25);
  surface = mix(surface, vec3(.93,.60,.35), selected*.65);
  surface *= .76 + .28*light;
  return mix(surface, vec3(1.,.84,.49), smoothstep(.08,.70,mask.g));
}`;
