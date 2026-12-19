// The VI path reads the console's big-endian color buffer directly. RS1 sends
// little-endian RGBA pixels from its high resolution polygon renderer.
const shader=`
struct Screen {
  stride:u32, rows:u32, bpp:u32, ctrl:u32,
  origin:vec2u, extent:vec2u,
  enhanced:u32, n64:u32, output:vec2u
}
@group(0) @binding(0) var<storage,read> pixels:array<u32>;
@group(0) @binding(1) var<uniform> screen:Screen;
@vertex fn vertex(@builtin(vertex_index) id:u32)->@builtin(position) vec4f {
  return vec4f(f32((id<<1u)&2u)*2.-1.,f32(id&2u)*2.-1.,0.,1.);
}
fn rawColor(pos:vec2i)->vec3f {
  let p=vec2u(clamp(pos,vec2i(0),vec2i(i32(screen.stride)-1,i32(screen.rows)-1)));
  let i=p.y*screen.stride+p.x;
  if(screen.bpp==2u){
    let h=(pixels[i>>1u]>>((i&1u)*16u))&65535u;
    let v=((h&255u)<<8u)|(h>>8u);
    return vec3f(vec3u(v>>11u,(v>>6u)&31u,(v>>1u)&31u))/31.;
  }
  return unpack4x8unorm(pixels[i]).rgb;
}
// Suppress the alternating 5-bit dither grid on flat surfaces. Exclude
// neighbors more than one quantization level away in each channel.
fn fetch(pos:vec2i)->vec3f {
  let c=rawColor(pos);
  if(screen.bpp!=2u || (screen.ctrl&65536u)==0u){return c;}
  var sum=c*4.;
  var weight=vec3f(4.);
  for(var j=-1;j<=1;j++){
    for(var i=-1;i<=1;i++){
      if(i==0 && j==0){continue;}
      let v=rawColor(pos+vec2i(i,j));
      let k=select(1.,2.,i==0||j==0)*select(vec3f(0.),vec3f(1.),abs(v-c)<vec3f(0.034));
      sum+=k*v;
      weight+=k;
    }
  }
  return sum/weight;
}
@fragment fn fragment(@builtin(position) p:vec4f)->@location(0) vec4f {
  let uv=p.xy/vec2f(screen.output);
  let src=(vec2f(screen.origin)+uv*vec2f(screen.extent))/1024.-0.5;
  let base=vec2i(floor(src));
  let center=rawColor(vec2i(floor(src+0.5)));
  var c=center;
  if(screen.enhanced!=0u){
    let a=fetch(base);
    let b=fetch(base+vec2i(1,0));
    let d=fetch(base+vec2i(0,1));
    let e=fetch(base+vec2i(1,1));
    // Narrow the reconstruction kernel at hard edges. Avoid ringing outside
    // the four neighboring colors, particularly around text and HUD glyphs.
    let hi=max(max(a,b),max(d,e));
    let lo=min(min(a,b),min(d,e));
    let contrast=max(max(hi.r-lo.r,hi.g-lo.g),hi.b-lo.b);
    let f=fract(src);
    let t=mix(f,smoothstep(vec2f(0.08),vec2f(0.92),f),smoothstep(0.04,0.48,contrast)*0.74);
    c=mix(mix(a,b,t.x),mix(d,e,t.x),t.y);
    c=clamp(c+0.14*(c-(a+b+d+e)*0.25),lo,hi);
  }
  if((screen.ctrl&8u)!=0u){ c=sqrt(c); }
  else if(screen.n64!=0u && screen.enhanced!=0u){ c=pow(c,vec3f(0.78)); }
  return vec4f(c,1.);
}`

export async function createDisplay(canvas,onFailure){
  const adapter=await navigator.gpu?.requestAdapter()
  if(!adapter||adapter.info?.isFallbackAdapter)return null
  const device=await adapter.requestDevice()
  let closed=false,context
  function close(){
    if(closed)return
    closed=true
    context?.unconfigure()
    device.destroy()
  }
  try{
    const format=navigator.gpu.getPreferredCanvasFormat()
    const module=device.createShaderModule({code:shader})
    const pipeline=await device.createRenderPipelineAsync({
      layout:'auto',vertex:{module,entryPoint:'vertex'},
      fragment:{module,entryPoint:'fragment',targets:[{format}]}
    })
    const config=device.createBuffer({size:48,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    let source,group,last
    context=canvas.getContext('webgpu')
    context.configure({device,format,alphaMode:'opaque'})
    device.lost.then(info=>{if(!closed)onFailure(info.message)})
    device.addEventListener('uncapturederror',event=>{if(!closed)onFailure(event.error.message)})
    function paint(){
      if(!last||closed)return
      const cmd=device.createCommandEncoder()
      const pass=cmd.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),
        clearValue:[0,0,0,1],loadOp:'clear',storeOp:'store'}]})
      pass.setPipeline(pipeline)
      pass.setBindGroup(0,group)
      pass.draw(3)
      pass.end()
      device.queue.submit([cmd.finish()])
    }
    function draw(frame,enhanced,n64){
      const {pixels,width,height,layout}=frame
      const size=Math.ceil(pixels.byteLength/4)*4
      if(!source||source.size<size){
        source?.destroy()
        source=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
        group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
          entries:[{binding:0,resource:{buffer:source}},{binding:1,resource:{buffer:config}}]})
      }
      const params=layout||[width,height,4,0,0,0,width*1024,height*1024]
      device.queue.writeBuffer(config,0,new Uint32Array([...params,+enhanced,+n64,canvas.width,canvas.height]))
      let data=pixels
      if(size!==pixels.byteLength){data=new Uint8Array(size);data.set(pixels)}
      device.queue.writeBuffer(source,0,data)
      last=true
      paint()
    }
    return {draw,close,paint,adapter:adapter.info?.vendor||'hardware'}
  }catch(error){close();throw error}
}
