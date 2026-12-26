import { createRoot, createSignal, createMemo, createEffect } from 'solid-js';
import { translations } from './messages';
import { advanceSeed, loadCounter } from './engine';
import type { Chart as LineChart } from 'chart.js';

declare const Chart: typeof import('chart.js');
type Point = { x: number; y: number };
type Plot = LineChart<'line', Point[]>;
type Language = keyof typeof translations;
type Message = keyof typeof translations.cs;
type Throw = { theta: number; x: number; intersect: boolean };
type Needle = Throw & { sideRand: number; cxRand: number };
type Params = { t: number; l: number; N: number; seed: number | null;
  showSinglePreview: boolean; useExtendedFormula: boolean };
const query = new URLSearchParams(location.search);
const counter = loadCounter(query.get('engine'));
const fast = query.get('fast') === '1';

// Preserve original whole-pixel chart sizes after Chart.js changed retinaScale.
// https://github.com/chartjs/Chart.js/blob/v4.6.1/src/helpers/helpers.dom.ts#L207-L244
class IntegerSizePlatform extends Chart.DomPlatform {
  bitmapWidth = 0;
  bitmapHeight = 0;
  getMaximumSize(canvas: HTMLCanvasElement, width?: number, height?: number, aspectRatio?: number) {
    const size = super.getMaximumSize(canvas, width, height, aspectRatio);
    const ratio = this.getDevicePixelRatio();
    this.bitmapWidth = Math.floor(size.width * ratio);
    this.bitmapHeight = Math.floor(size.height * ratio);
    return { width: Math.floor(size.width), height: Math.floor(size.height) };
  }

