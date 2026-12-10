/**
 * The lawn's passes (Rendering/Passes/LawnMapPass.cs, ShadowPass.cs, ScenePass.cs).
 */

import { beginScene, createComputePipeline, createGraphicsPipeline, samplersOf, SceneColorFormat, SceneDepthFormat } from '../../engine/Gpu.js';
import { createBindGroupLayout } from '../../engine/Shaders.js';
import { drawAll } from './GrassLayer.js';
import * as SunShadow from './SunShadow.js';

/**
 * Draws the lawn map: what grows where - a tiling picture of vitality, cover, vigour and thatch,
 * redrawn each frame from the lawn's settings and a noise texture (shaders/lawn_map.comp.wgsl).
 */
export class LawnMapPass {

	static Size = 1024;
	static GroupSize = 8; // must match the workgroup size in lawn_map.comp.wgsl

	/**
	 * @param {GPUDevice} device
	 * @param {GPUBindGroupLayout} frameLayout
	 * @param {GPUTexture} noise
	 * @param {{code: string, module: GPUShaderModule}} shader - lawn_map.comp
	 */
	constructor( device, frameLayout, noise, shader ) {

		const size = LawnMapPass.Size;

		/** The lawn map. */
		this.map = device.createTexture( {
			label: 'lawn map', size: [ size, size ], format: 'rgba8unorm',
			usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
		} );

		const layout = createBindGroupLayout( device, 1, [ shader.code ] );
		this._pipeline = createComputePipeline( device, device.createPipelineLayout( { bindGroupLayouts: [ frameLayout, layout ] } ), shader.module, 'lawn map' );
		this._group = device.createBindGroup( {
			layout,
			entries: [
				{ binding: 0, resource: noise.createView() },
				{ binding: 32, resource: samplersOf( device ).linearRepeat },
				{ binding: 1, resource: this.map.createView() },
			],
		} );

	}

	record( encoder, frameGroup ) {

		const pass = encoder.beginComputePass( { label: 'lawn map' } );
		pass.setPipeline( this._pipeline );
		pass.setBindGroup( 0, frameGroup, [ 0 ] );
		pass.setBindGroup( 1, this._group );
		pass.dispatchWorkgroups( LawnMapPass.Size / LawnMapPass.GroupSize, LawnMapPass.Size / LawnMapPass.GroupSize, 1 );
		pass.end();

	}

	dispose() {

		this.map.destroy();

	}

}

/**
 * Draws every blade that can cast a shadow into view, as seen from the sun, depth only. The map is
 * fitted to those blades each frame (SunShadow): the closer the camera is to the ground, the finer the shadows.
 */
export class ShadowPass {

	static DepthFormat = 'depth32float';
	static DepthBiasSlope = 1.5;

	/**
	 * @param {GPUDevice} device
	 * @param {GPUBindGroupLayout} frameLayout
	 * @param {GPUBindGroupLayout} lawnLayout
	 * @param {GPUBindGroupLayout} sampleLayout - The layout of the group the scene's shaders read the two shadow maps from (group 2).
	 * @param {GPUTexture} solidShadeMap - The map of the shade of solid things.
	 * @param {GPUShaderModule} vertex - grass_shadow.vert
	 * @param {number} [mapSize]
	 */
	constructor( device, frameLayout, lawnLayout, sampleLayout, solidShadeMap, vertex, mapSize = SunShadow.MapSize ) {

		this.mapSize = mapSize;

		/** The shadow map. */
		this.map = device.createTexture( {
			label: 'lawn shadow map', size: [ mapSize, mapSize ], format: ShadowPass.DepthFormat,
			usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
		} );
		this._view = this.map.createView();

		// Until shadows are first drawn into it, it is read as all lit (a far tile's picture may be
		// drawn with none, and still has it bound).
		const encoder = device.createCommandEncoder();
		beginScene( encoder, null, this._view, true, true ).end();
		device.queue.submit( [ encoder.finish() ] );

		this._pipeline = createGraphicsPipeline( device, {
			label: 'lawn shadows',
			layout: device.createPipelineLayout( { bindGroupLayouts: [ frameLayout, lawnLayout ] } ),
			vertex,
			topology: 'triangle-strip',
			depthFormat: ShadowPass.DepthFormat,
			depthBiasSlope: ShadowPass.DepthBiasSlope,
		} );

		/** The group the scene's shaders read the shadow map, and the shade of solid things, from. */
		const compare = samplersOf( device ).shadowCompare;
		this.sampleGroup = device.createBindGroup( {
			layout: sampleLayout,
			entries: [
				{ binding: 0, resource: this._view },
				{ binding: 32, resource: compare },
				{ binding: 1, resource: solidShadeMap.createView() },
				{ binding: 33, resource: compare },
			],
		} );

	}

	/**
	 * @param {number} texelSize - Metres one texel of the map covers: blades are drawn at least as wide.
	 */
	record( encoder, frameGroup, lawnGroup, push, casters, fades, texelSize ) {

		const pass = beginScene( encoder, null, this._view, true, true, 'lawn shadows' );
		pass.setPipeline( this._pipeline );
		pass.setBindGroup( 1, lawnGroup );
		drawAll( pass, frameGroup, push, casters, texelSize, fades );
		pass.end();

	}

	dispose() {

		this.map.destroy();

	}

}

/**
 * Draws the backdrop (one triangle: each pixel follows its own ray to the ground, or shows the
 * sky's picture where there is none), then the blades in view, into a multisampled floating-point
 * image. Blades thinner than a pixel are faded by alpha to coverage.
 */
export class ScenePass {

	/**
	 * @param {GPUDevice} device
	 * @param {Array<GPUBindGroupLayout>} layouts - Frame, lawn, shadow maps, sky: one layout for both pipelines, so the groups stay bound from one to the next.
	 * @param {Object} shaders - The modules: fullscreen (vertex), backdrop (fragment), grassVertex, grassFragment.
	 * @param {number} samples
	 */
	constructor( device, layouts, shaders, samples ) {

		const layout = device.createPipelineLayout( { bindGroupLayouts: layouts } );
		const targets = { layout, colorFormat: SceneColorFormat, depthFormat: SceneDepthFormat, samples };

		this._backdrop = createGraphicsPipeline( device, { label: 'backdrop', ...targets, vertex: shaders.fullscreen, fragment: shaders.backdrop } );

		// Blades thinner than a pixel are faded through alpha to coverage instead of flickering.
		this._grass = createGraphicsPipeline( device, {
			label: 'grass', ...targets, vertex: shaders.grassVertex, fragment: shaders.grassFragment, topology: 'triangle-strip', alphaToCoverage: true,
		} );

	}

	/**
	 * @param {SceneTargets} targets - The scene to start: cleared, and left for others to add to.
	 * @param {boolean} othersFollow - True if something else is drawn into the scene after the lawn, and needs its depth.
	 */
	record( encoder, frameGroup, lawnGroup, shadowGroup, skyGroup, push, targets, runs, fades, othersFollow ) {

		const pass = beginScene( encoder, targets.colorView, targets.depthView, true, othersFollow, 'lawn scene' );
		pass.setBindGroup( 0, frameGroup, [ 0 ] );
		pass.setBindGroup( 1, lawnGroup );
		pass.setBindGroup( 2, shadowGroup );
		pass.setBindGroup( 3, skyGroup );
		pass.setPipeline( this._backdrop );
		pass.draw( 3, 1, 0, 0 );
		pass.setPipeline( this._grass );
		drawAll( pass, frameGroup, push, runs, 0, fades );
		pass.end();

	}

}
