const form = document.getElementById('workout-form');
const tbody = document.getElementById('workouts-body');
const acwrValue = document.getElementById('acwr-value');
const statusPill = document.getElementById('status-pill');
const recommendation = document.getElementById('recommendation');
const qualityNote = document.getElementById('quality-note');
const todayLimit = document.getElementById('today-limit');

const sportProfile = document.getElementById('sport-profile');
const isTeamSport = document.getElementById('is-team-sport');
const nextWorkoutPlan = document.getElementById('next-workout-plan');

const whatifDuration = document.getElementById('whatif-duration');
const whatifRpe = document.getElementById('whatif-rpe');
const whatifDurationValue = document.getElementById('whatif-duration-value');
const whatifRpeValue = document.getElementById('whatif-rpe-value');
const whatifResult = document.getElementById('whatif-result');

const loadChart = document.getElementById('load-chart');
const acwrChart = document.getElementById('acwr-chart');

const STORAGE_KEY = 'acwr-workouts-v1';
let workouts = loadWorkouts();

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const date = document.getElementById('date').value;
  const duration = Number(document.getElementById('duration').value);
  const rpe = Number(document.getElementById('rpe').value);
  if (!date || duration <= 0 || rpe < 1 || rpe > 10) return;

  workouts.push({ date, duration, rpe, load: duration * rpe });
  workouts.sort((a, b) => a.date.localeCompare(b.date));
  saveWorkouts();
  render();
  form.reset();
});

whatifDuration.addEventListener('input', renderWhatIf);
whatifRpe.addEventListener('input', renderWhatIf);
sportProfile.addEventListener('change', render);
isTeamSport.addEventListener('change', render);

function loadWorkouts() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveWorkouts() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(workouts));
}

function formatDate(d) {
  return d.toISOString().slice(0, 10);
}

function buildDailySeries(data) {
  if (!data.length) return [];
  const byDay = new Map();
  for (const w of data) byDay.set(w.date, (byDay.get(w.date) || 0) + w.load);

  const start = new Date(data[0].date + 'T00:00:00');
  const end = new Date(data[data.length - 1].date + 'T00:00:00');
  const result = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const key = formatDate(d);
    result.push({ date: key, load: byDay.get(key) || 0 });
  }
  return result;
}

function avg(arr) {
  if (!arr.length) return 0;
  return arr.reduce((sum, v) => sum + v, 0) / arr.length;
}

function withACWR(series) {
  return series.map((day, i) => {
    const acuteWindow = series.slice(Math.max(0, i - 6), i + 1).map((v) => v.load);
    const chronicWindow = series.slice(Math.max(0, i - 27), i + 1).map((v) => v.load);
    const acute = avg(acuteWindow);
    const chronic = avg(chronicWindow);
    const acwr = chronic > 0 ? acute / chronic : null;
    return { ...day, acute, chronic, acwr };
  });
}

function verdict(acwr) {
  if (acwr == null) return { text: 'Недостаточно данных', cls: 'neutral' };
  if (acwr < 0.8) return { text: 'Недобор (потеря формы)', cls: 'low' };
  if (acwr <= 1.3) return { text: 'Стабильная форма', cls: 'ok' };
  if (acwr <= 1.5) return { text: 'На грани, контролируй рост', cls: 'warn' };
  return { text: 'Перебор (критический риск травмы)', cls: 'danger' };
}

function recommendationText(acwr) {
  if (acwr == null) return 'Недостаточно данных, нужно 2–4 недели для надежной оценки.';
  if (acwr > 1.5) return 'Снизь объем на 15–20% на ближайшие 3–5 дней.';
  if (acwr > 1.3) return 'Удерживай текущий объем и следи за самочувствием 2–3 дня.';
  if (acwr < 0.8) return 'Можно плавно повышать нагрузку на 5–10% в неделю.';
  return 'Текущий баланс хороший — сохраняй постепенный прогресс.';
}

function getProfileRpeRange(profile, team) {
  const map = {
    gym: [5, 8],
    run: [4, 7],
    crossfit: [6, 9],
  };
  let [min, max] = map[profile] || [5, 8];
  if (team) {
    min = Math.max(3, min - 1);
    max = Math.max(min + 1, max - 1);
  }
  return [min, max];
}

function getTargetLoadFactor(acwr, team) {
  let min = 0.95;
  let max = 1.05;

  if (acwr == null) {
    min = 0.9;
    max = 1.0;
  } else if (acwr > 1.5) {
    min = 0.75;
    max = 0.85;
  } else if (acwr > 1.3) {
    min = 0.85;
    max = 0.95;
  } else if (acwr < 0.8) {
    min = 1.05;
    max = 1.15;
  }

  if (team) {
    min -= 0.03;
    max -= 0.03;
  }

  return [Math.max(0.65, min), Math.max(0.75, max)];
}

