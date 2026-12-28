# Gymme html – pravidla projektu

Webová verze Gymme v jednom HTML souboru. Nativní iOS verze je archiv v repu [kakao-atom/Gymme](https://github.com/kakao-atom/Gymme), tag `ios-final-2026-12`. Závazný plán převodu je tam v `prompt_data/gymme-html-plan.md`.

## Pravidla

- **Jazyk:** UI česky, kód (názvy proměnných, funkcí a souborů) anglicky.
- **Výpočty 1:1 se Swiftem:** skóre, rank, váhy a připravenost se přenášejí beze změny, nic se nevymýšlí. Schválená výjimka: kroky vah podle náčiní (`src/domain/load-grid.js`) a zvyšování podle splněných opakování. Každý modul v `src/domain/` má v hlavičce odkaz na zdrojový soubor v archivním repu.
- **Repo je veřejné:** žádné osobní údaje, tréninková historie, URL tabulky ani TOKEN. Data žijí jen v prohlížeči a v Google Sheets, URL a TOKEN lokálně v `.env.local`.
- **Víc lidí:** tréninky, měření, připravenost a body mají `personId`, maxima a základ připravenosti jsou uložené po lidech. Obrazovky čtou `app.personal()` a zapisují přes `app.updatePersonal()` (uvnitř `personView` / `changeAs` z `src/domain/people.js`), doménové funkce proto pracují vždy s daty jednoho člověka. Program, cviky, kalendář, nemoc a volno jsou společné.
- **Jednoručky:** o výpočtu rozhoduje název cviku. „Jednoruč“ = zapisuje se váha jedné činky a nazvedaná váha (`volumeOf`) se násobí dvěma; všechno ostatní se zapisuje celou vahou. Maxima a cíle jsou na jednu činku.
- **Cílové váhy** (`weightTargets`, `src/domain/weight-targets.js`) jsou nepovinná část stavu po lidech, cviku a fázi. Vlastníkovi se předvyplní do první odcvičené série v téže fázi, ostatní je vidí jen jako text „Doporučení“. Nikdy se nezapisují do historie a konkrétní váhy do repozitáře nepatří.
- **Víc zařízení:** tabulku smí měnit víc zařízení. Každé si pamatuje poslední společnou verzi, `src/core/merge.js` slučuje po záznamech a skript odmítne zápis, který z aktuální verze nevychází. Nastavení zůstává vždy místní.
- **Testy:** každá doménová funkce má test v `test/`. Synchronizace se zkouší proti skutečnému `Code.gs` (`test/support/sheet.js`).
- **Jeden soubor na výstupu:** `dist/gymme.html` má všechno vložené uvnitř, bez CDN, a funguje offline.

## Struktura

- `src/core/` – úložiště, datumy, migrace, synchronizace
- `src/domain/` – čistá logika bez DOM
- `src/seed/` – katalog, knihovna cviků, výchozí program
- `src/ui/`, `src/views/` – komponenty a obrazovky
- `apps-script/Code.gs` – backend pro Google Sheets
- `tools/` – sestavení a převod dat z iOS

## Příkazy

- `npm test` – testy (`node --test`)
- `npm run build` – sestaví `dist/gymme.html`