  restoreBitmapSize(chart: LineChart) {
    const canvas = chart.canvas;
    if (canvas.width === this.bitmapWidth && canvas.height === this.bitmapHeight) return;
    // The original renderer sized the bitmap before flooring the CSS dimensions.
    canvas.width = this.bitmapWidth;
    canvas.height = this.bitmapHeight;
    const ratio = chart.currentDevicePixelRatio;
    chart.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
}

const defaults: Params = {
  t: 10,
  l: 7,
  N: 50000,
  seed: null,
  showSinglePreview: true,
  useExtendedFormula: false
};

const maxVisualNeedles = 250;
const targetAnimationFrames = 200;
const observeChartVisibility = typeof IntersectionObserver === 'function';
const visibleCharts = new WeakSet();

function emptySeries(): { probView: boolean; pi: Point[]; absErr: Point[]; piCiWidth: Point[]; pDiff: Point[]; conv: Point[] } {
  return { probView: true, pi: [], absErr: [], piCiWidth: [], pDiff: [], conv: [] };
}

const state = {
  params: { ...defaults },
  running: false,
  paused: false,
  N_done: 0,
  K: 0,
  lastThrow: null as Needle | null,
  rng: Math.random,
  rafId: null as number | null,
  charts: {} as Record<string, Plot>,
  series: emptySeries(),
  chartStep: 50,
  lastChartSample: 0,
  lang: 'cs' as Language,
  showNeedleTrail: false,
  stepMode: false,
  stepDelayMs: 550,
  lastStepTs: 0,
  needleTrail: [] as Needle[],
  needleTrailCursor: 0
};

const dom = {
  tInput: document.getElementById('tInput') as HTMLInputElement,
  lInput: document.getElementById('lInput') as HTMLInputElement,
  nInput: document.getElementById('nInput') as HTMLInputElement,
  seedInput: document.getElementById('seedInput') as HTMLInputElement,
  langSwitch: document.getElementById('langSwitch') as HTMLButtonElement,
  previewToggle: document.getElementById('previewToggle') as HTMLInputElement,
  extendedToggle: document.getElementById('extendedToggle') as HTMLInputElement,
  startBtn: document.getElementById('startBtn') as HTMLButtonElement,
  pauseBtn: document.getElementById('pauseBtn') as HTMLButtonElement,
  resetBtn: document.getElementById('resetBtn') as HTMLButtonElement,
  keepNeedlesSwitch: document.getElementById('keepNeedlesSwitch') as HTMLInputElement,
  stepModeBtn: document.getElementById('stepModeBtn') as HTMLButtonElement,
  stepExplain: document.getElementById('stepExplain') as HTMLElement,
  status: document.getElementById('status') as HTMLElement,
  progress: document.getElementById('progress') as HTMLElement,
  slopeText: document.getElementById('slopeText') as HTMLElement,
  outPTheory: document.getElementById('outPTheory') as HTMLElement,
  outK: document.getElementById('outK') as HTMLElement,
  outPHat: document.getElementById('outPHat') as HTMLElement,
  outPiHat: document.getElementById('outPiHat') as HTMLElement,
  outAbsErr: document.getElementById('outAbsErr') as HTMLElement,
  outRelErr: document.getElementById('outRelErr') as HTMLElement,
  outCILow: document.getElementById('outCILow') as HTMLElement,
  outCIHigh: document.getElementById('outCIHigh') as HTMLElement,
  outPiCILow: document.getElementById('outPiCILow') as HTMLElement,
  outPiCIHigh: document.getElementById('outPiCIHigh') as HTMLElement,
  outPiCIWidth: document.getElementById('outPiCIWidth') as HTMLElement,
  outZTest: document.getElementById('outZTest') as HTMLElement,
  devPHat: document.getElementById('devPHat') as HTMLElement,
  devPiAbs: document.getElementById('devPiAbs') as HTMLElement,
  devPiRel: document.getElementById('devPiRel') as HTMLElement,
  throwCanvas: document.getElementById('throwCanvas') as HTMLCanvasElement,
  piChartTitle: document.getElementById('piChartTitle') as HTMLElement,
  errorChartTitle: document.getElementById('errorChartTitle') as HTMLElement,
  piChartNote: document.getElementById('piChartNote') as HTMLElement,
  errorChartNote: document.getElementById('errorChartNote') as HTMLElement
};

const t = (key: Message) => translations[state.lang][key] || key;
const fmtNum = (v: number | null, digits = 6) => (Number.isFinite(v) ? Number(v).toFixed(digits) : '-');
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const experimentControls = [
  dom.tInput,
  dom.lInput,
  dom.nInput,
  dom.seedInput,
  dom.previewToggle,
  dom.extendedToggle,
  dom.keepNeedlesSwitch,
  dom.stepModeBtn
];

function normalCdf(x: number) {
  const z = Math.abs(x);
  const tv = 1 / (1 + 0.2316419 * z);
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  let p = d * tv * (0.3193815 + tv * (-0.3565638 + tv * (1.781478 + tv * (-1.821256 + tv * 1.330274))));
  p = 1 - p;
  return x < 0 ? 1 - p : p;
}

const [language, setLanguage] = createSignal<Language>('cs');
const [status, setStatus] = createSignal<Message>('ready');
const [running, setRunning] = createSignal(false);
const [paused, setPaused] = createSignal(false);
const [stepMode, setStepMode] = createSignal(false);

function applyLanguage() {
  document.documentElement.lang = state.lang;
  document.title = t('pageTitle');
  dom.langSwitch.setAttribute('aria-label', t('langSwitchAria'));
  dom.langSwitch.setAttribute('aria-pressed', String(state.lang === 'en'));
  dom.langSwitch.querySelectorAll('.lang-chip').forEach((chip) => chip.classList.toggle('active', (chip as HTMLElement).dataset.lang === state.lang));
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const val = t(el.getAttribute('data-i18n') as Message);
    if (val.includes('<code>')) el.innerHTML = val; else el.textContent = val;
  });
  dom.seedInput.placeholder = t('seedPlaceholder');
  dom.keepNeedlesSwitch.checked = state.showNeedleTrail;
  updateStaticChartLanguage();
  drawVisualization();
  updateCharts();
}

