import stations from "./gnss.json";
import { Reconstructions } from "./reconstruction";
import * as T from "three";
import { R,position } from "../geo";
import { localAsset } from "../assets";

export const scenarios={past:{label:"Rekonstruktion",end:250},ultima:{label:"Pangaea Ultima",end:250},novo:{label:"Novopangaea",end:200},aurica:{label:"Aurica",end:250},amasia:{label:"Amasia",end:200}} as const;
export type Scenario=keyof typeof scenarios;
type Evidence={name:string;kind:string;coords:[number,number][]};
const fragment=`
uniform sampler2D first,second;uniform float blend,future,rigid;varying vec2 coord;varying vec3 norm;
void main(){
 float lat=abs(coord.y-.5)*2.;float light=clamp(dot(normalize(norm),normalize(vec3(-.4,.6,1.))),0.,1.);
 vec3 sea=mix(vec3(.048,.17,.22),vec3(.11,.27,.32),light);
 float rim=pow(1.-abs(normalize(norm).z),4.);
 if(future>.5){gl_FragColor=vec4(sea*(.72+.32*light)+vec3(.11,.21,.24)*rim,1.);return;}
 vec3 a=texture2D(first,coord).rgb,b=texture2D(second,coord).rgb;
 float land=mix(a.x,b.x,blend),boundary=mix(a.y,b.y,blend);
 vec3 earth=mix(vec3(.57,.53,.355),vec3(.68,.72,.52),lat*.57+light*.36);
 earth=mix(earth,earth*vec3(1.10,.91,.78),future);
 vec3 col=mix(sea,earth,land*(1.-future)*(1.-rigid));col=mix(col,vec3(.66,.48,.33),mix(a.b,b.b,blend)*.23*(1.-future));col=mix(col,vec3(.89,.74,.51),boundary*.88);
 gl_FragColor=vec4(col*(.72+.32*light)+vec3(.11,.21,.24)*rim,1.);
}`;
function globe(){
 const material=new T.ShaderMaterial({uniforms:{first:{value:null},second:{value:null},blend:{value:0},future:{value:0},rigid:{value:0}},vertexShader:"varying vec2 coord;varying vec3 norm;void main(){coord=uv;norm=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",fragmentShader:fragment});
 const geometry=new T.SphereGeometry(R,144,88).rotateY(-Math.PI/2);const sphere=new T.Mesh(geometry,material);sphere.visible=false;
 const scene=new T.Scene();scene.add(sphere);return {scene,sphere,material};
}
export class TimeGlobe {
  primary=globe();other=globe();markers=new T.Group();private evidence:Evidence[]=[];
  private cache=new Map<string,{used:number;promise:Promise<T.Texture>;texture?:T.Texture}>();private stamp=0;private disposed=false;
  private channels=["",""];private displayed=["",""];private previousMarks="";
  year=-250;scenario:Scenario="past";compare=false;direction=1;speed=7;playing=false;layer="";error="";
  displayedTime?: { year: number; scenario: Scenario; second?: Scenario };
  get ready(){return Boolean(this.displayed[0] && this.displayed[0]===this.channels[0] && (this.model==="past"?this.reconstruction.ready:this.models) && (!this.compare || (this.displayed[1] && this.displayed[1]===this.channels[1])));}
  reconstruction=new Reconstructions(this.primary.material.uniforms);
  gnss="";tracking="";trail=false;follow=false;showBoundaries=false;comparison:Scenario="novo";
  readonly evidenceReady: Promise<void>;
  constructor(){this.primary.scene.add(this.markers,this.reconstruction.land,this.reconstruction.track,this.reconstruction.lines[0]);this.other.scene.add(this.reconstruction.lines[1]);
    void this.reconstruction.load().catch(()=>{if(!this.disposed)this.error="Die Kontinentalblöcke konnten nicht geladen werden. Die Karte zeigt den berechneten Zeitschnitt.";});this.evidenceReady=fetch(localAsset("data/g5/evidence.json")).then(r=>r.json()).then(data=>{this.evidence=data;this.previousMarks="";}).catch(()=>{this.error="Belegorte konnten nicht geladen werden.";});}
  overview=true;
  readonly splitCameras=[new T.PerspectiveCamera(),new T.PerspectiveCamera()];
  private centres:T.Vector3[]=[];private weights:number[]=[];private codes:number[]=[];
  private pairRotation=new T.Quaternion();private alignment="";
  private focusKey(){return this.scenario+"/"+this.second;}
  centre(side:number){
    const v=new T.Vector3();
    this.continents[side].children.forEach((mesh,i)=>v.addScaledVector(this.centres[i].clone().applyQuaternion(mesh.quaternion),this.weights[i]));
    if(v.lengthSq()<1)return;
    v.normalize();return {lat:T.MathUtils.radToDeg(Math.asin(v.y)),lon:T.MathUtils.radToDeg(Math.atan2(v.x,v.z))};
  }
  align(){
    this.rotate(this.scenario,0);this.rotate(this.second,1);
    const a=this.centre(0),b=this.centre(1);if(!a||!b)return;
    const orientation=(p:typeof a)=>new T.Quaternion().setFromEuler(new T.Euler(-p.lat*Math.PI/180,p.lon*Math.PI/180,0,"YXZ"));
    this.pairRotation.copy(orientation(b)).multiply(orientation(a).invert());this.alignment=this.focusKey();return a;
  }
  futureLabels(side:number){
    const names:Record<number,string>={101:"Nordamerika",201:"Südamerika",301:"Eurasischer Bereich",701:"Afrika",801:"Australien",802:"Antarktischer Bereich"};
    return this.continents[side].children.flatMap((m,i)=>names[this.codes[i]]?[{name:names[this.codes[i]],p:this.centres[i].clone().applyQuaternion(m.quaternion).multiplyScalar(R+32)}]:[]);
  }
  private rotating?:Promise<void>;private models?:Record<string,number[][][]>;private continents=[new T.Group(),new T.Group()];
  private async buildContinents(){
    const [data,angles]=await Promise.all([fetch(localAsset("data/g5/time/future.i16")),fetch(localAsset("data/g5/time/future-rotations.json"))]);
    if(!data.ok||!angles.ok)throw Error("Kontinentdaten fehlen");
    const coords=new Int16Array(await data.arrayBuffer()),def=await angles.json() as {index:{pid:number;start:number;count:number}[];models:Record<string,number[][][]>};
    if(this.disposed)return;this.models=def.models;
    // Cartographic identifiers follow the ten rigid bodies in the rotation file.
    const tones:Record<number,number[]>={101:[.78,.61,.43],102:[.88,.75,.52],201:[.61,.68,.47],301:[.71,.66,.51],302:[.71,.52,.42],701:[.85,.68,.42],702:[.58,.67,.57],801:[.78,.64,.54],802:[.62,.58,.47],803:[.86,.78,.62]};
    for(const entry of def.index){
      const positions:number[]=[], normals:number[]=[], indices:number[]=[];
      const vertices=new Map<number,number>();
      for(let j=entry.start;j<entry.start+entry.count;j++){
        const lon=coords[2*j],lat=coords[2*j+1];
        // One source coordinate has one radial normal; cartographic seams retain distinct source IDs.
        const key=(lon+18000)*18001+lat+9000;
        let index=vertices.get(key);
        if(index===undefined){
          index=vertices.size;vertices.set(key,index);
          const point=position(lat/100,lon/100,27);
          positions.push(point.x,point.y,point.z);point.normalize();normals.push(point.x,point.y,point.z);
        }
        indices.push(index);
      }
      const g=new T.BufferGeometry();g.setIndex(indices);
      g.setAttribute("position",new T.Float32BufferAttribute(positions,3));g.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
      // Integrate the published triangulation by surface area; vertex density alone biases the centre.
      const sum=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),w=new T.Vector3();let area=0;
      const pos=g.attributes.position;
      for(let i=0;i+2<indices.length;i+=3){u.fromBufferAttribute(pos,indices[i]);v.fromBufferAttribute(pos,indices[i+1]);w.fromBufferAttribute(pos,indices[i+2]);
        const weight=v.clone().sub(u).cross(w.clone().sub(u)).length();sum.addScaledVector(u.clone().add(v).add(w).normalize(),weight);area+=weight;}
      this.centres.push(sum.normalize());this.weights.push(area);this.codes.push(entry.pid);
      const mat=new T.ShaderMaterial({side:T.DoubleSide,depthWrite:false,uniforms:{tone:{value:new T.Vector3().fromArray(tones[entry.pid])}},
        vertexShader:"varying vec3 n;void main(){n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:"uniform vec3 tone;varying vec3 n;void main(){float light=clamp(dot(normalize(n),normalize(vec3(-.4,.6,1.))),0.,1.);gl_FragColor=vec4(tone*(.72+.34*light),1.);}"});
      // The ocean sphere clips the far side. A fixed cartographic order keeps overlapping
      // source polygons legible without implying elevation or a local collision mechanism.
      for(const group of this.continents){
        const mesh=new T.Mesh(g,mat);mesh.renderOrder=group.children.length+1;group.add(mesh);
      }
    }
    this.primary.scene.add(this.continents[0]);this.other.scene.add(this.continents[1]);
  }
  private rotate(model:Scenario,idx:number){
    this.continents[idx].visible=model!=="past";if(model==="past")return;
    this.rotating??=this.buildContinents().catch(()=>{this.error="Die Rotationen konnten nicht geladen werden.";});
    if(!this.models)return;
    const seq=this.models[model],year=Math.min(this.year,seq.length-1),a=Math.floor(year),b=Math.min(a+1,seq.length-1);
    const q=new T.Quaternion();this.continents[idx].children.forEach((m,i)=>m.quaternion.fromArray(seq[a][i]).slerp(q.fromArray(seq[b][i]),year-a));
  }
  private load(key:string){
    const existing=this.cache.get(key);if(existing){existing.used=++this.stamp;return existing.promise;}
    const entry={used:++this.stamp,promise:new T.TextureLoader().loadAsync(localAsset("data/g5/time/"+key+".webp")),texture:undefined as T.Texture|undefined};
    this.cache.set(key,entry);entry.promise.then(texture=>{entry.texture=texture;if(this.disposed)texture.dispose();else{texture.colorSpace=T.NoColorSpace;texture.wrapS=T.RepeatWrapping;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;}}).catch(()=>{this.cache.delete(key);});return entry.promise;
  }
  private prepare(model:Scenario,idx:number){
    const view=idx?this.other:this.primary;
    if(model!=="past"){
      // Published rotations draw the land; optional boundaries are separate vector objects.
      // The 184 future rasters have zero boundary and deformation channels.
      this.channels[idx]=this.displayed[idx]=model;
      view.material.uniforms.future.value=1;
      view.sphere.visible=true;
      return;
    }
    const year=Math.min(Math.abs(this.year),scenarios[model].end),lo=Math.floor(year/5)*5,hi=Math.min(scenarios[model].end,lo+5),key=model+"-"+lo+":"+model+"-"+hi;
    if(this.displayed[idx]===key){this.channels[idx]=key;view.material.uniforms.blend.value=(year-lo)/5;return;}
    if(this.channels[idx]===key)return;this.channels[idx]=key;
    void Promise.all([this.load(model+"-"+lo),this.load(model+"-"+hi)]).then(([a,b])=>{
      if(this.disposed||this.channels[idx]!==key)return;
      Object.assign(view.material.uniforms.first,{value:a});view.material.uniforms.second.value=b;view.material.uniforms.future.value=+(model!=="past");
      view.material.uniforms.blend.value=T.MathUtils.clamp((Math.abs(this.year)-lo)/5,0,1);view.sphere.visible=true;this.displayed[idx]=key;
      const retain=new Set([...this.displayed,...this.channels].flatMap(s=>s.split(":")));
      for(const [k,e] of [...this.cache].sort((a,b)=>a[1].used-b[1].used)){if(this.cache.size<=8)break;if(!retain.has(k)&&e.texture){e.texture.dispose();this.cache.delete(k);}}
      const ahead=lo+5*(this.year<0?-this.direction:this.direction);if(ahead>=0&&ahead<=scenarios[model].end)void this.load(model+"-"+ahead).catch(()=>{});
    }).catch(()=>{if(this.channels[idx]===key){this.error="Dieser Zeitschnitt fehlt. Bitte eine andere Zeit wählen.";this.playing=false;}});
  }
  setYear(y:number){const max=this.scenario==="past"?0:Math.min(scenarios[this.scenario].end,this.compare?scenarios[this.second].end:Infinity);this.year=T.MathUtils.clamp(y,-250,max);if(this.year<=0)this.compare=false;}
  get model():Scenario{return this.year<=0?"past":this.scenario;}
  get second():Scenario{return this.comparison===this.scenario?(this.scenario==="novo"?"ultima":"novo"):this.comparison;}
  evidenceCentre(){
    const points=this.evidence.filter(item=>item.kind===this.layer);
    if(!points.length)return;
    const centre=new T.Vector3(),slice=Math.round(Math.abs(this.year)/5);
    for(const item of points)centre.add(position(...item.coords[slice]));
    return {lat:T.MathUtils.radToDeg(Math.atan2(centre.y,Math.hypot(centre.x,centre.z))),lon:T.MathUtils.radToDeg(Math.atan2(centre.x,centre.z))};
  }
  private updateMarkers(){
    const slice=Math.round(Math.abs(this.year)/5),key=[this.layer,this.year>0,slice,this.evidence.length,this.gnss].join("/");
    if(key===this.previousMarks)return;this.previousMarks=key;this.markers.clear();
    if(this.gnss&&this.year===0){const st=stations.find(s=>s.id===this.gnss)!;
      const pin=new T.Mesh(this.pinGeo,this.pinMat);pin.position.copy(position(st.lat,st.lon,72));pin.name=st.id;this.markers.add(pin);
      const arrow=new T.ArrowHelper(new T.Vector3(),pin.position,720,0xf6c779,150,95);
      const north=position(st.lat+.1,st.lon).sub(position(st.lat,st.lon)).normalize(),east=position(st.lat,st.lon+.1).sub(position(st.lat,st.lon)).normalize();
      arrow.setDirection(north.multiplyScalar(st.north).addScaledVector(east,st.east).normalize());this.markers.add(arrow);}
    if(!this.layer||this.year>0)return;
    for(const e of this.evidence.filter(v=>v.kind===this.layer)){
      const [lat,lon]=e.coords[slice];const m=new T.Mesh(this.pinGeo,this.pinMat);m.position.copy(position(lat,lon,72));m.name=e.name;this.markers.add(m);}
  }
  private pinGeo=new T.SphereGeometry(93,12,8);private pinMat=new T.MeshBasicMaterial({color:0xffae62});
  private lastImage="";cached=false;
  render(dt:number,gl:T.WebGLRenderer,camera:T.PerspectiveCamera){
    if(this.playing){const max=this.scenario==="past"?0:Math.min(scenarios[this.scenario].end,this.compare?scenarios[this.second].end:Infinity);this.setYear(this.year+dt*this.speed*this.direction);if(this.year===max||this.year===-250)this.playing=false;}
    const image=[this.model,this.second,this.compare,this.overview,this.year,this.layer,this.tracking,this.trail,this.gnss,this.showBoundaries,this.evidence.length,this.reconstruction.ready,!!this.models,this.displayed.join(),gl.domElement.width,gl.domElement.height,camera.aspect,camera.fov,...camera.matrixWorld.elements].join("|");
    this.cached=this.ready&&!this.playing&&this.lastImage===image;if(this.cached)return true;
    this.lastImage=image;
    this.reconstruction.draw(Math.abs(this.year),this.model==="past",this.tracking,this.trail);
    this.primary.material.uniforms.rigid.value=+(this.model==="past"&&this.reconstruction.ready);
    this.reconstruction.boundaries(this.model,this.year,0,this.showBoundaries);
    this.reconstruction.boundaries(this.second,this.year,1,this.compare&&this.showBoundaries);
    this.rotate(this.model,0);this.prepare(this.model,0);this.updateMarkers();
    if(!this.primary.sphere.visible)return false;
    if(this.compare&&this.year>0){if(this.year>scenarios[this.second].end){this.setYear(scenarios[this.second].end);this.playing=false;}
      this.rotate(this.second,1);this.prepare(this.second,1);
      if(!this.other.sphere.visible){gl.render(this.primary.scene,camera);return true;}
      const w=gl.domElement.clientWidth,h=gl.domElement.clientHeight,fov=camera.fov;
      const split=Math.floor(w/2);gl.setScissorTest(true);
      if(this.alignment!==this.focusKey())this.align();
      for(const [i,view] of [this.primary,this.other].entries()){const width=i?w-split:split;gl.setViewport(i*split,0,width,h);gl.setScissor(i*split,0,width,h);const eye=this.splitCameras[i];eye.copy(camera);eye.aspect=width/h;eye.fov=fov/Math.min(1,eye.aspect*.91);
        if(i&&this.overview){eye.position.applyQuaternion(this.pairRotation);eye.quaternion.premultiply(this.pairRotation);}
        eye.updateProjectionMatrix();eye.updateMatrixWorld();gl.render(view.scene,eye);}
      gl.setScissorTest(false);gl.setViewport(0,0,w,h);
    }else gl.render(this.primary.scene,camera);
    if(this.ready) this.displayedTime={year:this.year,scenario:this.model,second:this.compare?this.second:undefined};
    return true;
  }
  pick(ray:T.Raycaster){return ray.intersectObjects(this.markers.children)[0]?.object.name;}
  dispose(){this.disposed=true;this.reconstruction.dispose();for(const entry of this.cache.values())entry.texture?.dispose();this.cache.clear();
    for(const m of this.continents[0].children as T.Mesh[]){m.geometry.dispose();(m.material as T.Material).dispose();}
    for(const v of [this.primary,this.other]){v.sphere.geometry.dispose();v.material.dispose();}this.pinGeo.dispose();this.pinMat.dispose();}
}
