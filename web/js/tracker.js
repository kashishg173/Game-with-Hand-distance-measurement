// Webcam + MediaPipe hand tracking. Video is processed in the browser and never uploaded.
import { openness, palmSize } from './hand.js';

const VERSION = '1.5.0';
const LIBRARY = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const BONES = [
  [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17],
];

/** An error whose message is written for the player. */
export class SetupError extends Error {}

async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new SetupError('This page needs https:// or localhost to use the camera.');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
    });
  } catch (error) {
    throw new SetupError(
      {
        NotAllowedError: 'Camera access was blocked. Allow it from the icon in the address bar, then try again.',
        NotFoundError: 'No camera was found on this device.',
        NotReadableError: 'Another app is using the camera. Close it, then try again.',
      }[error.name] ?? `The camera could not start (${error.name}).`,
    );
  }
}

const close = (stream) => stream?.getTracks().forEach((track) => track.stop());

/** True when the browser fakes a graphics card in software, which is slower than using the CPU directly. */
function isSoftwareGpu(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  return /swiftshader|llvmpipe|software|basic render/i.test(name);
}

async function loadModel(useGpu) {
  const { FilesetResolver, HandLandmarker } = await import(`${LIBRARY}/vision_bundle.mjs`);
  const files = await FilesetResolver.forVisionTasks(`${LIBRARY}/wasm`);
  const create = (delegate) =>
    HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate },
      runningMode: 'VIDEO',
      numHands: 1,
    });
  return useGpu ? create('GPU').catch(() => create('CPU')) : create('CPU');
}

export class Tracker {
  /** onLost runs if the camera is unplugged or its permission is taken away. */
  constructor(video, canvas, onLost = () => {}) {
    Object.assign(this, { video, canvas, onLost, lastFrame: -1, attempt: 0 });
  }

  /** Resolves to false if stop() was called before everything was ready. */
  async start() {
    this.stop();
    const { attempt } = this;
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) {
      throw new SetupError('Hand tracking needs WebGL. Turn on hardware acceleration in your browser settings, or use a mouse.');
    }
    const stream = await openCamera();
    if (attempt !== this.attempt) {
      close(stream);
      return false;
    }
    this.video.srcObject = stream;
    stream.getVideoTracks()[0].addEventListener('ended', () => attempt === this.attempt && this.onLost());
    await this.video.play();
    this.model ??= await loadModel(!isSoftwareGpu(gl));
    return attempt === this.attempt;
  }

  /** Turns the camera off, including its light. */
  stop() {
    this.attempt++;
    close(this.video.srcObject);
    this.video.srcObject = null;
    this.lastFrame = -1;
    this.draw(null);
  }

  /** undefined = no new camera frame yet, null = no hand, otherwise { width, length, open }. */
  poll(now) {
    const { video } = this;
    if (!this.model || video.readyState < 2 || video.currentTime === this.lastFrame) return undefined;
    this.lastFrame = video.currentTime;
    const result = this.model.detectForVideo(video, now);
    const image = result.landmarks[0];
    const world = result.worldLandmarks[0];
    this.draw(image);
    if (!image) return null;
    return {
      ...palmSize(image, video.videoWidth, video.videoHeight),
      open: openness(world),
    };
  }

  draw(points) {
    const { canvas, video } = this;
    if (video.videoWidth && canvas.width !== video.videoWidth) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (!points) return;
    g.strokeStyle = '#ffcf33';
    g.lineWidth = canvas.width / 110;
    g.lineCap = g.lineJoin = 'round';
    for (const bone of BONES) {
      g.beginPath();
      for (const i of bone) g.lineTo(points[i].x * canvas.width, points[i].y * canvas.height);
      g.stroke();
    }
  }
}
