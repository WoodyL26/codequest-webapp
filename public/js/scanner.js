import { h } from './ui.js';

let jsQRLoading = null;

function loadJsQR() {
  jsQRLoading ??= new Promise((resolve, reject) => {
    if (window.jsQR) return resolve(window.jsQR);
    const script = document.createElement('script');
    script.src = '/vendor/jsqr/jsQR.js';
    script.onload = () => resolve(window.jsQR);
    script.onerror = () => {
      jsQRLoading = null;
      reject(new Error('The scanner could not load. Check your connection, or ask your teacher for the backup code.'));
    };
    document.head.append(script);
  });
  return jsQRLoading;
}

export function cardFromQr(text) {
  try {
    const url = new URL(text);
    if (url.pathname !== '/play') return null;
    const cardNo = Number(url.searchParams.get('card'));
    if (!Number.isInteger(cardNo) || cardNo < 1 || cardNo > 30) return null;
    return { cardNo, code: url.searchParams.get('code') || '' };
  } catch {
    return null;
  }
}

function cameraMessage(err) {
  if (err.name === 'NotAllowedError' || err.name === 'SecurityError') {
    return 'Camera access is blocked. Allow the camera for this site in your browser settings, or ask your teacher for the backup code.';
  }
  if (err.name === 'NotFoundError' || err.name === 'OverconstrainedError') {
    return 'No camera was found on this device. Ask your teacher for the backup code.';
  }
  if (err.name === 'NotReadableError') {
    return 'The camera is being used by another app. Close it, then try again.';
  }
  return err.message || 'The camera could not start. Ask your teacher for the backup code.';
}

let dialog = null;

function buildDialog() {
  const video = h('video', { className: 'scanner-video', playsinline: true, muted: true, 'aria-hidden': 'true' });
  const status = h('p', { className: 'scanner-status', role: 'status' });
  const close = h('button', { className: 'btn btn-secondary btn-block', type: 'button' }, 'Cancel');
  const el = h(
    'dialog',
    { className: 'scanner', 'aria-labelledby': 'scanner-title' },
    h('h2', { id: 'scanner-title' }, 'Scan a card'),
    h('div', { className: 'scanner-view' }, video, h('span', { className: 'scanner-frame', 'aria-hidden': 'true' })),
    status,
    close,
  );
  video.muted = true;
  close.addEventListener('click', () => el.close());
  document.body.append(el);
  return { el, video, status };
}

export async function openScanner() {
  dialog ??= buildDialog();
  const { el, video, status } = dialog;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let stream = null;
  let frame = 0;
  let stopped = false;

  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  el.addEventListener('close', stop, { once: true });
  status.textContent = 'Starting the camera…';
  status.classList.remove('scanner-status--error');
  el.showModal();

  const fail = (message) => {
    stop();
    status.textContent = message;
    status.classList.add('scanner-status--error');
  };

  if (!navigator.mediaDevices?.getUserMedia) {
    return fail(
      'The camera only works on the secure (https) address of CodeQuest. Open the link your teacher gave you, or ask your teacher for the backup code.',
    );
  }

  const [script, camera] = await Promise.allSettled([
    loadJsQR(),
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }),
  ]);
  if (camera.status === 'fulfilled') stream = camera.value;
  if (camera.status === 'rejected') return fail(cameraMessage(camera.reason));
  if (script.status === 'rejected') return fail(cameraMessage(script.reason));
  const jsQR = script.value;
  if (stopped) return stream.getTracks().forEach((t) => t.stop());

  video.srcObject = stream;
  await video.play().catch(() => {});
  status.textContent = "Point the camera at the QR code on your teacher's screen.";

  let lastWarning = 0;
  const scan = () => {
    if (stopped) return;
    if (video.readyState >= video.HAVE_ENOUGH_DATA) {
      const scale = Math.min(1, 480 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
      if (code) {
        const card = cardFromQr(code.data);
        if (card?.code) {
          status.textContent = `Card ${card.cardNo} found. Opening it…`;
          navigator.vibrate?.(80);
          stop();
          location.href = `/play?card=${card.cardNo}&code=${encodeURIComponent(card.code)}`;
          return;
        }
        if (card && Date.now() - lastWarning > 2000) {
          lastWarning = Date.now();
          status.textContent = "That's an old card QR code. Scan the code that pops up on your teacher's screen after you roll.";
        }
        if (Date.now() - lastWarning > 2000) {
          lastWarning = Date.now();
          status.textContent = "That QR code isn't a CodeQuest card. Point the camera at the code on your teacher's screen.";
        }
      }
    }
    frame = requestAnimationFrame(scan);
  };
  frame = requestAnimationFrame(scan);
}

export function bindScanButton(button) {
  button?.addEventListener('click', () => openScanner());
}
