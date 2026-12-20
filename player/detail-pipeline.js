/* global GPUTextureUsage */
// 3x3 luminance convolution, 16 rectified features and four subpixel residuals.
// Keep each video frame on the GPU. Only constants cross from JS to WGSL.
import weights from './detail-weights.js';

export function detailShader(half) {
    const type = half ? 'f16' : 'f32';
    const vec = i => 'V(' + weights.slice(i,i+4).map(v => v.toFixed(6)).join(',') + ')';
    const features = [0,1,2,3].map(k => {
        const terms = Array.from({length:9}, (_,i) => i === 4 ? '' :
            ' + x[' + i + '] * ' + vec(i*16+k*4)).join('');
        return 'let h' + k + ' = max(V(0), ' + vec(144+k*4) + terms + ');';
    }).join('\n');
    const head = Array.from({length:16}, (_,i) =>
        'h' + Math.floor(i/4) + '[' + i%4 + '] * ' + vec(160+i*4)).join(' + ');
    return `${half ? 'enable f16;' : ''}
alias V = vec4<${type}>;
@group(0) @binding(0) var source: texture_external;
@group(0) @binding(1) var dest: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id: vec3u) {
    let size = vec2i(textureDimensions(dest)) / vec2i(2);
    let pos = vec2i(id.xy);
    if (any(pos >= size)) { return; }
    let center = textureLoad(source,pos).rgb;
    var x: array<${type},9>;
    for (var i = 0; i < 9; i++) {
        let p = clamp(pos + vec2i(i%3-1,i/3-1),vec2i(0),size-vec2i(1));
        x[i] = ${type}(dot(textureLoad(source,p).rgb-center,vec3f(0.299,0.587,0.114)));
    }
    ${features}
    let residual = vec4f(${head});
    for (var i = 0; i < 4; i++) {
        let pixel = pos * 2 + vec2i(i%2,i/2);
        textureStore(dest,pixel,vec4f(center + clamp(residual[i],-0.35,0.35),1.0));
    }
}`;
}

// The same 3x3 -> 16 -> 4 network for WebGL2. Output parity selects
// the appropriate residual in the 2x2 subpixel block, in video coordinates.
export function detailFragment() {
    const vec = i => 'vec4(' + weights.slice(i,i+4).map(x => x.toFixed(6)).join(',') + ')';
    const hidden = [0,1,2,3].map(k => {
        const terms = Array.from({length:9}, (_,i) => i === 4 ? '' :
            ' + x[' + i + '] * ' + vec(i*16+k*4)).join('');
        return 'vec4 h' + k + ' = max(vec4(0.0), ' + vec(144+k*4) + terms + ');';
    }).join('\n');
    const output = Array.from({length:16}, (_,i) =>
        'h' + Math.floor(i/4) + '[' + i%4 + '] * ' + vec(160+i*4)).join(' + ');
    return `
void main() {
    ivec2 pixel = ivec2(floor(vUv * uInSize * 2.0));
    ivec2 pos = pixel / 2;
    vec3 center = texelFetch(uTex, pos, 0).rgb;
    float x[9];
    for (int i=0; i<9; ++i) {
        ivec2 p = clamp(pos + ivec2(i%3-1,i/3-1),ivec2(0),ivec2(uInSize)-1);
        x[i] = luma(texelFetch(uTex,p,0).rgb - center);
    }
    ${hidden}
    vec4 residual = ${output};
    int index = (pixel.y % 2) * 2 + pixel.x % 2;
    outColor = vec4(center + clamp(residual[index], -0.35, 0.35), 1.0);
}`;
}

// Reuse the player's frame callbacks, overload guard and aspect-ratio layout.
export class DetailPipeline extends window.VelostreamShaders.VideoShaderPipeline {
    get active() { return !this.failed && !this.destroyed && this.preset === 'detail'; }

    configure({preset,maxRenderRes}) {
        this.preset = preset;
        this.maxRenderRes = maxRenderRes;
        if (!this.active) return false;
        if (!this.initializing) this.initializing = this.initDetail().catch(() => this.fallback());
        this.renderOnce();
        return true;
    }

    async initDetail() {
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter || this.destroyed) return this.fallback();
        const half = adapter.features.has('shader-f16');
        const device = await adapter.requestDevice({requiredFeatures:half ? ['shader-f16'] : []});
        if (this.destroyed) return device.destroy();
        this.device = device;
        device.lost.then(() => this.fallback());
        device.addEventListener('uncapturederror', () => this.fallback());
        const module = device.createShaderModule({code:detailShader(half)});
        const pipeline = await device.createComputePipelineAsync({layout:'auto', compute:{module,entryPoint:'main'}});
        if (this.destroyed) return;
        this.context = this.canvas.getContext('webgpu');
        this.context.configure({device, format:'rgba8unorm', usage:GPUTextureUsage.STORAGE_BINDING |
            GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT});
        this.compute = pipeline;
        this.path = half ? 'Detail 2x FP16' : 'Detail 2x FP32';
        this.draw();
    }

    fallback() {
        if (this.destroyed || this.failed) return;
        this.failed = true;
        this.stop();
        this.canvas.hidden = true;
        this.hooks.onDetailFallback();
    }

    resize() {
        const w = this.video.videoWidth * 2, h = this.video.videoHeight * 2;
        if (!w || !h || w > 3840 || h > Math.min(2160,this.maxRenderRes)) return false;
        if (this.canvas.width !== w) this.canvas.width = w;
        if (this.canvas.height !== h) this.canvas.height = h;
        return true;
    }

    draw() {
        if (!this.active || !this.compute || this.video.readyState < 2) return;
        if (this.video.mediaKeys || !this.resize()) return this.fallback();
        try {
            const device = this.device;
            const frame = device.importExternalTexture({source:this.video});
            const view = this.context.getCurrentTexture().createView();
            const group = device.createBindGroup({layout:this.compute.getBindGroupLayout(0),
                entries:[{binding:0,resource:frame},{binding:1,resource:view}]});
            const encoder = device.createCommandEncoder();
            const pass = encoder.beginComputePass();
            pass.setPipeline(this.compute);
            pass.setBindGroup(0, group);
            pass.dispatchWorkgroups(Math.ceil(this.canvas.width/16),Math.ceil(this.canvas.height/16));
            pass.end();
            device.queue.submit([encoder.finish()]);
            this.canvas.hidden = false;
        } catch { this.fallback(); }
    }

    destroy() {
        this.destroyed = true;
        this.stop();
        this.context?.unconfigure();
        this.device?.destroy();
        this.canvas.hidden = true;
    }
}
