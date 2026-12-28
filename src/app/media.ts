function wrap(c: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, maxLines: number) {
  const words = text.split(/\s+/); const lines: string[] = []; let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => c.fillText(l, x, y + i * lh, maxW));
}
export function download(url: string, name: string) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }

/** Free local template thumbnail (not an AI image). */
export function thumbnailPNG(headline: string) {
  const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 1280, 720); g.addColorStop(0, '#1b1035'); g.addColorStop(1, '#b3261e');
  c.fillStyle = g; c.fillRect(0, 0, 1280, 720);
  c.fillStyle = '#ffd60a'; c.fillRect(70, 90, 180, 16);
  c.font = 'bold 104px system-ui, sans-serif'; c.fillStyle = '#fff'; c.textBaseline = 'top';
  wrap(c, headline, 70, 150, 1140, 140, 3);
  return cv.toDataURL('image/png');
}

export function scenes(script: string) {
  const s = script.split('\n').filter(l => /^\W*(scene|दृश्य)\s*\d+/i.test(l)).map(l => l.replace(/^\W*(scene|दृश्य)\s*\d+\W*/i, '').trim()).filter(Boolean);
  return (s.length ? s : script.split('\n').filter(l => l.trim() && !l.startsWith('[DEMO'))).slice(0, 8);
}

/** Renders a silent vertical caption video in the browser with MediaRecorder. */
export async function renderVideo(list: string[], secondsEach = 3): Promise<{ url: string; ext: string }> {
  if (typeof MediaRecorder === 'undefined') throw new Error('इस browser में video render support नहीं है');
  const cv = document.createElement('canvas'); cv.width = 720; cv.height = 1280;
  const c = cv.getContext('2d')!;
  const type = ['video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error('Video format supported नहीं है');
  const rec = new MediaRecorder(cv.captureStream(30), { mimeType: type });
  const chunks: Blob[] = [];
  rec.ondataavailable = e => chunks.push(e.data);
  const stopped = new Promise(r => { rec.onstop = r; });
  const draw = (i: number, p: number) => {
    c.fillStyle = ['#111827', '#1e1b4b', '#052e2b', '#3b0a1e'][i % 4]; c.fillRect(0, 0, 720, 1280);
    c.fillStyle = '#ffd60a'; c.fillRect(0, 0, 720 * p, 12);
    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = 'bold 56px system-ui, sans-serif';
    wrap(c, list[i], 360, 480, 620, 84, 8);
  };
  draw(0, 0); rec.start();
  for (let i = 0; i < list.length; i++) {
    const t0 = performance.now();
    while (performance.now() - t0 < secondsEach * 1000) {
      draw(i, (performance.now() - t0) / (secondsEach * 1000));
      await new Promise(r => setTimeout(r, 33));
    }
  }
  rec.stop(); await stopped;
  return { url: URL.createObjectURL(new Blob(chunks, { type })), ext: type.startsWith('video/mp4') ? 'mp4' : 'webm' };
}
