/**
 * Binarize Effect — 2値化エフェクト（WebGLシェーダー）
 * 
 * ピクセルの輝度を計算し、閾値で白/黒に分離する。
 * パラメータ: threshold (0.0 ~ 1.0)
 */

import {
  createWebGLContext,
  createProgram,
  createTexture,
  uploadVideoTexture,
  createQuadBuffers,
  drawQuad,
  VERTEX_SHADER
} from '../webgl-utils.js';

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec2 v_texCoord;
  uniform sampler2D u_texture;
  uniform float u_threshold;
  uniform float u_invert;

  void main() {
    vec4 color = texture2D(u_texture, v_texCoord);
    float luminance = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    float bw = step(u_threshold, luminance);
    // invert option
    bw = mix(bw, 1.0 - bw, u_invert);
    gl_FragColor = vec4(vec3(bw), 1.0);
  }
`;

export class BinarizeEffect {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = createWebGLContext(canvas);
    this.program = createProgram(this.gl, VERTEX_SHADER, FRAGMENT_SHADER);
    this.buffers = createQuadBuffers(this.gl);
    this.texture = createTexture(this.gl);

    // Uniform locations
    this.gl.useProgram(this.program);
    this.u_texture = this.gl.getUniformLocation(this.program, 'u_texture');
    this.u_threshold = this.gl.getUniformLocation(this.program, 'u_threshold');
    this.u_invert = this.gl.getUniformLocation(this.program, 'u_invert');

    // Default parameters
    this.threshold = 0.5;
    this.invert = false;
  }

  /**
   * パラメータ定義（UI生成用）
   */
  static getParams() {
    return [
      { key: 'threshold', label: '閾値', min: 0, max: 1, step: 0.01, default: 0.5 },
      { key: 'invert', label: '反転', type: 'toggle', default: false }
    ];
  }

  setParam(key, value) {
    if (key === 'threshold') this.threshold = value;
    if (key === 'invert') this.invert = value;
  }

  /**
   * フレームを処理して描画
   */
  render(video) {
    const gl = this.gl;

    // Canvasサイズをvideoに合わせる
    if (this.canvas.width !== video.videoWidth || this.canvas.height !== video.videoHeight) {
      this.canvas.width = video.videoWidth;
      this.canvas.height = video.videoHeight;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }

    // ビデオフレームをテクスチャにアップロード
    uploadVideoTexture(gl, this.texture, video);

    // シェーダープログラムを設定
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.u_texture, 0);
    gl.uniform1f(this.u_threshold, this.threshold);
    gl.uniform1f(this.u_invert, this.invert ? 1.0 : 0.0);

    // フレームバッファなし（直接画面に描画）
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // 描画
    drawQuad(gl, this.program, this.buffers.positionBuffer, this.buffers.texCoordBuffer);
  }

  destroy() {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteTexture(this.texture);
    gl.deleteBuffer(this.buffers.positionBuffer);
    gl.deleteBuffer(this.buffers.texCoordBuffer);
  }
}
