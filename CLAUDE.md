# Gymme html – pravidla projektu

Webová verze Gymme v jednom HTML souboru. Nativní iOS verze je archiv v repu [kakao-atom/Gymme](https://github.com/kakao-atom/Gymme), tag `ios-final-2026-12`. Závazný plán převodu je tam v `prompt_data/gymme-html-plan.md`.

Než začneš měnit kód ve složce, přečti si její `AGENTS.md`: `src/seed/` (plán, cviky, vybavení posilovny), `src/domain/` (váhy a výpočty), `src/core/` (synchronizace). Nové poznatky doplňuj tam.

## Pravidla

- **Jazyk:** UI česky, kód (názvy proměnných, funkcí a souborů) anglicky.
- **Výpočty 1:1 se Swiftem:** skóre, rank, váhy a připravenost se přenášejí beze změny, nic se nevymýšlí. Schválená výjimka: kroky vah podle náčiní (`src/domain/load-grid.js`) a zvyšování podle splněných opakování. Každý modul v `src/domain/` má v hlavičce odkaz na zdrojový soubor v archivním repu.
- **Repo je veřejné:** žádné osobní údaje, tréninková historie, URL tabulky ani TOKEN. Data žijí jen v prohlížeči a v Google Sheets, URL a TOKEN lokálně v `.env.local`.
- **Víc lidí:** tréninky, měření, připravenost a body mají `personId`, maxima a základ připravenosti jsou uložené po lidech. Obrazovky čtou `app.personal()` a zapisují přes `app.updatePersonal()` (uvnitř `personView` / `changeAs` z `src/domain/people.js`), doménové funkce proto pracují vždy s daty jednoho člověka. Program, cviky, kalendář, nemoc a volno jsou společné.
- **Jednoručky:** o výpočtu rozhoduje název cviku. „Jednoruč“ = zapisuje se váha jedné činky a nazvedaná váha (`volumeOf`) se násobí dvěma; všechno ostatní se zapisuje celou vahou. Maxima a cíle jsou na jednu činku. Dvojice 25 kg v posilovně neváží stejně, návrhy ji přeskakují (`UNEVEN_PAIRS_KG` v `load-grid.js`), jen cviky „Jednou rukou“ ji používají.
- **Cílové váhy** (`weightTargets`, `src/domain/weight-targets.js`) jsou nepovinná část stavu po lidech, cviku a fázi. Vlastníkovi se předvyplní do první odcvičené série v téže fázi, ostatní je vidí jen jako text „Doporučení“. Nikdy se nezapisují do historie a konkrétní váhy do repozitáře nepatří.
- **Hodnocení** (`src/domain/ratings.js`): `exerciseRatings` = oblíbenost cviku (hvězdičky a poznámka), jednou pro člověka a cvik, slouží k výměnám v plánu. `entry.effort` = náročnost 1–5 u každého tréninku vedle odcvičených vah. Obojí je zatím jen záznam, doporučené váhy ani plán nemění.
- **Víc zařízení:** tabulku smí měnit víc zařízení. Každé si pamatuje poslední společnou verzi, `src/core/merge.js` slučuje po záznamech a skript odmítne zápis, který z aktuální verze nevychází. Nastavení zůstává vždy místní.
- **Testy:** každá doménová funkce má test v `test/`. Synchronizace se zkouší proti skutečnému `Code.gs` (`test/support/sheet.js`).
- **Jeden soubor na výstupu:** `dist/gymme.html` má všechno vložené uvnitř, bez CDN, a funguje offline.

## Struktura

- `src/core/` – úložiště, datumy, migrace, synchronizace
- `src/domain/` – čistá logika bez DOM
- `src/seed/` – katalog, knihovna cviků, výchozí program
- `src/ui/`, `src/views/` – komponenty a obrazovky
- `apps-script/Code.gs` – backend pro Google Sheets
- `tools/` – sestavení, změny plánu z počítače (`plan.mjs`) a převod dat z iOS

## Příkazy

- `npm test` – testy (`node --test`)
- `npm run build` – sestaví `dist/gymme.html`
- `node --env-file=.env.local tools/plan.mjs show [týden] [den 1–7]` – vypíše aktuální plán

## Změny cviků a sérií z chatu

Aktuální plán žije v Google tabulce (list „Stav“), ne v kódu. `src/seed/` je jen výchozí plán pro prázdnou appku, jeho úprava se u nikoho neprojeví. Jsou dvě cesty:

- **Přes GitHub** (bez počítače a tokenu, vhodné z telefonu a z cloudu): změna v `src/seed/plan-updates.js`, appka vlastníka si ji po otevření nové verze provede sama a pošle do tabulky.
- **Z počítače** (hned, bez nasazení): `tools/plan.mjs apply` s `.env.local`.

### Postup přes GitHub

1. Ulož list „Stav“ (rozsah `Stav!A1:B200`) konektorem Google Sheets do souboru mimo repo. Jen čti, do tabulky konektorem nikdy nezapisuj.
2. `node tools/plan.mjs show 3 4 --from stav.json` vypíše aktuální plán, 3. týden, čtvrtek. Neprocházej kvůli tomu kód.
3. Na konec `PLAN_UPDATES` v `src/seed/plan-updates.js` přidej nový záznam s novým `id`. Formát kroků je v hlavičce souboru: `to` výměna, `add` přidání za cvik (s `before: true` před něj), `remove` odebrání, jinak úprava sérií a poznámek. Použité záznamy neměň.
4. `node tools/plan.mjs preview --from stav.json` ukáže rozdíl. Řádek PŘESKOČENO znamená, že cvik v plánu není a název nesedí.
5. `npm test`, větev, PR, po souhlasu a zelených testech merge do `main`. Pages se nasadí samy.
6. Uživateli řekni: uložit rozdělaný trénink, appku úplně zavřít a znovu otevřít. Objeví se „Plán je upravený“. Pak znovu načti „Stav“ a ověř, že ve `flags` je `planUpdate:<id>`.

Změnu provede jen zařízení prvního člověka (`P1`) s připojenou tabulkou, po synchronizaci a mimo rozdělaný trénink. Cvik s vlastní vahou musí mít v názvu „Vlastní váha“, jinak appka u sérií na opakování chce váhu.

### Postup z počítače

1. Vypiš, co v plánu je: `tools/plan.mjs show 2 1` = 2. týden, pondělí. Čti vždy čerstvý stav, plán jde měnit i v telefonu.
2. Když ze zadání neplyne, kterých týdnů se změna týká, zeptej se. Stejný cvik bývá ve více týdnech s jiným počtem sérií podle fáze.
3. Napiš změnu do `zmena.local.mjs` (soubory `*.local.*` git ignoruje).
4. Spusť ji nanečisto: `node --env-file=.env.local tools/plan.mjs apply zmena.local.mjs`. Ukaž uživateli rozdíl a počkej na jeho souhlas.
5. Po souhlasu stejný příkaz s `--live`. Nástroj uloží zálohu `zaloha-planu-*.local.json`, zapíše a zpětně ověří.
6. Po ověření smaž `zmena.local.mjs`. Uživateli řekni, že telefon si změnu vezme při příštím otevření appky. Rozdělaný trénink zůstane podle starého plánu.

Chyba „Tabulku mezitím změnilo jiné zařízení“ = nic se nezapsalo, spusť příkaz znovu od kroku 4.

### Výměny podle hodnocení

`show` vypíše u cviků hodnocení (`★ 2/5 „poznámka“`) a poslední náročnost s vahami. Program je společný: než navrhneš výměnu, podívej se na hodnocení všech lidí a na poznámky.

### Soubor se změnou

Exportuje funkci `(state, nástroje) => nový stav`. K dispozici jsou `changePlan`, `setWorkingSets`, `planNew`, `newSet` a všechno z `src/domain/plan.js`, `program-edit.js` a `catalog.js`. Nikdy neměň předaný stav, vracej nový.

`changePlan(state, kde, změna)`: `kde` = `{ name, week, weekday, phase }`, nic z toho není povinné. Týdny a dny se počítají od 1, pondělí = 1. Název musí sedět přesně s výpisem. Změna vrátí upravený cvik, pole cviků (přidání), nebo `[]` (odebrání).

```js
// 4 pracovní série místo současných, jen ve fázi objem (rozehřátí a drop série zůstanou)
export default (state, { changePlan, setWorkingSets }) => (
  changePlan(state, { name: 'Upažování · Jednoruč', phase: 'volume' }, (e) => setWorkingSets(e, 4)));
```

```js
// výměna cviku ve všech týdnech: série, pauzy a supersérie zůstanou
export default (state, { changePlan, planNew }) => {
  const cvik = planNew(state, { category: 'Triceps', subgroup: 'Kladky', modifiers: ['Lano'], muscleGroup: 'Triceps' });
  return changePlan(cvik.state, { name: 'Triceps · Obouruč · Skullcrusher' }, cvik.replace);
};
```

```js
// přidání cviku za jiný, 2. týden v pondělí
export default (state, { changePlan, planNew, newSet }) => {
  const cvik = planNew(state, { category: 'Biceps', subgroup: 'Jednoruč', modifiers: ['Kladivový'], muscleGroup: 'Biceps' });
  const serie = [newSet('T', { reps: '10-12' }), newSet('T', { reps: '10-12', restSeconds: 0 }), newSet('D')];
  return changePlan(cvik.state, { name: 'Upažování · Jednoruč', week: 2, weekday: 1 },
    (e) => [e, cvik.create(serie, { role: 'tertiary', defaultRestSeconds: 45 })]);
};
```

```js
// opakování a pauza u těžkých sérií, výdrže na čas zůstanou
export default (state, { changePlan, applySetPlan }) => (
  changePlan(state, { name: 'Upažování · Jednoruč', week: 3 }, (e) => applySetPlan(e, e.setPlan.map((set) => (
    set.type === 'T' && set.holdSeconds === null ? { ...set, reps: '12-15', restSeconds: 60 } : set)))));
```

### Co hlídat

- **Názvy** mají tvar „Kategorie · Podskupina · Modifikátory“. Před založením nového cviku se podívej, jestli už neexistuje. „Jednoruč“ v názvu znamená váhu jedné činky a dvojnásobnou nazvedanou váhu, proto ho nepřidávej ani neubírej kvůli popisku.
- **Typy sérií:** `R` rozehřátí, `T` těžká, `L` lehká, `D` drop. Opakování jsou text (`'8-10'`). Série měň přes `applySetPlan` nebo `setWorkingSets`, aby seděl souhrn.
- **Drop série** jde hned po předchozí, ta má `restSeconds: 0`.
- **Supersérie:** cviky vedle sebe se stejným `supersetID`, první má pauzu 0. Spojuje a rozpojuje je `linkSuperset`. Při odebrání jednoho z dvojice druhému zruš `supersetID` a vrať pauzu.
- **Fáze** (`technique`, `volume`, `strength`, `deload`): objem má sérií nejvíc, deload zhruba o 40 % méně. Po přidání sérií odhadni délku tréninku, má se vejít do 2 hodin.
- **Cílové váhy** (`state.weightTargets[člověk][cvik][fáze] = { weights, setOn }`) platí pro přesný název cviku. Při výměně cviku navrhni nové podle historie, `setOn` = dnešní datum. Kroky vah určuje `src/domain/load-grid.js`.
- **Historie:** nástroj odmítne změnu tréninků, měření i nastavení. Přejmenování položky katalogu mění i historii, dělá se proto v appce (editor katalogu).
- **Listy v tabulce ručně neupravuj.** Appka čte jen „Stav“, ostatní listy jsou přehled a při další synchronizaci se přepíšou.
- **Do repozitáře** nepatří konkrétní váhy, zálohy ani soubor se změnou.
- **Vrácení změny:** ze zálohy vezmi jen `program`, `catalog`, `exercises`, `aliases` a `weightTargets` a zapiš je novou změnou. Celý starý stav nevracej, přišlo by se o mezitím zapsané tréninky.
