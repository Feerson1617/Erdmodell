import * as T from "three";
import { Stage, vec } from "./stage";

export const eruptionPhases = [
  [0, "Vor dem Ausbruch"], [.22, "Magmenaufstieg und Gasfreisetzung"],
  [.40, "Beginn der Eruption"], [.62, "Explosive Eruption"],
  [.82, "Ablagerung"], [.97, "Abklingen"],
] as const;
const tau = 2 * Math.PI;
const fract = (x: number) => x - Math.floor(x);
const rand = (i: number) => fract(Math.sin(i * 127.1 + 34.8) * 43758.5453);
const fade = (x: number) => x * x * (3 - 2 * x);
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = fade(fract(x)), v = fade(fract(z));
  const row = (n: number) => T.MathUtils.lerp(rand(i + n * 79), rand(i + 1 + n * 79), u);
  return T.MathUtils.lerp(row(j), row(j + 1), v);
}
function surface(x: number, z: number) {
  const a = Math.atan2(z,x), r = Math.hypot(x,z);
  const k = r * (1 + .055*Math.sin(3*a+.4) + .032*Math.sin(7*a));
  const flank = 3.55*Math.pow(Math.max(0, 1-k/5.15), 1.75);
  const rim = .43 + .045*Math.sin(4*a) + .018*Math.cos(9*a);
  const crater = r < rim ? 1.14*Math.pow(1-r/rim, .70) : 0;
  const gulley = Math.pow(.5+.5*Math.cos(a*24+1.6*Math.sin(a*7)+k*.8),5);
  const apron = Math.min(1,r*.68);
  return flank - crater - .24*gulley*apron*Math.exp(-k*.35) +
    apron*(.27*noise(x*1.3,z*1.3)+.09*noise(x*4.4,z*4.4)+.036*noise(x*12,z*12)) +
    .35*fade(Math.min(1,Math.max(0,(r-4)/3)))*noise(x*.7,z*.7);
}
function terrain(s: Stage, cut: boolean) {
  const positions:number[]=[], colors:number[]=[], ashCover:number[]=[], indices:number[]=[];
  const count = cut ? 132 : 264, rings = cut ? 118 : 156, color = new T.Color();
  const forest = new T.Color(0x394b39), ash = new T.Color(0x665a50), scoria = new T.Color(0x706057);
  for(let j=0;j<=rings;j++) for(let i=0;i<=count;i++) {
    const a= (cut ? Math.PI : tau)*i/count*(cut?-1:1), r=j<=118?7.5*j/118:7.5+(j-118)*.26;
    const x=r*Math.cos(a), z=r*Math.sin(a);
    const hills=cut?0:T.MathUtils.smoothstep(r,6,13)*(.10+1.6*noise(x*.19+12,z*.19+4)+.48*noise(x*.61,z*.61));
    const h=surface(x,z)+hills;
    positions.push(x,h,z);
    const patch=noise(x*1.6,z*1.6), grit=noise(x*22,z*22);
    color.copy(forest).lerp(ash, T.MathUtils.clamp((h-.46+patch*.65)*.85,0,1))
      .lerp(scoria, Math.min(1,h*.26)).multiplyScalar(.66+.40*patch+.46*grit);
    if(r < .43) color.multiplyScalar(.47+.55*r);
    colors.push(color.r,color.g,color.b);
    // Most fallout settles downwind, with a thinning, irregular deposit.
    const lee=Math.exp(-((x-1.6)**2)/6-(z*z)/1.9);
    ashCover.push(lee*(.55+.45*patch));
    if(i && j) { const d=j*(count+1)+i, b=d-count-1;
      if(cut) indices.push(b-1,d-1,d,b-1,d,b);
      else indices.push(b-1,d,d-1,b-1,b,d); }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3)); geo.setIndex(indices);geo.computeVertexNormals();
  const land=s.mesh(geo,0xffffff,"Vulkankegel"); land.material.vertexColors=true;
  geo.setAttribute("ashCover",new T.Float32BufferAttribute(ashCover,1));
  const settledAsh={value:0};
  land.material.onBeforeCompile=shader=>{
    shader.uniforms.settledAsh=settledAsh;
    shader.vertexShader="attribute float ashCover; uniform float settledAsh;\n"+shader.vertexShader.replace(
      "#include <color_vertex>","#include <color_vertex>\n vColor.rgb=mix(vColor.rgb,vec3(0.23,0.22,0.21),ashCover*settledAsh);");
  };
  s.animate(t=>{settledAsh.value=T.MathUtils.smoothstep(t,.62,.91);});
}
function band(s:Stage, xs:number[], upper:(x:number)=>number, lower:(x:number)=>number, color:number,name:string,z=0) {
  const pos:number[]=[],idx:number[]=[];
  for(const [i,x] of xs.entries()) {
    pos.push(x,upper(x),z,x,lower(x),z);
    if(i)idx.push(2*i-2,2*i-1,2*i,2*i,2*i-1,2*i+1);
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  return s.mesh(g,color,name);
}
function pipe(s:Stage,points:T.Vector3[],r:number,col:number,name:string) {
  return s.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),32,r,8,false),col,name);
}
function section(s:Stage) {
  const xs=Array.from({length:301},(_,i)=>(i-150)*.05);
  const base=(x:number)=>-.50+.052*Math.sin(2*x);
  band(s,xs,base,()=>-2,0x554b47,"Umgebendes Gestein");
  const level=(x:number,i:number)=>T.MathUtils.lerp(base(x),surface(x,0),i/15)+
    Math.sin(Math.PI*i/15)*.055*Math.sin(x*2.7+i*.75);
  for(let i=0;i<15;i++)band(s,xs,x=>level(x,i+1),x=>level(x,i),
    [0x715346,0xa58266,0x564f4b,0x947b6d,0x665851][i%5],"Lava- und Auswurfschichten");
  const res=s.mesh(new T.IcosahedronGeometry(1,3),0x935e4d,"Magmareservoir");
  res.scale.set(1.05,.42,.13);res.position.set(-.35,-1.25,.04);
  const crystals=new T.InstancedMesh(new T.IcosahedronGeometry(.05,0),new T.MeshStandardMaterial({color:0x584e4c}),130);
  const m=new T.Object3D();
  for(let i=0;i<130;i++){const a=tau*rand(i),r=Math.sqrt(rand(i+200));
    m.position.set(-.35+Math.cos(a)*r,-1.25+.39*Math.sin(a)*r,.055+.13*Math.sqrt(1-r*r));
    m.rotation.z=a;m.scale.set(.5+rand(i+8),1.2,1);m.updateMatrix();crystals.setMatrixAt(i,m.matrix);}
  s.scene.add(crystals);
  const path=[vec(-.30,-1.17,.08),vec(.04,-.35,.07),vec(-.08,.55,.06),vec(.09,1.43,.04),vec(0,surface(0,0),.02)];
  pipe(s,path,.105,0x514344,"Förderschlot");
  for(const side of [-1,1]) pipe(s,[path[1],vec(side*.63,.33,.06),vec(side*1.31,.63,.05),vec(side*1.74,1.06,.04)],.035,0x825c52,"Magmatische Gänge");
  const ascent=pipe(s,path.map(p=>p.clone().add(vec(0,0,.09))),.048,0xca6849,"Magma");
  s.animate(t=>{const g=ascent.geometry;g.setDrawRange(0,Math.floor((g.index?.count??0)*Math.min(1,.08+t*2.8)/6)*6);});
  s.label(vec(0,1.30,.15),"Förderschlot","Im Schlot steigen Magma, Gas und ausgeworfenes Material zum Krater auf.");
  s.label(vec(-.51,-1.3,.16),"Magmareservoir","Zwischen heißen Kristallen und festem Gestein befindet sich Schmelze.");
  s.label(vec(-.16,-.67,.17),"Magma","Unter der Oberfläche enthält Magma Schmelze, Kristalle und gelöste Gase.");
  s.label(vec(1.3,.64,.06),"Magmatische Gänge","Magma dringt in Spalten ein und kann dort erstarren.");
  s.label(vec(-1.6,.86,.04),"Lava- und Auswurfschichten","Lavaströme und lockeres Auswurfmaterial vieler Ausbrüche bilden den Kegel.");
  s.label(vec(3.2,-1,.02),"Umgebendes Gestein","Der Vulkan wächst auf älterem Gestein.");
}
function plumeMap() {
  const cv=document.createElement("canvas");cv.width=cv.height=128;
  const ctx=cv.getContext("2d")!, im=ctx.createImageData(128,128);
  for(let y=0;y<128;y++) for(let x=0;x<128;x++){
    const u=(x-63.5)/62,v=(y-63.5)/62;
    const n=.52*noise(u*3.4+5,v*3.4)+.30*noise(u*8,v*8)+.18*noise(u*21,v*21);
    const edge=1-Math.hypot(u,v)+.55*(n-.55);
    const k=4*(y*128+x), light=144-40*u-33*v+86*(n-.45);
    im.data[k]=light+6;im.data[k+1]=light+3;im.data[k+2]=light;im.data[k+3]=255*fade(T.MathUtils.clamp(edge*3,0,1));
  }
  ctx.putImageData(im,0,0); const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;return tex;
}
function eruption(s:Stage) {
  const tex=plumeMap(), vent=surface(0,0)+.16, billows:T.Sprite[]=[];
  for(let i=0;i<84;i++){
    const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false,rotation:rand(i)*tau}));
    sprite.name="Asche und vulkanische Gase";s.scene.add(sprite);billows.push(sprite);
  }
  const stones=new T.InstancedMesh(new T.DodecahedronGeometry(.041,0),new T.MeshStandardMaterial({color:0x473b37}),64);
  stones.name="Ausgeworfenes Gestein";s.scene.add(stones);
  const m=new T.Object3D();
  s.animate(t=>{
    const power=T.MathUtils.smoothstep(t,.12,.58)*(1-.93*T.MathUtils.smoothstep(t,.66,1));
    for(let i=0;i<billows.length;i++){
      const b=billows[i], u=fract(t*3.5+i/billows.length), a=tau*rand(i+14);
      const spread=.08+(.13+1.25*u*u)*power;
      b.visible=t>.12 && u<Math.min(1,(t-.12)*4.5);
      b.position.set(u*u*1.32*power+Math.cos(a)*spread*rand(i+8),vent+u*(1.3+3.08*power),Math.sin(a)*spread*rand(i+53));
      const size=(.26+u*(.65+power*1.08))*(.77+.52*rand(i+93));
      b.scale.set(size*(.88+.42*u),size,1);b.material.opacity=(.28+.47*power)*(1-u*.58);
      b.material.color.setScalar(.88+.12*u-.34*power*(1-u));
    }
    stones.visible=t>.31&&t<.94;
    for(let i=0;i<64;i++){const u=fract(t*6+rand(i)),a=tau*rand(i+80),r=u*(1.1+rand(i+19)*1.5);
      const x=Math.cos(a)*r,z=Math.sin(a)*r,h=vent+.56+4.8*power*u*(1-u)-1.9*u*u;
      m.position.set(x,Math.max(surface(x,z)+.02,h),z);m.rotation.set(a,u*8,a+u);m.scale.set(.32+.8*rand(i+12),.34+.85*rand(i+22),.34+.78*rand(i+32));m.updateMatrix();stones.setMatrixAt(i,m.matrix);}
    stones.instanceMatrix.needsUpdate=true;
  });
  s.label(vec(.45,4.35,0),"Asche und vulkanische Gase","Gas und feine Gesteinspartikel steigen über dem Krater auf. Wind kann die Asche verfrachten.",t=>t>.32&&t<.94);
}

