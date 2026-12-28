# Gymme html

Webová verze Gymme v jednom HTML: https://kakao-atom.github.io/gymme-html/

Navazuje na nativní iOS verzi (soukromý archiv). Data zůstávají v prohlížeči a ve vlastní Google tabulce uživatele, v repu žádná nejsou.

## Vývoj

```bash
npm ci
npm test
npm run build
```

Výstup je jediný soubor `dist/gymme.html`, který funguje i offline. Každý push do `main` spustí testy, sestavení a nasazení na GitHub Pages.

## Použití

1. Otevři stránku v prohlížeči telefonu.
2. V Nastavení → Google tabulka vlož adresu webové aplikace Apps Script (kód je v `apps-script/`) a svůj token. Oboje zůstane jen v prohlížeči.
3. Historie se načte z tabulky a další změny se do ní samy odesílají.

Zálohu jde kdykoli uložit v Nastavení → Data.
