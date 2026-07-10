/**
 * Quadtree Effect — 四分木探索エフェクト（Canvas 2D）
 * 
 * ビデオフレームを再帰的に4分割し、各領域の色の分散を計算。
 * 分散が閾値以下なら平均色で矩形を描画、超えたらさらに分割。
 * 
 * パラメータ:
 *   - detailThreshold: 分割閾値（小さいほど細かく分割）
 *   - maxDepth: 最大分割深度
 *   - showBorders: 枠線の表示
 *   - borderColor: 枠線の色
 */

export class QuadtreeEffect {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // 作業用のオフスクリーンCanvas（縮小版）
    this.workCanvas = document.createElement('canvas');
    this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });

    // 処理解像度（パフォーマンスのため縮小）
    this.processWidth = 480;
    this.processHeight = 360;

    // Default parameters
    this.detailThreshold = 30;
    this.maxDepth = 6;
    this.showBorders = true;
    this.blackBorder = false;
    this.borderColor = 'rgba(0, 255, 200, 0.3)';
    this.minSize = 4;
  }

  static getParams() {
    return [
      { key: 'detailThreshold', label: '分割閾値', min: 5, max: 100, step: 1, default: 30 },
      { key: 'maxDepth', label: '最大深度', min: 2, max: 8, step: 1, default: 6 },
      { key: 'showBorders', label: '枠線表示', type: 'toggle', default: true },
      { key: 'blackBorder', label: '黒枠線', type: 'toggle', default: false }
    ];
  }

  setParam(key, value) {
    if (key === 'detailThreshold') this.detailThreshold = value;
    if (key === 'maxDepth') this.maxDepth = Math.round(value);
    if (key === 'showBorders') this.showBorders = value;
    if (key === 'blackBorder') {
      this.blackBorder = value;
      this.borderColor = value ? 'rgba(0, 0, 0, 0.75)' : 'rgba(0, 255, 200, 0.3)';
    }
  }

  /**
   * 領域のピクセルの色分散を計算
   */
  _computeVariance(imageData, x, y, w, h, dataWidth) {
    let totalR = 0, totalG = 0, totalB = 0;
    let count = 0;

    // サンプリングステップ（パフォーマンス最適化）
    const stepX = Math.max(1, Math.floor(w / 8));
    const stepY = Math.max(1, Math.floor(h / 8));

    for (let py = y; py < y + h; py += stepY) {
      for (let px = x; px < x + w; px += stepX) {
        const idx = (py * dataWidth + px) * 4;
        totalR += imageData[idx];
        totalG += imageData[idx + 1];
        totalB += imageData[idx + 2];
        count++;
      }
    }

    if (count === 0) return { variance: 0, avgR: 0, avgG: 0, avgB: 0 };

    const avgR = totalR / count;
    const avgG = totalG / count;
    const avgB = totalB / count;

    let variance = 0;
    for (let py = y; py < y + h; py += stepY) {
      for (let px = x; px < x + w; px += stepX) {
        const idx = (py * dataWidth + px) * 4;
        const dr = imageData[idx] - avgR;
        const dg = imageData[idx + 1] - avgG;
        const db = imageData[idx + 2] - avgB;
        variance += dr * dr + dg * dg + db * db;
      }
    }
    variance /= count;

    return { variance: Math.sqrt(variance), avgR, avgG, avgB };
  }

  /**
   * 再帰的にQuadtreeを構築・描画
   */
  _subdivide(imageData, dataWidth, x, y, w, h, depth, scaleX, scaleY) {
    if (w < this.minSize || h < this.minSize || depth >= this.maxDepth) {
      this._drawRect(imageData, dataWidth, x, y, w, h, scaleX, scaleY);
      return;
    }

    const { variance, avgR, avgG, avgB } = this._computeVariance(imageData, x, y, w, h, dataWidth);

    if (variance < this.detailThreshold) {
      // 分散が閾値以下 → 平均色で矩形を描画
      this._drawRectWithColor(x, y, w, h, avgR, avgG, avgB, scaleX, scaleY);
      return;
    }

    // 4分割
    const hw = Math.floor(w / 2);
    const hh = Math.floor(h / 2);

    this._subdivide(imageData, dataWidth, x, y, hw, hh, depth + 1, scaleX, scaleY);
    this._subdivide(imageData, dataWidth, x + hw, y, w - hw, hh, depth + 1, scaleX, scaleY);
    this._subdivide(imageData, dataWidth, x, y + hh, hw, h - hh, depth + 1, scaleX, scaleY);
    this._subdivide(imageData, dataWidth, x + hw, y + hh, w - hw, h - hh, depth + 1, scaleX, scaleY);
  }

  _drawRect(imageData, dataWidth, x, y, w, h, scaleX, scaleY) {
    const { avgR, avgG, avgB } = this._computeVariance(imageData, x, y, w, h, dataWidth);
    this._drawRectWithColor(x, y, w, h, avgR, avgG, avgB, scaleX, scaleY);
  }

  _drawRectWithColor(x, y, w, h, r, g, b, scaleX, scaleY) {
    const dx = x * scaleX;
    const dy = y * scaleY;
    const dw = w * scaleX;
    const dh = h * scaleY;

    this.ctx.fillStyle = `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
    this.ctx.fillRect(dx, dy, dw, dh);

    if (this.showBorders) {
      this.ctx.strokeStyle = this.borderColor;
      this.ctx.lineWidth = 0.5;
      this.ctx.strokeRect(dx, dy, dw, dh);
    }
  }

  render(video) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;

    // 出力Canvasをビデオサイズに合わせる
    if (this.canvas.width !== vw || this.canvas.height !== vh) {
      this.canvas.width = vw;
      this.canvas.height = vh;
    }

    // アスペクト比を維持した処理解像度を計算
    const aspect = vw / vh;
    let pw, ph;
    if (aspect > 1) {
      pw = this.processWidth;
      ph = Math.round(pw / aspect);
    } else {
      ph = this.processHeight;
      pw = Math.round(ph * aspect);
    }

    this.workCanvas.width = pw;
    this.workCanvas.height = ph;

    // ビデオフレームを縮小Canvasに描画
    this.workCtx.drawImage(video, 0, 0, pw, ph);
    const imageData = this.workCtx.getImageData(0, 0, pw, ph);
    const data = imageData.data;

    // 出力Canvasをクリア
    this.ctx.clearRect(0, 0, vw, vh);

    // スケール比率
    const scaleX = vw / pw;
    const scaleY = vh / ph;

    // Quadtree分割＆描画
    this._subdivide(data, pw, 0, 0, pw, ph, 0, scaleX, scaleY);
  }

  destroy() {
    // Canvas 2Dは特にリソース解放不要
  }
}
