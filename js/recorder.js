/**
 * Recorder Module — MediaRecorder によるエフェクト適用済みCanvas録画
 */

export class Recorder {
  constructor() {
    this.mediaRecorder = null;
    this.chunks = [];
    this.isRecording = false;
    this.startTime = 0;
    this.onTimeUpdate = null;
    this.timerInterval = null;
  }

  /**
   * 録画可能な MIME タイプを検出
   */
  getSupportedMimeType() {
    const types = [
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (const type of types) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return '';
  }

  /**
   * 録画を開始
   * @param {HTMLCanvasElement} canvas — エフェクト適用済みの表示用Canvas
   */
  start(canvas) {
    if (this.isRecording) return;

    const mimeType = this.getSupportedMimeType();
    if (!mimeType) {
      throw new Error('No supported video MIME type found');
    }

    const stream = canvas.captureStream(30); // 30 FPS
    const options = { mimeType, videoBitsPerSecond: 5000000 }; // 5 Mbps

    this.mediaRecorder = new MediaRecorder(stream, options);
    this.chunks = [];

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.mediaRecorder.onstop = () => {
      this._saveRecording(mimeType);
    };

    this.mediaRecorder.start(1000); // 1秒ごとにデータ収集
    this.isRecording = true;
    this.startTime = Date.now();

    // タイマー更新
    this.timerInterval = setInterval(() => {
      if (this.onTimeUpdate) {
        const elapsed = Date.now() - this.startTime;
        this.onTimeUpdate(elapsed);
      }
    }, 100);
  }

  /**
   * 録画を停止
   */
  stop() {
    if (!this.isRecording) return;

    this.mediaRecorder.stop();
    this.isRecording = false;

    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  /**
   * 録画データを保存
   */
  _saveRecording(mimeType) {
    if (this.chunks.length === 0) return;

    const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(this.chunks, { type: mimeType });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `glitch-cam-${this._timestamp()}.${extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // ダウンロード後にURLを解放
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  _timestamp() {
    const d = new Date();
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  }

  /**
   * 経過時間をフォーマット
   */
  static formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
}
