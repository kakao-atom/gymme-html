// Zdroj: Gymme/Views/SettingsView.swift, Gymme/Views/OneRepMaxSection.swift
import { parseNumber, formatWeight } from '../../domain/format.js';
import { FEATURES } from '../../core/features.js';
import { activePeople, personName } from '../../domain/people.js';
import { MEDAL_THEMES } from '../../domain/rank.js';
import { MIN_BASELINE_DAYS } from '../../domain/readiness.js';
import { buildCalendar } from '../../domain/reminders.js';
import { estimate } from '../../domain/weight-planner.js';
import { MAIN_LIFTS, programExerciseName } from '../../seed/four-week-program.js';
import { button, field, muted, row, segmented, select, spacer, textInput, toggle } from '../../ui/components.js';
import { el } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { testSound } from '../../ui/rest-alarm.js';
import { saveFile } from '../../ui/save-file.js';
import { ask, openSheet, toast } from '../../ui/sheet.js';
import { openReadinessForm } from '../trenink/readiness-card.js';
import { openCatalog } from './catalog-sheet.js';
import { dataSection, syncSection } from './data-section.js';
import { peopleSection } from './people-section.js';
import { openRatings } from './ratings-sheet.js';
import { section } from './section.js';
import { personSwitch } from '../person-switch.js';
import { openMigration } from './migration-sheet.js';

const VERSION = '1.0';
const SYNC_ID = 'sync-section';
const SCHEMES = [['light', 'Světlý'], ['dark', 'Tmavý'], ['system', 'Podle systému']];
const LIFT_TITLES = { bench: 'Bench press', backSquat: 'Zadní dřep', deadlift: 'Mrtvý tah', ohp: 'Tlak nad hlavu' };

async function trySound() {
  const isPlaying = await testSound().catch((error) => {
    console.warn('Zvuk se nepustil', error);
    return false;
  });
  toast(isPlaying ? 'Hraje 3, 2, 1, konec. Neslyšíš nic? Vypni tichý režim a přidej hlasitost.' : 'Prohlížeč zvuk nepustil. Zavři Gymme a otevři ho znovu.', !isPlaying);
}

const link = (label, onclick) => el('button', { type: 'button', className: 'link', onclick }, el('span', { className: 'grow', textContent: label }), icon('right', 14));

function trainingSection(app, data) {
  return section('training', 'Trénink', { summary: 'Jednotky, zvuk, cviky' }, segmented('Jednotky váhy', [['kg', 'kg'], ['lbs', 'lbs']], app.state().settings.weightUnit, (weightUnit) => app.updateSettings({ weightUnit })),
    muted('Váhy se zapisují a ukazují v kg. Volba se jen uloží, nic se nepřepočítává (stejně jako v iPhone verzi).'),
    button('Vyzkoušet zvuk pauzy', trySound, { kind: 'outline' }), muted('Na iPhonu pípá jen s vypnutým tichým režimem a s otevřeným Gymme. Hudbu nezastaví.'),
    link('Hodnocení cviků', () => openRatings(app)), link('Kategorie cviků', () => openCatalog(app)), link('Převod starých názvů cviků', () => openMigration(app, data)));
}

/** „Odhad z historie: 114 kg (4. 11., 90×8)“ */
export function estimateText(result) {
  if (!result) return 'Odhad z historie: zatím žádný';
  const [, month, day] = result.date.split('-').map(Number);
  return `Odhad z historie: ${Math.floor(result.value)} kg (${day}. ${month}., ${formatWeight(result.weight)}×${result.reps})`;
}

/** Vlastní maximum cviku. Prázdné pole nebo nula ho smaže, překlep nechá původní hodnotu. */
export function setOneRepMax(state, name, text) {
  const value = parseNumber(text);
  if (text.trim() && value === null) return state;
  const { [name]: previous, ...others } = state.oneRepMax;
  return { ...state, oneRepMax: value > 0 ? { ...others, [name]: value } : others };
}

function maxesSection(app) {
  const { catalog, sessions, oneRepMax } = app.personal();
  return section('maxes', 'Maxima (1RM)', { summary: activePeople(app.state()).length > 1 ? personName(app.state(), app.person()) : '' }, personSwitch(app), MAIN_LIFTS.map((key) => {
    const name = programExerciseName(key, catalog);
    const commit = (event) => app.updatePersonal((state) => setOneRepMax(state, name, event.target.value));
    return row(el('div', { className: 'grow' }, el('span', { textContent: LIFT_TITLES[key] }), el('small', { textContent: estimateText(estimate(name, app.today(), sessions)) })),
      textInput(`max-${key}`, oneRepMax[name] ? formatWeight(oneRepMax[name]) : '', () => {}, { className: 'short', inputMode: 'decimal', placeholder: 'Vlastní', 'aria-label': `${LIFT_TITLES[key]} – vlastní maximum v kg`, onchange: commit }), 'kg');
  }), muted('Z maxima se počítají váhy sérií v % (dynamické týdny, deload). Prázdné pole = odhad z historie.'));
}

