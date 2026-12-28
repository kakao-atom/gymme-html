// Zdroj: Gymme/Views/OnboardingView.swift (obSteps). Upravené jsou jen zmínky o Apple Health.
// feature = krok se ukáže, jen když je ta část appky zapnutá
// spot: tab | top | middle | settings (co je vidět), bubble: centered | aboveTab | aboveBar | top | settings (kde je text)
import { FEATURES } from '../../core/features.js';

const ALL_STEPS = [
  { title: 'Vítej v Gymme 💪', text: 'Za pár sekund ti ukážeme co je kde. Projdeme všechny záložky a ukážeme kde co najdeš.', bubble: 'centered' },
  { title: 'Záložka Trénink', text: 'Tady trávíš většinu času. Zaznamenáváš dnešní trénink, vidíš plán.', tab: 'training', spot: 'tab', bubble: 'aboveTab' },
  { feature: 'readiness', title: 'Readiness karta', text: 'Každé ráno zadáš, jak ses vyspal – spánek, klidový tep a případně HRV. Skóre ti řekne jestli dneska dát naplno nebo si dát pohodu.', spot: 'top', bubble: 'aboveBar' },
  { title: 'Přidání cviku a série', text: 'Vyhledej cvik, klikni na něj a přidá se karta. Vyplň váhu a počet opakování – Gymme automaticky spočítá odhadované 1RM.', spot: 'middle', bubble: 'top' },
  { title: 'Záložka Grafy', text: 'Tvůj pokrok přehledně v číslech a grafech.', tab: 'charts', spot: 'tab', bubble: 'aboveTab' },
  { title: 'Výkony a tělo', text: 'Panel Výkony sleduje 1RM a objem u každého cviku. Panel Tělo zobrazuje váhu a obvod pasu. Filtruj rozsah od 1 měsíce po celou historii.', spot: 'top', bubble: 'aboveBar' },
  { title: 'Záložka Kalendář', text: 'Měsíční přehled celého tréninku na jednom místě.', tab: 'calendar', spot: 'tab', bubble: 'aboveTab' },
  { title: 'Tréninkový plán', text: 'Nastav si jaký den trénuješ jakou partii a jaké cviky – klidně na víc týdnů, které se točí dokola. Karta Tréninkový plán tě přepne do editoru. Každý den v kalendáři pak uvidíš ikonu partie a zda jsi odtrénoval.', spot: 'top', bubble: 'aboveBar' },
  { title: 'Záložka Historie', text: 'Kompletní seznam všech odtrénovaných dní. U každého záznamu vidíš přesně co jsi dělal, s jakými vahami a kolik sérií.', tab: 'history', spot: 'tab', bubble: 'aboveTab' },
  { title: 'Nastavení ⚙️', text: 'Jednotky váhy, připomínky tréninku, tmavý režim, synchronizace s Google tabulkou – vše je tady. Otevřeš ikonou vpravo nahoře.', spot: 'settings', bubble: 'settings' },
  { title: 'To je vše! 🎉', text: 'Gymme je připravené. Začni prvním tréninkem a sleduj jak rosteš.', bubble: 'centered' },
];

export const STEPS = ALL_STEPS.filter(({ feature }) => !feature || FEATURES[feature]);
