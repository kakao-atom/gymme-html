# Gymme html – pravidla projektu

Webová verze Gymme v jednom HTML souboru. Nativní iOS verze je archiv v repu [kakao-atom/Gymme](https://github.com/kakao-atom/Gymme), tag `ios-final-2026-12`. Závazný plán převodu je tam v `prompt_data/gymme-html-plan.md`.

## Pravidla

- **Jazyk:** UI česky, kód (názvy proměnných, funkcí a souborů) anglicky.
- **Výpočty 1:1 se Swiftem:** skóre, rank, váhy a připravenost se přenášejí beze změny, nic se nevymýšlí. Schválená výjimka: kroky vah podle náčiní (`src/domain/load-grid.js`) a zvyšování podle splněných opakování. Každý modul v `src/domain/` má v hlavičce odkaz na zdrojový soubor v archivním repu.
- **Repo je veřejné:** žádné osobní údaje, tréninková historie, URL tabulky ani TOKEN. Data žijí jen v prohlížeči a v Google Sheets, URL a TOKEN lokálně v `.env.local`.
- **Testy:** každá doménová funkce má test v `test/`.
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
