/**
 * Camera Module — getUserMedia によるカメラストリーム制御
 */

export class Camera {
  constructor(videoElement) {
    this.video = videoElement;
    this.stream = null;
    this.facingMode = 'environment'; // 背面カメラ
    this.width = 1280;
    this.height = 720;
  }

  async start() {
    if (this.stream) {
      this.stop();
    }

    const constraints = {
      video: {
        facingMode: this.facingMode,
        width: { ideal: this.width },
        height: { ideal: this.height }
      },
      audio: false
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.video.srcObject = this.stream;
      await this.video.play();

      // 実際の解像度を取得
      const track = this.stream.getVideoTracks()[0];
      const settings = track.getSettings();
      this.width = settings.width || this.width;
      this.height = settings.height || this.height;

      return { width: this.width, height: this.height };
    } catch (err) {
      console.error('Camera access failed:', err);
      throw err;
    }
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
  }

  async switchCamera() {
    this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
    return this.start();
  }

  isReady() {
    return this.video.readyState >= 2;
  }
}