function buildNextWorkoutRecommendation(acwr) {
  if (!workouts.length) {
    return 'Добавьте минимум 1 тренировку — тогда я подскажу длительность и RPE для следующей.';
  }

  const lastWorkout = workouts[workouts.length - 1];
  const [factorMin, factorMax] = getTargetLoadFactor(acwr, isTeamSport.checked);
  const targetLoadMin = Math.max(10, Math.round(lastWorkout.load * factorMin));
  const targetLoadMax = Math.max(targetLoadMin + 5, Math.round(lastWorkout.load * factorMax));

  const [rpeMin, rpeMax] = getProfileRpeRange(sportProfile.value, isTeamSport.checked);
  const durationMin = Math.max(15, Math.round(targetLoadMin / rpeMax));
  const durationMax = Math.max(durationMin + 5, Math.round(targetLoadMax / rpeMin));

  const modeLabel = isTeamSport.checked ? 'Командный' : 'Индивидуальный';
  return `${modeLabel} режим: целевая нагрузка следующей тренировки ${targetLoadMin}–${targetLoadMax} load. ` +
    `Рекомендация: длительность ${durationMin}–${durationMax} мин и RPE ${rpeMin}–${rpeMax}.`;
}

function drawBarChart(canvas, values, color = '#38bdf8') {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const max = Math.max(1, ...values);
  const n = values.length || 1;
  const pad = 20;
  const barW = (w - pad * 2) / n;

  ctx.strokeStyle = '#1f2937';
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const y = pad + ((h - pad * 2) * i) / 3;
    ctx.moveTo(pad, y);
    ctx.lineTo(w - pad, y);
  }
  ctx.stroke();

  ctx.fillStyle = color;
  values.forEach((v, i) => {
    const bh = ((h - pad * 2) * v) / max;
    ctx.fillRect(pad + i * barW + 1, h - pad - bh, Math.max(1, barW - 2), bh);
  });
}

function drawLineChart(canvas, values, color = '#f59e0b') {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const valid = values.filter((v) => v != null);
  const max = Math.max(1.6, ...valid, 1);
  const n = values.length || 1;
  const pad = 20;

  ctx.strokeStyle = '#1f2937';
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const y = pad + ((h - pad * 2) * i) / 3;
    ctx.moveTo(pad, y);
    ctx.lineTo(w - pad, y);
  }
  ctx.stroke();

  ctx.strokeStyle = '#334155';
  const y13 = h - pad - ((h - pad * 2) * 1.3) / max;
  const y15 = h - pad - ((h - pad * 2) * 1.5) / max;
  ctx.beginPath();
  ctx.moveTo(pad, y13);
  ctx.lineTo(w - pad, y13);
  ctx.moveTo(pad, y15);
  ctx.lineTo(w - pad, y15);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  let started = false;
  values.forEach((v, i) => {
    if (v == null) return;
    const x = pad + ((w - pad * 2) * i) / Math.max(1, n - 1);
    const y = h - pad - ((h - pad * 2) * v) / max;
    if (!started) {
      ctx.moveTo(x, y);
      started = true;
    } else {
      ctx.lineTo(x, y);
    }
  });
  ctx.stroke();
}

function renderWhatIf() {
  whatifDurationValue.textContent = whatifDuration.value;
  whatifRpeValue.textContent = whatifRpe.value;

  const series = withACWR(buildDailySeries(workouts));
  if (!series.length) {
    whatifResult.textContent = 'Прогноз ACWR: добавьте данные тренировок';
    return;
  }

  const lastDate = new Date(series[series.length - 1].date + 'T00:00:00');
  const todayKey = formatDate(lastDate);
  const simulated = series.map((d) => ({ ...d }));
  simulated[simulated.length - 1].load += Number(whatifDuration.value) * Number(whatifRpe.value);
  const result = withACWR(simulated);
  const acwr = result[result.length - 1].acwr;
  const v = verdict(acwr);
  whatifResult.textContent = `Прогноз ACWR (${todayKey}): ${acwr ? acwr.toFixed(2) : '—'} · ${v.text}`;
}

function render() {
  tbody.innerHTML = workouts
    .map(
      (w) => `<tr><td>${w.date}</td><td>${w.duration}</td><td>${w.rpe}</td><td>${w.load.toFixed(0)}</td></tr>`
    )
    .join('');

  const series = withACWR(buildDailySeries(workouts));
  const latest = series[series.length - 1];
  const acwr = latest?.acwr ?? null;
  const v = verdict(acwr);

  acwrValue.textContent = acwr == null ? '—' : acwr.toFixed(2);
  statusPill.textContent = v.text;
  statusPill.className = `pill ${v.cls}`;
  recommendation.textContent = recommendationText(acwr);
  nextWorkoutPlan.textContent = buildNextWorkoutRecommendation(acwr);

  if (!series.length) {
    qualityNote.textContent = 'Пока нет тренировок. Введите первую запись.';
    todayLimit.textContent = '';
  } else {
    qualityNote.textContent = series.length < 28 ? 'Оценка предварительная: меньше 28 дней данных.' : 'Данных достаточно для устойчивой оценки.';

    if (latest.chronic > 0) {
      const maxAcute = 1.5 * latest.chronic;
      const currentWeekSum = series.slice(-7).reduce((s, d) => s + d.load, 0);
      const allowedToday = Math.max(0, maxAcute * 7 - currentWeekSum);
      todayLimit.textContent = `Сегодняшний лимит нагрузки (до ACWR 1.5): ${allowedToday.toFixed(0)} load`;
    } else {
      todayLimit.textContent = 'Сегодняшний лимит пока недоступен: хроническая нагрузка = 0.';
    }
  }

  const last42 = series.slice(-42);
  drawBarChart(loadChart, last42.map((d) => d.load));
  drawLineChart(acwrChart, last42.map((d) => d.acwr));
  renderWhatIf();
}

render();