export function stratovolcano(s:Stage) {
  const cut=s.view==="stratoCut";
  s.scene.background=new T.Color(cut?0x25363d:0xaebfc4);
  if(!cut)s.scene.fog=new T.Fog(0xaebfc4,19,40);
  s.halfWidth=cut?6.6:6.3;s.halfHeight=cut?5.0:4.85;
  s.look(cut?1.2:4.2,cut?3.9:7.55,17,cut?2.45:3.37);s.duration=29;
  terrain(s,cut);if(cut)section(s);
  // A solidified lava tongue records a previous eruption on this flank.
  const lava=(u:number)=>{const x=.37+u*2.5,z=(cut?-.22:.22)+.22*Math.sin(5*u);return vec(x,surface(x,z)+.028,z);};
  const verts:number[]=[], facets:number[]=[];
  for(let i=0;i<64;i++){
    const u=i/63,c=lava(u),half=.012+.102*Math.pow(Math.sin(Math.PI*u),.6)*(.62+.38*noise(u*18,6));
    for(const side of [-1,0,1]) {
      const z=c.z+side*half;verts.push(c.x,surface(c.x,z)+.018+(side===0?.025:0),z);
    }
    if(i)for(const d of [0,1]){const k=i*3+d;facets.push(k-3,k-2,k,k,k-2,k+1);}
  }
  const tongue=new T.BufferGeometry();tongue.setAttribute("position",new T.Float32BufferAttribute(verts,3));tongue.setIndex(facets);tongue.computeVertexNormals();
  s.mesh(tongue,0x443b37,"Lava");
  s.label(lava(.75),"Lava","Magma heißt an der Erdoberfläche Lava. Diese dunkle Zunge ist nach einem früheren Ausbruch erstarrt.");
  s.label(vec(.41,surface(.41,0),0),"Krater","Die trichterförmige Öffnung liegt am Gipfel.");
  s.label(vec(-2,surface(-2,0),0),"Vulkankegel","An den Flanken lagern sich Material aus der Eruptionssäule und Lava ab.");
  eruption(s);
  s.explain(t=>eruptionPhases.filter(([v])=>v<=t+.001).at(-1)![1]+" · Qualitativer Beispielablauf. Dauer und Reihenfolge können bei realen Ausbrüchen abweichen.");
}
export function arcSection(s:Stage) {
  s.scene.background=new T.Color(0x29414a);s.halfWidth=6.9;s.halfHeight=3.45;s.look(.54,1.6,17,-.55);s.duration=18;
  const xs=Array.from({length:167},(_,i)=>-6.64+i*.08);
  const trench=-2.4;
  const slab=(x:number)=>.38-.28*Math.exp(-((x-trench)**2)/.29)-.53*Math.max(0,x-trench);
  const upper=(x:number)=>.36-.26*Math.exp(-((x-trench)**2)/.36)+.55*T.MathUtils.smoothstep(x,trench,1)+.07*Math.sin(2*x);
  band(s,xs,upper,()=>-3.65,0xa6755b,"Mantelkeil");
  const plateXs=xs.filter(x=>slab(x)>-3.65);
  band(s,plateXs,slab,x=>Math.max(-3.65,slab(x)-.38),0x476879,"Ozeanische Platte",.03);
  band(s,plateXs,slab,x=>Math.max(-3.65,slab(x)-.07),0x5f9a9f,"Ozeankruste",.05);
  const right=xs.filter(x=>x>=trench),left=xs.filter(x=>x<0);
  band(s,right,upper,x=>Math.max(slab(x),upper(x)-.72),0x8c7b65,"Oberplatte",.06);
  band(s,left,()=>.58,x=>x<trench?slab(x):Math.min(.58,upper(x)),0x4e8d9e,"Meer",.08);
  const centre=2.1, island=xs.filter(x=>Math.abs(x-centre)<1.8);
  band(s,island,x=>upper(x)+surface((x-centre)*3,0)*.35,upper,0x756351,"Vulkanbogen",.08);
  const flow=(ox:number,k:number)=>vec(ox+.24*k,slab(ox)+.15+.81*k,.15);
  for(let i=0;i<23;i++){
    const x=-.04+i*.089, p=s.dot(flow(x,0),0x84e3df,.045,"Fluide");
    s.animate(t=>p.position.copy(flow(x,fract(t*3+rand(i+133)))));
  }
  for(let i=0;i<31;i++){
    const x=.67+rand(i)*1.42,y=slab(x)+.27+rand(i+50)*.44;
    s.dot(vec(x,y,.10),0xc77a43,.045+rand(i+6)*.034,"Partielle Schmelze");
  }
  const conduit=[vec(1.18,-1.2,.10),vec(1.73,-.49,.12),vec(1.78,.17,.13),vec(2.10,1.68,.13)];
  pipe(s,conduit,.04,0xc17b4f,"Magmenaufstieg");
  const curve=new T.CatmullRomCurve3(conduit);
  for(let i=0;i<7;i++){const p=s.dot(conduit[0],0xf3a365,.065,"Magmenaufstieg");s.animate(t=>p.position.copy(curve.getPoint(fract(t*2+i/7))));}
  const labels:[number,number,string,string][]=[
    [-4.6,.14,"Ozeanische Platte","Die dichte ozeanische Lithosphäre bewegt sich zum Graben und taucht ab."],
    [4.1,.60,"Oberplatte","Auf der überlagernden Platte entsteht ein Vulkanbogen."],
    [trench,slab(trench),"Tiefseegraben","Wo sich die ozeanische Platte nach unten biegt, entsteht der Graben."],
    [-.15,slab(-.15),"Subduktionszone","Hier sinkt ozeanische Lithosphäre unter die Oberplatte."],
    [2.62,-1.19,"Mantelkeil","Oberhalb der abtauchenden Platte senken wasserhaltige Fluide die Schmelztemperatur des Mantelgesteins."],
    [.43,-.92,"Wasserhaltige Fluide","Wasser wird aus Mineralen der abtauchenden Platte freigesetzt."],
    [1.50,-1.22,"Partielle Schmelzbildung","Nur ein Teil des Mantelgesteins schmilzt."],
    [1.82,.14,"Magmenaufstieg","Teilweise steigt die neu gebildete Schmelze durch die Oberplatte auf."],
    [2.08,1.82,"Vulkanbogen","Wiederholte Eruptionen können auf der Oberplatte Vulkane aufbauen."]];
  labels.forEach(([x,y,n,d])=>s.label(vec(x,y,.16),n,d));
  s.explain(()=>"Fluide verlassen die abtauchende Platte. Im heißen Mantelkeil entsteht teilweise Schmelze. Magma kann bis zum Vulkan aufsteigen.");
}
