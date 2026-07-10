/**
 * GLITCH CAM — Main Application Controller
 * 
 * カメラ、エフェクト、録画を統合するメインコントローラー。
 * requestAnimationFrame ループでエフェクトを適用し、
 * 結果を表示用Canvasに描画する。
 */

import { Camera } from './camera.js';
import { Recorder } from './recorder.js';
import { BinarizeEffect } from './effects/binarize.js';
import { PixelSortEffect } from './effects/pixel-sort.js';
import { QuadtreeEffect } from './effects/quadtree.js';

class App {
  constructor() {
    // DOM Elements
    this.videoEl = document.getElementById('video-source');
    this.displayCanvas = document.getElementById('display-canvas');
    this.displayCtx = this.displayCanvas.getContext('2d');
    this.startupScreen = document.getElementById('startup-screen');
    this.startBtn = document.getElementById('start-btn');
    this.startupError = document.getElementById('startup-error');
    this.recordBtn = document.getElementById('record-btn');
    this.recIndicator = document.getElementById('rec-indicator');
    this.recTimer = document.getElementById('rec-timer');
    this.switchCamBtn = document.getElementById('switch-cam-btn');
    this.fpsCounter = document.getElementById('fps-counter');
    this.toast = document.getElementById('toast');

    // Modules
    this.camera = new Camera(this.videoEl);
    this.recorder = new Recorder();

    // Effect instances — 各エフェクト用に個別のCanvasを使用
    this.effectCanvases = {};
    this.effects = {};
    this.currentEffect = 'none';

    // Mask state
    this.maskType = 'none';
    this.maskCanvas = null;
    this.maskCtx = null;

    // Frame loop
    this.animationId = null;
    this.lastFrameTime = 0;
    this.frameCount = 0;
    this.fpsUpdateTime = 0;
    this.targetFps = 60; // Default target FPS

    this._initEffectCanvases();
    this._bindEvents();
  }

  /**
   * 各エフェクト用にオフスクリーンCanvasを作成
   */
  _initEffectCanvases() {
    const container = document.getElementById('preview-container');

    ['binarize', 'pixelsort', 'quadtree'].forEach(name => {
      const canvas = document.createElement('canvas');
      canvas.className = 'effect-canvas';
      canvas.style.display = 'none';
      container.appendChild(canvas);
      this.effectCanvases[name] = canvas;
    });
  }

