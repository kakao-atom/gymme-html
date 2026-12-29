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
2. V Nastavení → Google tabulka vlož adresu webové aplikace Apps Script (kód je v `apps-script/`) a svůj token. Oboje zůstane jen v prohlížeči. Bez zadávání to jde soukromým odkazem nebo QR kódem (`createSetupLink` v `src/core/setup-link.js`), který appku připojí sám. Odkaz obsahuje token, nikam ho nedávej.
3. Přidáš-li si Gymme na plochu, má tam vlastní úložiště oddělené od Safari. V Safari dej Nastavení → Google tabulka → Připojit Gymme na ploše → Zkopírovat připojení, v Gymme na ploše pak Připojit tabulku → Vložit připojení. Jde to i přes soubor. Dál zapisuj jen v Gymme na ploše.
4. Historie se načte z tabulky a další změny se do ní samy odesílají.

Každá odkliknutá série se hned uloží v prohlížeči a do tří minut (nebo při odchodu z appky) odešle do tabulky. Rozdělaný trénink jde proto dokončit na jiném zařízení přes „Pokračovat v tréninku“, ukládat ho předtím není potřeba. „Pokračovat v tréninku“ je u dnešního tréninku i po uložení. U starších vrátí neodcvičené série „Upravit trénink“ → „Doplnit zbytek z plánu“.

Po poslední sérii jde cvik ohodnotit: hvězdičky (oblíbený nebo špatný, ptá se jen jednou) a náročnost dnešního výkonu (jen u cviků s pracovní sérií). Přehled je v Nastavení → Hodnocení cviků.

Konec pauzy se odpočítává pípáním (3, 2, 1), které nezastaví ani neztiší hudbu z jiné appky. Pípá jen otevřené Gymme: na pozadí by to na iPhonu bez zastavení hudby nešlo.

### Víc lidí

- V Nastavení → Lidé se přidají ostatní (víc jmen najednou odděl čárkou) a určí se, komu zařízení patří. Na společném tabletu není předvybraný nikdo, před tréninkem se zaklikne, kdo cvičí a v jakém pořadí.
- Každý může zapisovat i na svém telefonu: v Nastavení → Lidé u něj klepni na tužku → Ukázat QR kód a nech ho naskenovat. Na iPhonu se pak Gymme přidá na plochu a otevře z ní. Appka se připojí a ví, komu telefon patří. Kód obsahuje token, ukazuj ho jen lidem, kterým věříš. Změny ze všech zařízení se spojí. Kdo má token, vidí a může měnit data všech.

### Nová verze skriptu

Když Nastavení → Google tabulka hlásí starší skript: na [script.google.com](https://script.google.com) otevři projekt skriptu (když vznikl přímo z tabulky, je v ní pod Rozšíření → Apps Script), nahraď celý kód obsahem `apps-script/Code.gs` a ulož. Pak Nasadit → Spravovat nasazení → tužka → Verze: Nová verze → Nasadit. Adresa i token zůstanou stejné.

Zálohu jde kdykoli uložit v Nastavení → Data.
