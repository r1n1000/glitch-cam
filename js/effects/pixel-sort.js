/**
 * Pixel Sort Effect — ピクセルソートエフェクト（WebGLシェーダー）
 * 
 * 閾値ベースの擬似ピクセルソート。
 * フレームバッファのピンポンを用いた反復バブルソートで、
 * 行/列のピクセルを輝度順にソートする。
 * 
 * パラメータ:
 *   - threshold: ソート対象の輝度範囲 (0.0 ~ 1.0)
 *   - intensity: ソートの強度/イテレーション数
 *   - direction: ソート方向 (0: horizontal, 1: vertical)
 */

import {
  createWebGLContext,
  createProgram,
  createTexture,
  uploadVideoTexture,
  createQuadBuffers,
  createFramebuffer,
  drawQuad,
  VERTEX_SHADER
} from '../webgl-utils.js';

const SORT_FRAGMENT_SHADER = `
  precision mediump float;
  varying vec2 v_texCoord;
  uniform sampler2D u_texture;
  uniform vec2 u_resolution;
  uniform float u_threshold_low;
  uniform float u_threshold_high;
  uniform float u_direction; // 0.0 = horizontal, 1.0 = vertical
  uniform float u_pass;

  float getLuminance(vec3 c) {
    return dot(c, vec3(0.299, 0.587, 0.114));
  }

  bool inSortRange(float lum) {
    return lum >= u_threshold_low && lum <= u_threshold_high;
  }

  void main() {
    vec2 pixel = 1.0 / u_resolution;
    vec2 dir = u_direction < 0.5 ? vec2(pixel.x, 0.0) : vec2(0.0, pixel.y);

    vec4 current = texture2D(u_texture, v_texCoord);
    float currentLum = getLuminance(current.rgb);

    // 奇数/偶数パスで隣接ペアを選択（バブルソート的）
    float coord = u_direction < 0.5 ? v_texCoord.x : v_texCoord.y;
    float pixelIndex = coord * (u_direction < 0.5 ? u_resolution.x : u_resolution.y);
    float parity = mod(u_pass, 2.0);
    float isOddPixel = mod(floor(pixelIndex), 2.0);

    // このピクセルがソート範囲外なら元の色を出力
    if (!inSortRange(currentLum)) {
      gl_FragColor = current;
      return;
    }

    // 比較方向を決定（奇数パスか偶数パスかで交互に切り替え）
    float compareDir = (isOddPixel == parity) ? 1.0 : -1.0;
    vec2 neighborCoord = v_texCoord + dir * compareDir;

    // 範囲外チェック
    if (neighborCoord.x < 0.0 || neighborCoord.x > 1.0 ||
        neighborCoord.y < 0.0 || neighborCoord.y > 1.0) {
      gl_FragColor = current;
      return;
    }

    vec4 neighbor = texture2D(u_texture, neighborCoord);
    float neighborLum = getLuminance(neighbor.rgb);

    // 隣接ピクセルがソート範囲外なら元の色を出力
    if (!inSortRange(neighborLum)) {
      gl_FragColor = current;
      return;
    }

    // 比較 & 条件付きスワップ
    // compareDir > 0: 右/下の隣を見ている → 暗い方を選ぶ
    // compareDir < 0: 左/上の隣を見ている → 明るい方を選ぶ
    if (compareDir > 0.0) {
      // この位置は「左側」: 小さい値を保持
      gl_FragColor = currentLum <= neighborLum ? current : neighbor;
    } else {
      // この位置は「右側」: 大きい値を保持
      gl_FragColor = currentLum >= neighborLum ? current : neighbor;
    }
  }
`;

export class PixelSortEffect {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = createWebGLContext(canvas);
    this.program = createProgram(this.gl, VERTEX_SHADER, SORT_FRAGMENT_SHADER);
    this.buffers = createQuadBuffers(this.gl);

    // テクスチャとフレームバッファ（ピンポン）
    this.videoTexture = createTexture(this.gl);
    this.texA = null;
    this.texB = null;
    this.fbA = null;
    this.fbB = null;
    this.lastWidth = 0;
    this.lastHeight = 0;