  /**
   * イベントバインド
   */
  _bindEvents() {
    // 起動ボタン
    this.startBtn.addEventListener('click', () => this._startApp());

    // 録画ボタン
    this.recordBtn.addEventListener('click', () => this._toggleRecording());

    // カメラ切替（上部・下部両方のボタンに対応）
    document.querySelectorAll('[id^="switch-cam-btn"]').forEach(btn => {
      btn.addEventListener('click', () => this._switchCamera());
    });

    // エフェクトタブ
    document.querySelectorAll('.effect-tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        const effect = e.currentTarget.dataset.effect;
        this._switchEffect(effect);
      });
    });

    // 録画タイマー更新
    this.recorder.onTimeUpdate = (elapsed) => {
      this.recTimer.textContent = Recorder.formatTime(elapsed);
    };

    // パラメータスライダー
    document.querySelectorAll('.param-slider').forEach(slider => {
      slider.addEventListener('input', (e) => {
        this._handleParamChange(e.target);
      });
    });

    // トグルスイッチ
    document.querySelectorAll('.toggle-switch input').forEach(toggle => {
      toggle.addEventListener('change', (e) => {
        this._handleToggleChange(e.target);
      });
    });

    // 方向選択ボタン
    document.querySelectorAll('.param-select-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        this._handleSelectChange(e.currentTarget);
      });
    });

    // マスク選択ボタン
    document.querySelectorAll('.mask-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        this._handleMaskChange(e.currentTarget);
      });
    });

    // シャッターボタン
    const shutterBtn = document.getElementById('shutter-btn');
    if (shutterBtn) {
      shutterBtn.addEventListener('click', () => this._takePhoto());
    }

    // FPS選択ボタン
    document.querySelectorAll('.fps-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        this._handleFpsChange(e.currentTarget);
      });
    });
  }

  /**
   * アプリ起動
   */
  async _startApp() {
    try {
      this.startBtn.textContent = 'INITIALIZING...';
      this.startBtn.disabled = true;

      // カメラ起動
      const { width, height } = await this.camera.start();
      
      // 表示Canvas初期化
      this.displayCanvas.width = width;
      this.displayCanvas.height = height;

      // エフェクトインスタンスを作成
      this.effects.binarize = new BinarizeEffect(this.effectCanvases.binarize);
      this.effects.pixelsort = new PixelSortEffect(this.effectCanvases.pixelsort);
      this.effects.quadtree = new QuadtreeEffect(this.effectCanvases.quadtree);

      // 起動画面を非表示
      this.startupScreen.classList.add('hidden');
      setTimeout(() => {
        this.startupScreen.style.display = 'none';
      }, 600);

      // レンダリングループ開始
      this._startLoop();

      this._showToast('カメラ起動完了');
    } catch (err) {
      console.error('Startup error:', err);
      this.startupError.style.display = 'block';
      this.startupError.textContent = `カメラアクセスに失敗しました: ${err.message}`;
      this.startBtn.textContent = 'RETRY';
      this.startBtn.disabled = false;
    }
  }

  /**
   * レンダリングループ
   */
  _startLoop() {
    const loop = (timestamp) => {
      this.animationId = requestAnimationFrame(loop);

      if (!this.camera.isReady()) return;

      // FPS制限のスロットリング
      const interval = 1000 / this.targetFps;
      const elapsed = timestamp - this.lastFrameTime;

      if (this.lastFrameTime !== 0 && elapsed < interval) {
        return; // 設定したフレームレートの間隔に満たない場合は描画をスキップ
      }

      // 描画間隔を更新（時間のズレを補正）
      this.lastFrameTime = timestamp - (this.lastFrameTime === 0 ? 0 : (elapsed % interval));

      // 実測FPSの計算・表示
      this.frameCount++;
      if (timestamp - this.fpsUpdateTime >= 1000) {
        this.fpsCounter.textContent = `${this.frameCount} FPS`;
        this.frameCount = 0;
        this.fpsUpdateTime = timestamp;
      }

      // エフェクト適用
      this._renderFrame();
    };

    this.lastFrameTime = 0;
    this.animationId = requestAnimationFrame(loop);
  }

  /**
   * 1フレームを処理・描画
   */
  _renderFrame() {
    const video = this.videoEl;
    const dw = this.displayCanvas.width;
    const dh = this.displayCanvas.height;

    if (this.currentEffect === 'none') {
      // エフェクトなし — 直接描画
      this.displayCtx.drawImage(video, 0, 0, dw, dh);
    } else if (this.effects[this.currentEffect]) {
      const effect = this.effects[this.currentEffect];
      const effectCanvas = this.effectCanvases[this.currentEffect];

      // エフェクトを適用
      effect.render(video);

      if (this.maskType === 'none') {
        // エフェクト結果を表示用Canvasにコピー
        this.displayCtx.drawImage(effectCanvas, 0, 0, dw, dh);
      } else {
        // マスクを適用して描画
        if (!this.maskCanvas) {
          this.maskCanvas = document.createElement('canvas');
          this.maskCtx = this.maskCanvas.getContext('2d');
        }

        if (this.maskCanvas.width !== dw || this.maskCanvas.height !== dh) {
          this.maskCanvas.width = dw;
          this.maskCanvas.height = dh;
        }

        // 1. オリジナル映像を描画
        this.displayCtx.drawImage(video, 0, 0, dw, dh);

        // 2. マスクキャンバスにエフェクト結果を描画
        this.maskCtx.clearRect(0, 0, dw, dh);
        this.maskCtx.drawImage(effectCanvas, 0, 0, dw, dh);

        // 3. マスクキャンバスにCompositeOperationでブレンド用マスクを適用
        this.maskCtx.save();
        this.maskCtx.globalCompositeOperation = 'destination-in';

        const grad = this._createMaskGradient(this.maskCtx, dw, dh);
        this.maskCtx.fillStyle = grad;
        this.maskCtx.fillRect(0, 0, dw, dh);
        this.maskCtx.restore();

        // 4. マスクしたエフェクトをメイン画面に描画
        this.displayCtx.drawImage(this.maskCanvas, 0, 0, dw, dh);
      }
    }
  }

  _createMaskGradient(ctx, w, h) {
    if (this.maskType === 'linear') {
      // 画面半分スプリットマスク（左側オリジナル、右側エフェクト）
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.4, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.6, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 1)');
      return grad;
    } else if (this.maskType === 'radial') {
      // 円形マスク（中心オリジナル、外側エフェクト）
      const grad = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.45);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.2, 'rgba(0, 0, 0, 0)');
      grad.addColorStop(0.6, 'rgba(0, 0, 0, 1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 1)');
      return grad;
    }
    return '#ffffff';
  }

  /**
   * エフェクト切替
   */
  _switchEffect(effectName) {
    this.currentEffect = effectName;

    // タブのアクティブ状態を更新
    document.querySelectorAll('.effect-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.effect === effectName);
    });

    // パラメータパネルの表示切替
    document.querySelectorAll('.param-group').forEach(group => {
      group.classList.toggle('active', group.dataset.effect === effectName);
    });

    // エフェクトCanvasの表示切替
    Object.keys(this.effectCanvases).forEach(name => {
      this.effectCanvases[name].style.display = 'none';
    });

    this._showToast(this._getEffectLabel(effectName));
  }

  _getEffectLabel(name) {
    const labels = {
      'none': 'エフェクトOFF',
      'binarize': '2値化',
      'pixelsort': 'ピクセルソート',
      'quadtree': '四分木探索'
    };
    return labels[name] || name;
  }

  /**
   * パラメータ変更ハンドラ
   */
  _handleParamChange(slider) {
    const effect = slider.dataset.effect;
    const param = slider.dataset.param;
    const value = parseFloat(slider.value);

    // 値表示を更新
    const valueDisplay = slider.nextElementSibling;
    if (valueDisplay && valueDisplay.classList.contains('param-value')) {
      valueDisplay.textContent = value % 1 === 0 ? value.toString() : value.toFixed(2);
    }

    // エフェクトにパラメータを送信
    if (this.effects[effect]) {
      this.effects[effect].setParam(param, value);
    }
  }

  /**
   * トグル変更ハンドラ
   */
  _handleToggleChange(toggle) {
    const effect = toggle.dataset.effect;
    const param = toggle.dataset.param;
    const value = toggle.checked;

    if (this.effects[effect]) {
      this.effects[effect].setParam(param, value);
    }
  }

  /**
   * セレクト変更ハンドラ
   */
  _handleSelectChange(btn) {
    const effect = btn.dataset.effect;
    const param = btn.dataset.param;
    const value = parseFloat(btn.dataset.value);

    // 同グループの他のボタンのアクティブを解除
    btn.parentElement.querySelectorAll('.param-select-btn').forEach(b => {
      b.classList.toggle('active', b === btn);
    });

    if (this.effects[effect]) {
      this.effects[effect].setParam(param, value);
    }
  }

  /**
   * 録画切替
   */
  _toggleRecording() {
    if (this.recorder.isRecording) {
      this.recorder.stop();
      this.recordBtn.classList.remove('recording');
      this.recIndicator.classList.remove('active');
      this._showToast('録画を保存しました');
    } else {
      try {
        this.recorder.start(this.displayCanvas);
        this.recordBtn.classList.add('recording');
        this.recIndicator.classList.add('active');
        this._showToast('録画開始');
      } catch (err) {
        this._showToast('録画に失敗しました: ' + err.message);
      }
    }
  }

  /**
   * カメラ切替
   */
  async _switchCamera() {
    try {
      const wasRecording = this.recorder.isRecording;
      if (wasRecording) {
        this.recorder.stop();
      }

      const { width, height } = await this.camera.switchCamera();
      this.displayCanvas.width = width;
      this.displayCanvas.height = height;

      this._showToast(this.camera.facingMode === 'user' ? 'フロントカメラ' : 'リアカメラ');

      if (wasRecording) {
        this.recorder.start(this.displayCanvas);
      }
    } catch (err) {
      this._showToast('カメラ切替に失敗しました');
    }
  }

  /**
   * トースト通知
   */
  _showToast(message) {
    this.toast.textContent = message;
    this.toast.classList.add('show');
    clearTimeout(this._toastTimeout);
    this._toastTimeout = setTimeout(() => {
      this.toast.classList.remove('show');
    }, 2000);
  }

  /**
   * マスク変更ハンドラ
   */
  _handleMaskChange(btn) {
    const mask = btn.dataset.mask;
    this.maskType = mask;

    document.querySelectorAll('.mask-btn').forEach(b => {
      b.classList.toggle('active', b === btn);
    });

    this._showToast(this._getMaskLabel(mask));
  }

  _getMaskLabel(mask) {
    const labels = {
      'none': 'マスクなし',
      'linear': 'スプリットマスク',
      'radial': 'サークルマスク'
    };
    return labels[mask] || mask;
  }

  /**
   * 静止画撮影機能
   */
  _takePhoto() {
    try {
      // 1. Capture current display canvas as data URL
      const dataUrl = this.displayCanvas.toDataURL('image/jpeg', 0.95);

      // 2. Download helper
      const link = document.createElement('a');
      const date = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '_');
      link.download = `GLITCH_CAM_${date}.jpg`;
      link.href = dataUrl;
      link.click();

      // 3. Play screen flash effect
      const flash = document.createElement('div');
      flash.className = 'camera-flash';
      document.body.appendChild(flash);

      // Trigger CSS animation
      setTimeout(() => flash.classList.add('active'), 10);
      setTimeout(() => flash.remove(), 400);

      this._showToast('写真を保存しました');
    } catch (err) {
      console.error('Photo capture error:', err);
      this._showToast('写真の撮影に失敗しました');
    }
  }

  /**
   * FPS変更ハンドラ
   */
  _handleFpsChange(btn) {
    const fps = parseInt(btn.dataset.fps, 10);
    this.targetFps = fps;

    document.querySelectorAll('.fps-btn').forEach(b => {
      b.classList.toggle('active', b === btn);
    });

    this._showToast(`${fps} FPS に変更`);
  }
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  new App();
});