function parseAndClampInputs() {
  let changed = false;
  let tVal = Number.parseFloat(dom.tInput.value); if (!Number.isFinite(tVal)) tVal = defaults.t;
  let lVal = Number.parseFloat(dom.lInput.value); if (!Number.isFinite(lVal)) lVal = defaults.l;
  let nVal = Math.trunc(Number.parseFloat(dom.nInput.value)); if (!Number.isFinite(nVal)) nVal = defaults.N;
  const tClamped = clamp(tVal, 0.0001, Number.MAX_SAFE_INTEGER);
  const lClamped = clamp(lVal, 0.0001, Number.MAX_SAFE_INTEGER);
  const nClamped = clamp(nVal, 1, 1000000);
  if (tVal !== tClamped || lVal !== lClamped || nVal !== nClamped) changed = true;

  let seed = null;
  if (dom.seedInput.value.trim() !== '') {
    const parsed = Math.trunc(Number.parseFloat(dom.seedInput.value));
    if (Number.isFinite(parsed)) seed = parsed | 0; else { seed = defaults.seed; changed = true; }
  }

  dom.tInput.value = String(tClamped);
  dom.lInput.value = String(lClamped);
  dom.nInput.value = String(nClamped);
  dom.seedInput.value = seed === null ? '' : String(seed);
  if (changed) setStatus('clamped');

  return {
    t: tClamped,
    l: lClamped,
    N: nClamped,
    seed,
    showSinglePreview: dom.previewToggle.checked,
    useExtendedFormula: dom.extendedToggle.checked
  };
}