    // Uniforms
    this.gl.useProgram(this.program);
    this.u_texture = this.gl.getUniformLocation(this.program, 'u_texture');
    this.u_resolution = this.gl.getUniformLocation(this.program, 'u_resolution');
    this.u_threshold_low = this.gl.getUniformLocation(this.program, 'u_threshold_low');
    this.u_threshold_high = this.gl.getUniformLocation(this.program, 'u_threshold_high');
    this.u_direction = this.gl.getUniformLocation(this.program, 'u_direction');
    this.u_pass = this.gl.getUniformLocation(this.program, 'u_pass');

    // Default parameters
    this.thresholdLow = 0.15;
    this.thresholdHigh = 0.85;
    this.intensity = 16; // ソートパス数
    this.direction = 0; // 0: horizontal, 1: vertical
  }

  static getParams() {
    return [
      { key: 'thresholdLow', label: '下限閾値', min: 0, max: 1, step: 0.01, default: 0.15 },
      { key: 'thresholdHigh', label: '上限閾値', min: 0, max: 1, step: 0.01, default: 0.85 },
      { key: 'intensity', label: '強度', min: 1, max: 64, step: 1, default: 16 },
      { key: 'direction', label: '方向', type: 'select', options: [
        { value: 0, label: '水平' },
        { value: 1, label: '垂直' }
      ], default: 0 }
    ];
  }

  setParam(key, value) {
    if (key === 'thresholdLow') this.thresholdLow = value;
    if (key === 'thresholdHigh') this.thresholdHigh = value;
    if (key === 'intensity') this.intensity = Math.round(value);
    if (key === 'direction') this.direction = value;
  }

  _ensureFBOs(width, height) {
    if (this.lastWidth === width && this.lastHeight === height) return;

    const gl = this.gl;

    // 古いものを削除
    if (this.texA) gl.deleteTexture(this.texA);
    if (this.texB) gl.deleteTexture(this.texB);
    if (this.fbA) gl.deleteFramebuffer(this.fbA);
    if (this.fbB) gl.deleteFramebuffer(this.fbB);

    this.texA = createTexture(gl, width, height);
    this.texB = createTexture(gl, width, height);
    this.fbA = createFramebuffer(gl, this.texA);
    this.fbB = createFramebuffer(gl, this.texB);

    this.lastWidth = width;
    this.lastHeight = height;
  }

  render(video) {
    const gl = this.gl;
    const w = video.videoWidth;
    const h = video.videoHeight;

    if (!w || !h) return;

    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    this._ensureFBOs(w, h);

    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    gl.uniform2f(this.u_resolution, w, h);
    gl.uniform1f(this.u_threshold_low, this.thresholdLow);
    gl.uniform1f(this.u_threshold_high, this.thresholdHigh);
    gl.uniform1f(this.u_direction, this.direction);

    // ビデオフレームをテクスチャAにコピー
    uploadVideoTexture(gl, this.videoTexture, video);

    // まずビデオテクスチャ → FBO Aにパス
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
    gl.uniform1i(this.u_texture, 0);
    gl.uniform1f(this.u_pass, 0);
    drawQuad(gl, this.program, this.buffers.positionBuffer, this.buffers.texCoordBuffer);

    // ピンポンでソートイテレーション
    for (let i = 1; i < this.intensity; i++) {
      const readTex = (i % 2 === 1) ? this.texA : this.texB;
      const writeFB = (i % 2 === 1) ? this.fbB : this.fbA;

      gl.bindFramebuffer(gl.FRAMEBUFFER, writeFB);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, readTex);
      gl.uniform1i(this.u_texture, 0);
      gl.uniform1f(this.u_pass, i);
      drawQuad(gl, this.program, this.buffers.positionBuffer, this.buffers.texCoordBuffer);
    }

    // 最終パスを画面に描画
    const finalTex = (this.intensity % 2 === 1) ? this.texA : this.texB;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, finalTex);
    gl.uniform1i(this.u_texture, 0);
    gl.uniform1f(this.u_pass, this.intensity);
    drawQuad(gl, this.program, this.buffers.positionBuffer, this.buffers.texCoordBuffer);
  }

  destroy() {
    const gl = this.gl;
    gl.deleteProgram(this.program);
    gl.deleteTexture(this.videoTexture);
    if (this.texA) gl.deleteTexture(this.texA);
    if (this.texB) gl.deleteTexture(this.texB);
    if (this.fbA) gl.deleteFramebuffer(this.fbA);
    if (this.fbB) gl.deleteFramebuffer(this.fbB);
    gl.deleteBuffer(this.buffers.positionBuffer);
    gl.deleteBuffer(this.buffers.texCoordBuffer);
  }
}