function readinessSection(app) {
  const baseline = app.personal().healthBaseline;
  const days = baseline?.dataPointCount ?? 0;
  const values = baseline ? [baseline.sleepDuration && `spánek ${formatWeight(baseline.sleepDuration / 3600)} h`, baseline.rhr && `klidový tep ${Math.round(baseline.rhr)}`,
    baseline.hrv && `HRV ${Math.round(baseline.hrv)} ms`, baseline.steps && `kroky ${Math.round(baseline.steps)}`].filter(Boolean).join(' · ') : '';
  const reset = async () => {
    if (await ask('Začít normál znovu? Skóre se ukáže až po sedmi nových dnech. Dosavadní záznamy zůstanou.', 'Začít znovu', { isDanger: true })) {
      app.updatePersonal((state) => ({ ...state, healthBaseline: null }));
    }
  };
  return section('readiness', 'Připravenost', {}, button('Zadat dnešní hodnoty', () => openReadinessForm(app), { kind: 'outline' }),
    muted(days < MIN_BASELINE_DAYS ? `Tvůj normál: sebráno ${days} z ${MIN_BASELINE_DAYS} dní` : `Tvůj normál z ${days} dní`), values ? muted(values) : null,
    days ? button('Začít normál znovu', reset, { kind: 'text danger' }) : null);
}

function remindersSection(app) {
  const { settings, program } = app.state();
  const item = (key, label) => {
    const reminder = settings[key];
    return [toggle(key, label, reminder.enabled, (enabled) => app.updateSettings({ [key]: { ...reminder, enabled } })),
      reminder.enabled ? field('Čas připomínky', textInput(`${key}-time`, reminder.time, () => {}, { type: 'time', onchange: (event) => event.target.value && app.updateSettings({ [key]: { ...reminder, time: event.target.value } }) })) : null];
  };
  const save = async () => {
    const text = buildCalendar({ resolver: app.resolver(), cycleLength: Math.max(1, program.weeks.length), today: app.today(), now: app.now(), workout: settings.workoutReminder, measurement: settings.measurementReminder });
    await saveFile('gymme-pripominky.ics', 'text/calendar', text, { canShare: false });
    toast('Otevři soubor a přidej události do Kalendáře.');
  };
  const isOn = settings.workoutReminder.enabled || settings.measurementReminder.enabled;
  return section('reminders', 'Připomínky', { summary: isOn ? 'Zapnuté' : 'Vypnuté' }, item('workoutReminder', 'Denní připomínka tréninku'), item('measurementReminder', 'Ranní připomínka měření'),
    button('Aktualizovat připomínky', save, { kind: 'outline', disabled: !isOn }),
    muted('Připomínky hlídá Kalendář v telefonu. Tréninky se přidají na jeden cyklus programu dopředu, po změně plánu nebo na konci cyklu soubor vytvoř znovu.'));
}

function displaySection(app) {
  const { settings } = app.state();
  return section('display', 'Zobrazení', { summary: SCHEMES.find(([key]) => key === settings.colorScheme)?.[1] }, segmented('Režim', SCHEMES, settings.colorScheme, (colorScheme) => app.updateSettings({ colorScheme })),
    FEATURES.readiness ? toggle('show-readiness', 'Zobrazovat Připravenost', settings.showReadiness, (showReadiness) => app.updateSettings({ showReadiness })) : null,
    FEATURES.rank ? [toggle('show-rank', 'Zobrazovat Rank', settings.showRank, (showRank) => app.updateSettings({ showRank })),
    field('Téma medailí', select('medal-theme', Object.entries(MEDAL_THEMES), settings.medalTheme, (medalTheme) => app.updateSettings({ medalTheme })))] : null);
}

/** Průběh synchronizace překreslí jen svou kartu, aby nesmazal rozepsané hodnoty v jiných polích. */
export const refreshSyncSection = (app, data) => document.getElementById(SYNC_ID)?.replaceChildren(syncSection(app, data));

/** data = { engine, backup, connect, disconnect, restore, ping, importFile, storageText, startOnboarding } */
export function openSettings(app, data) {
  openSheet({ title: 'Nastavení', className: 'tall', closeLabel: 'Hotovo', render: (sheet) => ({ body: [
    peopleSection(app, data), trainingSection(app, data), maxesSection(app), FEATURES.readiness ? readinessSection(app) : null, remindersSection(app), displaySection(app), el('div', { id: SYNC_ID }, syncSection(app, data)), dataSection(app, data),
    section('other', 'Ostatní', { summary: `Verze ${VERSION}` }, row(el('span', { textContent: 'Verze' }), spacer(), el('span', { className: 'muted', textContent: VERSION })),
      button('Resetovat tutoriál', () => {
        sheet.close();
        data.startOnboarding();
      }, { kind: 'text' }))] }) });
}