function computeTheoryProbability(tVal: number, lVal: number, useExtendedFormula: boolean) {
  if (lVal <= tVal) return clamp((2 * lVal) / (Math.PI * tVal), 0, 1);
  if (!useExtendedFormula) return null;
  const r = lVal / tVal;
  return clamp((2 / Math.PI) * (r - Math.sqrt(r * r - 1) + Math.acos(tVal / lVal)), 0, 1);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function rand() {
    a += 0x6D2B79F5;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const makeRng = (seed: number | null) => (seed === null ? Math.random : mulberry32(seed));

function simulateThrow(tVal: number, lVal: number, rand: () => number) {
  const theta = rand() * (Math.PI / 2);
  const x = rand() * (tVal / 2);
  return { theta, x, intersect: x <= (lVal / 2) * Math.sin(theta) };
}

function computeMetrics() {
  const { N_done, K } = state;
  const { t: tVal, l: lVal, useExtendedFormula } = state.params;
  const pTheory = computeTheoryProbability(tVal, lVal, useExtendedFormula);
  const pHat = N_done > 0 ? K / N_done : null;
  const piHat = (lVal <= tVal && K > 0 && N_done > 0) ? (2 * lVal * N_done) / (tVal * K) : null;
  const absError = piHat === null ? null : Math.abs(piHat - Math.PI);
  const relError = absError === null ? null : absError / Math.PI;
  const pDiff = (pHat !== null && pTheory !== null) ? (pHat - pTheory) : null;
  const probAbsError = pDiff === null ? null : Math.abs(pDiff);

  let ciLow = null; let ciHigh = null; let ciReady = false;
  if (pHat !== null && N_done >= 30) {
    const margin = 1.96 * Math.sqrt((pHat * (1 - pHat)) / N_done);
    ciLow = clamp(pHat - margin, 0, 1); ciHigh = clamp(pHat + margin, 0, 1); ciReady = true;
  }

  let piCiLow = null; let piCiHigh = null; let piCiWidth = null;
  if (lVal <= tVal && pHat !== null && pHat > 0 && pHat < 1 && N_done >= 30 && piHat !== null) {
    const c = (2 * lVal) / tVal;
    const sePi = (c / (pHat * pHat)) * Math.sqrt((pHat * (1 - pHat)) / N_done);
    const m = 1.96 * sePi;
    if (Number.isFinite(m)) { piCiLow = piHat - m; piCiHigh = piHat + m; piCiWidth = 2 * m; }
  }

  let zScore = null; let pValue = null; let zReject = null;
  if (pTheory !== null && pHat !== null && N_done >= 30 && pTheory > 0 && pTheory < 1) {
    const se0 = Math.sqrt((pTheory * (1 - pTheory)) / N_done);
    if (se0 > 0) { zScore = (pHat - pTheory) / se0; pValue = 2 * (1 - normalCdf(Math.abs(zScore))); zReject = pValue < 0.05; }
  }

  return { pTheory, pHat, piHat, absError, relError, pDiff, probAbsError, ciLow, ciHigh, ciReady, piCiLow, piCiHigh, piCiWidth, zScore, pValue, zReject };
}

function estimateSlope(points: Point[]) {
  if (points.length < 2) return null;
  let sx = 0; let sy = 0; let sxy = 0; let sxx = 0;
  for (let i = 0; i < points.length; i += 1) { sx += points[i].x; sy += points[i].y; sxy += points[i].x * points[i].y; sxx += points[i].x * points[i].x; }
  const n = points.length; const den = n * sxx - sx * sx;
  return den === 0 ? null : (n * sxy - sx * sy) / den;
}

function setAxisLabel(chart: Plot, axis: 'x' | 'y', key: Message) {
  const title = chart.options.scales?.[axis]?.title;
  if (title) title.text = t(key);
}

function updateChartTitles() {
  const { probView } = state.series;
  dom.piChartTitle.textContent = probView ? t('piChartTitleProb') : t('piChartTitle');
  dom.errorChartTitle.textContent = probView ? t('errorChartTitleProb') : t('errorChartTitle');
  dom.piChartNote.innerHTML = probView ? t('piChartNoteProb') : t('piChartNote');
  dom.errorChartNote.innerHTML = probView ? t('errorChartNoteProb') : t('errorChartNote');
  if (state.charts.piChart) {
    state.charts.piChart.data.datasets[0].label = probView ? t('seriesProbLabel') : t('seriesPiLabel');
    state.charts.errorChart.data.datasets[0].label = probView ? t('seriesProbErrorLabel') : t('seriesPiErrorLabel');
    setAxisLabel(state.charts.piChart, 'y', probView ? 'yAxisProbLabel' : 'yAxisPiLabel');
    setAxisLabel(state.charts.errorChart, 'y', probView ? 'yAxisProbErrorLabel' : 'yAxisPiErrorLabel');
  }
}

function updateStaticChartLanguage() {
  if (!state.charts.piChart) return;
  setAxisLabel(state.charts.piChart, 'x', 'xAxisLabel');
  setAxisLabel(state.charts.errorChart, 'x', 'xAxisLabel');
  setAxisLabel(state.charts.ciWidthChart, 'x', 'xAxisLabel');
  setAxisLabel(state.charts.pDiffChart, 'x', 'xAxisLabel');
  setAxisLabel(state.charts.convChart, 'x', 'xAxisLogLabel');
  state.charts.ciWidthChart.data.datasets[0].label = t('seriesPiCiWidthLabel');
  state.charts.pDiffChart.data.datasets[0].label = t('seriesPDiffLabel');
  state.charts.convChart.data.datasets[0].label = t('seriesConvLabel');
  setAxisLabel(state.charts.ciWidthChart, 'y', 'yAxisPiCiWidthLabel');
  setAxisLabel(state.charts.pDiffChart, 'y', 'yAxisPDiffLabel');
  setAxisLabel(state.charts.convChart, 'y', 'yAxisLogErrorLabel');
}

function pushSeriesPoint(nVal: number, m: ReturnType<typeof computeMetrics>) {
  const probView = m.piHat === null;
  if (state.series.probView !== probView) {
    // Earlier probability samples cannot be plotted or fitted as π estimates.
    state.series.probView = probView;
    state.series.pi = [];
    state.series.absErr = [];
    state.series.conv = [];
  }
  const yMain = probView ? m.pHat : m.piHat;
  const yErr = probView ? m.probAbsError : m.absError;
  if (yMain !== null) state.series.pi.push({ x: nVal, y: yMain });
  if (yErr !== null) state.series.absErr.push({ x: nVal, y: yErr });
  if (m.piCiWidth !== null) state.series.piCiWidth.push({ x: nVal, y: m.piCiWidth });
  if (m.pDiff !== null) state.series.pDiff.push({ x: nVal, y: m.pDiff });
  if (yErr !== null && yErr > 0 && nVal > 1) state.series.conv.push({ x: Math.log10(nVal), y: Math.log10(yErr) });
}

function updateCharts() {
  if (!state.charts.piChart) return;
  updateChartTitles();
  state.charts.piChart.data.datasets[0].data = state.series.pi;
  state.charts.errorChart.data.datasets[0].data = state.series.absErr;
  state.charts.ciWidthChart.data.datasets[0].data = state.series.piCiWidth;
  state.charts.pDiffChart.data.datasets[0].data = state.series.pDiff;
  state.charts.convChart.data.datasets[0].data = state.series.conv;
  for (const chart of Object.values(state.charts)) {
    if (!observeChartVisibility || visibleCharts.has(chart.canvas)) chart.update('none');
  }
  const slope = estimateSlope(state.series.conv);
  dom.slopeText.textContent = `${t('slopeText')}${slope === null ? '-' : slope.toFixed(3)}`;
}

function snapshot() {
  return { metrics: computeMetrics(), params: state.params, done: state.N_done,
    hits: state.K, last: state.lastThrow };
}
const [result, setResult] = createSignal(snapshot());
function refreshOutputs() { setResult(snapshot()); }

// Keep hot loops and chart buffers out of the reactive graph. Track only
// the current reading and controls, and update changed fields independently.
function bindView() {
  const tr = (key: Message) => translations[language()][key];
  function text(element: HTMLElement, read: () => string) {
    createEffect(createMemo(read), value => { element.textContent = value; });
  }
  createEffect(language, () => applyLanguage());
  createEffect(running, active => {
    dom.startBtn.disabled = active;
    dom.pauseBtn.disabled = !active;
    for (const control of experimentControls) control.disabled = active;
  });
  text(dom.pauseBtn, () => tr(paused() ? 'resumeBtn' : 'pauseBtn'));
  text(dom.stepModeBtn, () => tr(stepMode() ? 'stepModeOn' : 'stepModeOff'));
  text(dom.status, () => tr(status()));
  text(dom.stepExplain, () => {
    const { last, done } = result();
    if (!stepMode()) return '';
    if (!running()) return last ? '' : tr('stepIdle');
    return last ? `${tr('stepThrow')} ${done}: theta=${last.theta.toFixed(3)}, x=${last.x.toFixed(3)}, intersect=${last.intersect}` : '';
  });
  text(dom.progress, () => `${tr('progressLabel')}: ${result().done} / ${result().params.N}`);
  text(dom.outK, () => String(result().hits));
  const metrics = () => result().metrics;
  text(dom.outPiHat, () => {
    const { params, hits } = result();
    if (params.l > params.t) return tr('piOnlyForShort');
    return hits ? fmtNum(metrics().piHat) : tr('notEnoughIntersections');
  });
  createEffect(createMemo(() => metrics().piHat === null), empty => {
    dom.outPiHat.classList.toggle('is-empty', empty);
  });
  text(dom.outZTest, () => {
    const { zScore, pValue, zReject } = metrics();
    return zScore === null || pValue === null ? '-' :
      `z=${fmtNum(zScore, 3)}, p=${fmtNum(pValue, 4)}, ${tr(zReject ? 'zReject' : 'zKeep')}`;
  });
  text(dom.outPTheory, () => fmtNum(metrics().pTheory));
  text(dom.outAbsErr, () => fmtNum(metrics().absError));
  text(dom.outRelErr, () => fmtNum(metrics().relError));
  text(dom.outPHat, () => fmtNum(metrics().pHat));
  text(dom.outCILow, () => fmtNum(metrics().ciLow));
  text(dom.outCIHigh, () => fmtNum(metrics().ciHigh));
  text(dom.outPiCILow, () => fmtNum(metrics().piCiLow));
  text(dom.outPiCIHigh, () => fmtNum(metrics().piCiHigh));
  text(dom.outPiCIWidth, () => fmtNum(metrics().piCiWidth));
  text(dom.devPHat, () => fmtNum(metrics().pDiff));
  text(dom.devPiAbs, () => fmtNum(metrics().absError));
  text(dom.devPiRel, () => fmtNum(metrics().relError));
}

function resizeCanvasForDpr(canvas: HTMLCanvasElement) {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width * dpr));
  const h = Math.max(1, Math.floor(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

function buildNeedleRecord(throwData: Throw, rand: () => number) { return { ...throwData, sideRand: rand(), cxRand: rand() }; }

function buildNeedleEndpoints(throwData: Needle, params: Params, w: number, h: number) {
  const spacing = Math.max(38, h / 4.4);
  const scale = spacing / params.t;
  const sign = throwData.sideRand < 0.5 ? -1 : 1;
  const cy = h / 2 + sign * throwData.x * scale;
  const cx = 28 + throwData.cxRand * Math.max(1, w - 56);
  const dx = (params.l / 2) * Math.cos(throwData.theta) * scale;
  const dy = (params.l / 2) * Math.sin(throwData.theta) * scale;
  return { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy };
}

function drawVisualization() {
  const canvas = dom.throwCanvas;
  resizeCanvasForDpr(canvas);
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width; const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const styles = getComputedStyle(document.documentElement);
  const border = styles.getPropertyValue('--border').trim() || '#d9e2f0';
  const text = styles.getPropertyValue('--text').trim() || '#152238';
  const surface = styles.getPropertyValue('--surface-alt').trim() || '#f0f4fa';
  ctx.fillStyle = surface; ctx.fillRect(0, 0, w, h);
  const spacing = Math.max(38, h / 4.4);
  ctx.strokeStyle = border; ctx.lineWidth = 1.2;
  for (let i = -2; i <= 2; i += 1) {
    const y = h / 2 + i * spacing;
    if (y < 0 || y > h) continue;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  let throwData = state.lastThrow;
  if (!throwData && state.params.showSinglePreview && !state.running) {
    const previewRng = makeRng(state.params.seed === null ? null : state.params.seed + 777);
    throwData = buildNeedleRecord(simulateThrow(state.params.t, state.params.l, previewRng), previewRng);
  }

  if (!throwData) {
    ctx.fillStyle = text; ctx.font = `${Math.max(14, Math.floor(h * 0.06))}px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`;
    ctx.fillText(t('previewHint'), 16, 28); return;
  }

  if (state.showNeedleTrail && state.needleTrail.length > 0) {
    ctx.lineWidth = 1.15;
    for (let i = 0; i < state.needleTrail.length; i += 1) {
      const n = state.needleTrail[i]; const ep0 = buildNeedleEndpoints(n, state.params, w, h);
      ctx.strokeStyle = n.intersect ? 'rgba(230,80,80,0.32)' : 'rgba(42,109,244,0.32)';
      ctx.beginPath(); ctx.moveTo(ep0.x1, ep0.y1); ctx.lineTo(ep0.x2, ep0.y2); ctx.stroke();
    }
  }

  const ep = buildNeedleEndpoints(throwData, state.params, w, h);
  ctx.strokeStyle = throwData.intersect ? '#e65050' : '#2a6df4';
  ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ep.x1, ep.y1); ctx.lineTo(ep.x2, ep.y2); ctx.stroke();
  ctx.fillStyle = text; ctx.font = `${Math.max(13, Math.floor(h * 0.05))}px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`;
  ctx.fillText(throwData.intersect ? t('lastThrowHit') : t('lastThrowMiss'), 16, h - 14);
}

function retainNeedleForVisualization(needle: Needle) {
  if (!state.showNeedleTrail) return;
  if (state.needleTrail.length < maxVisualNeedles) {
    state.needleTrail.push(needle);
    return;
  }
  state.needleTrail[state.needleTrailCursor] = needle;
  state.needleTrailCursor = (state.needleTrailCursor + 1) % maxVisualNeedles;
}

function sampleChartsIfNeeded(force = false) {
  const sampleDue = state.N_done - state.lastChartSample >= state.chartStep;
  if ((force || sampleDue || state.N_done === state.params.N) && state.lastChartSample !== state.N_done) {
    pushSeriesPoint(state.N_done, computeMetrics());
    state.lastChartSample = state.N_done;
    if (!fast || state.stepMode) updateCharts();
  }
}

function configureChartDensity() {
  const n = state.params.N;
  if (n <= 1000) state.chartStep = 1;
  else if (n <= 10000) state.chartStep = 5;
  else if (n <= 100000) state.chartStep = 20;
  else state.chartStep = 50;
}

function stopSimulation() {
  if (state.rafId !== null) { cancelAnimationFrame(state.rafId); state.rafId = null; }
  state.running = false; state.paused = false; setRunning(false); setPaused(false);
}

function advance(chunk: number) {
  const { seed, t, l } = state.params;
  // The final throw and the optional trail need the exact original drawing coordinates.
  if (counter && seed !== null && chunk > 1 && !state.showNeedleTrail) {
    const hidden = chunk - 1;
    state.K += counter(advanceSeed(seed, state.N_done), hidden, t, l);
    state.N_done += hidden;
    state.rng = makeRng(advanceSeed(seed, state.N_done));
    chunk = 1;
  }
  for (let i = 0; i < chunk; i++) {
    const th = buildNeedleRecord(simulateThrow(t, l, state.rng), state.rng);
    state.N_done++;
    if (th.intersect) state.K++;
    state.lastThrow = th;
    retainNeedleForVisualization(th);
  }
}

function runAnimated() {
  state.running = true; state.paused = false; state.lastStepTs = 0;
  setRunning(true); setPaused(false); setStatus('runAnimated');
  const tick = (ts: number) => {
    if (!state.running || state.paused) return;
    const remaining = state.params.N - state.N_done;
    if (remaining <= 0) {
      sampleChartsIfNeeded(true); refreshOutputs(); stopSimulation(); drawVisualization();
      setStatus('doneAnimated'); return;
    }

    let chunk = Math.max(130, Math.ceil(state.params.N / targetAnimationFrames));
    if (state.params.N <= 300) chunk = 1; else if (state.params.N <= 2000) chunk = 5;
    if (state.stepMode) {
      if (state.lastStepTs && ts - state.lastStepTs < state.stepDelayMs) { state.rafId = requestAnimationFrame(tick); return; }
      state.lastStepTs = ts; chunk = 1;
    }

    // In fast mode retain identical chart samples but paint fewer intermediate frames.
    const batches = fast && !state.stepMode ? 20 : 1;
    for (let i = 0; i < batches && state.N_done < state.params.N; i++) {
      advance(Math.min(state.params.N - state.N_done, chunk));
      sampleChartsIfNeeded(false);
    }
    if (batches > 1) updateCharts();
    refreshOutputs();
    drawVisualization();
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function resetForNewRun() {
  stopSimulation();
  state.N_done = 0; state.K = 0; state.lastThrow = null; state.lastStepTs = 0; state.needleTrail = []; state.needleTrailCursor = 0; state.lastChartSample = 0;
  state.series = emptySeries();
  updateCharts(); refreshOutputs();
}

function makeLineChart(canvasId: string, color: string, labelKey: Message, yAxisKey: Message): Plot {
  return new Chart.Chart<'line', Point[]>(canvasId, {
    type: 'line',
    platform: IntegerSizePlatform,
    data: { datasets: [{ label: t(labelKey), data: [], borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: () => (state.params.N <= 1000 ? 2 : 0), pointHoverRadius: 4 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
      onResize: (chart) => (chart.platform as IntegerSizePlatform).restoreBitmapSize(chart),
      scales: {
        x: { type: 'linear', title: { display: true, text: t('xAxisLabel') } },
        y: { type: 'linear', title: { display: true, text: t(yAxisKey) } }
      },
      plugins: { legend: { display: false } }
    }
  });
}

function initCharts() {
  state.charts.piChart = makeLineChart('piChart', '#2a6df4', 'seriesPiLabel', 'yAxisPiLabel');
  state.charts.errorChart = makeLineChart('errorChart', '#e65050', 'seriesPiErrorLabel', 'yAxisPiErrorLabel');
  state.charts.ciWidthChart = makeLineChart('ciWidthChart', '#0f9d58', 'seriesPiCiWidthLabel', 'yAxisPiCiWidthLabel');
  state.charts.pDiffChart = makeLineChart('pDiffChart', '#945500', 'seriesPDiffLabel', 'yAxisPDiffLabel');
  state.charts.convChart = new Chart.Chart<'line', Point[]>('convChart', {
    type: 'line',
    platform: IntegerSizePlatform,
    data: { datasets: [{ label: t('seriesConvLabel'), data: [], borderColor: '#6c5ce7', backgroundColor: '#6c5ce7', borderWidth: 2, pointRadius: () => (state.params.N <= 1000 ? 2 : 0), pointHoverRadius: 4 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
      onResize: (chart) => (chart.platform as IntegerSizePlatform).restoreBitmapSize(chart),
      scales: { x: { type: 'linear', title: { display: true, text: t('xAxisLogLabel') } }, y: { type: 'linear', title: { display: true, text: t('yAxisLogErrorLabel') } } },
      plugins: { legend: { display: false } }
    }
  });
  if (observeChartVisibility) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          visibleCharts.add(entry.target);
          const chart = Object.values(state.charts).find(chart => chart.canvas === entry.target);
          chart?.update('none');
        } else visibleCharts.delete(entry.target);
      }
    });
    for (const chart of Object.values(state.charts)) observer.observe(chart.canvas);
  }
  // Printing must include current data for charts outside the viewport too.
  window.addEventListener('beforeprint', () => {
    for (const chart of Object.values(state.charts)) chart.update('none');
  });
}

function prefillFromQuery() {
  const q = query;
  if (q.has('t')) dom.tInput.value = q.get('t')!;
  if (q.has('l')) dom.lInput.value = q.get('l')!;
  if (q.has('N')) dom.nInput.value = q.get('N')!;
  if (q.has('seed')) dom.seedInput.value = q.get('seed')!;
}

function prepareExperiment() {
  state.params = parseAndClampInputs();
  configureChartDensity();
  state.rng = makeRng(state.params.seed);
  resetForNewRun();
  drawVisualization();
}

function onStart() {
  prepareExperiment();
  runAnimated();
}
function onPauseResume() {
  if (!state.running) return;
  state.paused = !state.paused; setPaused(state.paused);
  if (state.paused) { if (state.rafId !== null) cancelAnimationFrame(state.rafId); state.rafId = null; setStatus('paused'); }
  else { setStatus('resumed'); runAnimated(); }
}
function onReset() { setStatus('resetDone'); prepareExperiment(); }
function onToggleNeedleTrail() {
  state.showNeedleTrail = dom.keepNeedlesSwitch.checked;
  drawVisualization();
}
function onTogglePreview() { state.params.showSinglePreview = dom.previewToggle.checked; drawVisualization(); }
function onToggleStepMode() { state.stepMode = !state.stepMode; setStepMode(state.stepMode); }

function bindEvents() {
  dom.startBtn.addEventListener('click', onStart);
  dom.pauseBtn.addEventListener('click', onPauseResume);
  dom.resetBtn.addEventListener('click', onReset);
  dom.keepNeedlesSwitch.addEventListener('change', onToggleNeedleTrail);
  dom.previewToggle.addEventListener('change', onTogglePreview);
  dom.stepModeBtn.addEventListener('click', onToggleStepMode);
  dom.langSwitch.addEventListener('click', () => {
    state.lang = state.lang === 'cs' ? 'en' : 'cs';
    try { localStorage.setItem('lang', state.lang); } catch {
      // Keep the selected language for this page when storage is disabled.
    }
    setLanguage(state.lang);
  });
  [dom.tInput, dom.lInput, dom.nInput, dom.seedInput, dom.extendedToggle].forEach((el) => {
    el.addEventListener('change', onReset);
  });
  window.addEventListener('resize', drawVisualization);
}

prefillFromQuery();
state.params = parseAndClampInputs();
configureChartDensity();
state.rng = makeRng(state.params.seed);
initCharts();
try { state.lang = localStorage.getItem('lang') === 'en' ? 'en' : 'cs'; } catch { /* Storage is optional. */ }
bindEvents();
createRoot(bindView);
setLanguage(state.lang);
setStatus('ready');
refreshOutputs();
