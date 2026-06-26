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

    // Frame loop
    this.animationId = null;
    this.lastFrameTime = 0;
    this.frameCount = 0;
    this.fpsUpdateTime = 0;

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

    // カメラ切替
    this.switchCamBtn.addEventListener('click', () => this._switchCamera());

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

      // FPS計算
      this.frameCount++;
      if (timestamp - this.fpsUpdateTime >= 1000) {
        this.fpsCounter.textContent = `${this.frameCount} FPS`;
        this.frameCount = 0;
        this.fpsUpdateTime = timestamp;
      }

      // エフェクト適用
      this._renderFrame();
    };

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

      // エフェクト結果を表示用Canvasにコピー
      this.displayCtx.drawImage(effectCanvas, 0, 0, dw, dh);
    }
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
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  new App();
});
